# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
"""

"""
from __future__ import annotations

import json
import re
from os import getenv
from pathlib import Path
from shlex import quote
from typing import Any, Callable

from packaging.version import Version as V

from .action import FAILED, PASSED, ActionReturn
from .config import ANY_VERSION, FULL_VERSION, Config
from .git import get_tags
from .npm import NPM_PACKAGES
from .paths import DOCS_PATH, RELEASES_PATH, REPO_PATH
from .system import System
from .util import skip_for_prerelease

__all__ = (
    "build_bokehjs",
    "build_jupyter",
    "build_conda_package",
    "build_docs",
    "build_pip_packages",
    "carry_forward_release_files",
    "dev_install_bokehjs",
    "install_bokehjs",
    "npm_install",
    "update_bokehjs_versions",
    "update_jupyter_version",
    "update_changelog",
    "update_github_link_cards",
    "update_hash_manifest",
    "update_switcher_json",
    "verify_conda_package",
    "verify_jupyter_build",
    "verify_pip_install_from_sdist",
    "verify_pip_install_using_sdist",
    "verify_pip_install_using_wheel",
)


def build_bokehjs(config: Config, system: System) -> ActionReturn:
    try:
        system.cd("bokehjs")
        system.run("node make build")
        system.cd("..")
        return PASSED("BokehJS build succeeded")
    except RuntimeError as e:
        return FAILED("BokehJS build did NOT succeed", details=e.args)


def build_jupyter(config: Config, system: System) -> ActionReturn:
    '''Build the packaged JupyterLab and AnyWidget frontend assets.

    Args:
        config:
            The active release configuration.
        system:
            The release command runner.

    Returns:
        The release-step result.

    '''
    try:
        system.run("pixi run --locked --environment release-build jupyter-build")
        return PASSED("Jupyter frontend build succeeded")
    except RuntimeError as e:
        return FAILED("Jupyter frontend build did NOT succeed", details=e.args)


def build_npm_packages(config: Config, system: System) -> ActionReturn:
    try:
        system.cd("bokehjs")
        for package in NPM_PACKAGES:
            workspace = package.workspace
            command = "npm pack" if workspace == "" else f"npm pack --workspace {workspace}"
            system.run(command)
        system.cd("..")
        return PASSED("npm pack succeeded")
    except RuntimeError as e:
        return FAILED("npm pack did NOT succeed", details=e.args)


def build_conda_package(config: Config, system: System) -> ActionReturn:
    try:
        system.run(
            "rattler-build build --recipe conda/recipe --channel conda-forge "
            "--output-dir dist/conda --package-format tar-bz2 --test skip",
            VERSION=config.version,
        )
        return PASSED("Conda package build succeeded")
    except RuntimeError as e:
        return FAILED("Conda package build did NOT succeed", details=e.args)


def build_docs(config: Config, system: System) -> ActionReturn:
    try:
        for name in ("GOOGLE_API_KEY", "CARTO_API_KEY"):
            if not getenv(name):
                raise RuntimeError(f"{name} is required for release documentation builds")
        system.cd(str(DOCS_PATH))
        # Release CI uses a detached Pixi environment; keep Make in that active
        # environment and let Sphinx distribute work across the runner's CPUs.
        system.run(
            'make clean all SPHINXOPTS="-v -j auto"',
            BOKEH_DOCS_PIXI_ACTIVE="1",
            BOKEH_DOCS_CDN=config.version,
            BOKEH_DOCS_VERSION=config.version,
        )
        system.cd("../..")
        return PASSED("Docs build succeeded")
    except RuntimeError as e:
        return FAILED("Docs build did NOT succeed", details=e.args)


def build_pip_packages(config: Config, system: System) -> ActionReturn:
    try:
        system.run("python -m build .", BOKEHJS_ACTION="install", BOKEH_JUPYTER_ACTION="install")
        return PASSED("pip packages build succeeded")
    except RuntimeError as e:
        return FAILED("pip packages build did NOT succeed", details=e.args)


def dev_install_bokehjs(config: Config, system: System) -> ActionReturn:
    try:
        system.run(
            "python -m pip install --no-deps -e .", BOKEHJS_ACTION="install", BOKEH_JUPYTER_ACTION="install",
        )
        return PASSED("Bokeh dev install succeeded")
    except RuntimeError as e:
        return FAILED("Bokeh dev install did NOT succeed", details=e.args)


def install_bokehjs(config: Config, system: System) -> ActionReturn:
    try:
        system.run("python -m pip install --no-deps .", BOKEHJS_ACTION="install", BOKEH_JUPYTER_ACTION="install")
        return PASSED("BokehJS install succeeded")
    except RuntimeError as e:
        return FAILED("BokehJS install did NOT succeed", details=e.args)


def npm_install(config: Config, system: System) -> ActionReturn:
    try:
        system.cd("bokehjs")
        system.run("npm ci")
        system.cd("..")
        return PASSED("npm ci succeeded")
    except RuntimeError as e:
        return FAILED("npm ci did NOT succeed", details=e.args)


def update_bokehjs_versions(config: Config, system: System) -> ActionReturn:
    public_packages = {package.name for package in NPM_PACKAGES}

    def update_dependencies(content: dict[str, Any]) -> None:
        for section in ("dependencies", "devDependencies", "optionalDependencies"):
            for dependency in content.get(section, {}):
                if dependency in public_packages:
                    content[section][dependency] = config.js_version

        peer_dependencies = content.get("peerDependencies", {})
        for dependency in peer_dependencies:
            if dependency in public_packages:
                    peer_dependencies[dependency] = f">={config.js_version} <{V(config.version).major + 1}"

    def update_package_json(content: dict[str, Any]) -> None:
        if content.get("name", "").startswith("@bokeh/"):
            content["version"] = config.js_version
        update_dependencies(content)

    def update_package_lock_json(content: dict[str, Any]) -> None:
        assert content["lockfileVersion"] == 3, "Expected lock file v3"
        content["version"] = config.js_version
        for pkg in content["packages"].values():
            if pkg.get("name", "").startswith("@bokeh/"):
                pkg["version"] = config.js_version
            update_dependencies(pkg)

    system.pushd("bokehjs")
    try:
        try:
            with open("package.json") as f:
                root_package = json.load(f)
            package_files = ["package.json", *(f"{workspace.removeprefix('./')}/package.json" for workspace in root_package["workspaces"])]
        except Exception as e:
            return FAILED("Unable to discover BokehJS workspaces from 'package.json'", details=e.args)

        files: dict[str, Callable[[dict[str, Any]], None]] = {
            **{filename: update_package_json for filename in package_files},
            "package-lock.json": update_package_lock_json,
        }
        for filename, action in files.items():
            try:
                with open(filename) as f:
                    content = json.load(f)
                action(content)

                with open(filename, "w") as f:
                    json.dump(content, f, indent=2)
                    f.write("\n")
                config.add_modified(f"bokehjs/{filename}")
            except Exception as e:
                return FAILED(f"Unable to update version in file {filename!r}", details=e.args)
    finally:
        system.popd()

    return PASSED(f"Updated version to {config.js_version!r} in files: {list(files.keys())!r}")


def update_jupyter_version(config: Config, system: System) -> ActionReturn:
    '''Update the Jupyter frontend package metadata for a release.

    Args:
        config:
            The active release configuration.
        system:
            The release command runner.

    Returns:
        The release-step result.

    '''
    root = Path("jupyter")
    package_path = root / "package.json"
    lock_path = root / "package-lock.json"
    try:
        package = json.loads(package_path.read_text())
        package["version"] = config.js_version
        package_path.write_text(json.dumps(package, indent=2) + "\n")

        lock = json.loads(lock_path.read_text())
        assert lock["lockfileVersion"] == 3, "Expected Jupyter lock file v3"
        lock["version"] = config.js_version
        root_package = lock["packages"][""]
        assert root_package["name"] == "@bokeh/bokeh-jupyter", "Unexpected Jupyter lock package"
        root_package["version"] = config.js_version
        lock_path.write_text(json.dumps(lock, indent=2) + "\n")
    except Exception as e:
        return FAILED("Unable to update the Jupyter frontend version", details=e.args)
    for path in (package_path, lock_path):
        config.add_modified(str(path))
    return PASSED(f"Updated Jupyter frontend version to {config.js_version!r}")


def verify_jupyter_build(config: Config, system: System) -> ActionReturn:
    '''Verify that generated Jupyter assets match the release version.

    Args:
        config:
            The active release configuration.
        system:
            The release command runner.

    Returns:
        The release-step result.

    '''
    source_root = Path("jupyter")
    generated_root = Path("src/bokeh/jupyter")
    try:
        source = json.loads((source_root / "package.json").read_text())
        generated = json.loads((generated_root / "labextension" / "package.json").read_text())
        if source["version"] != config.js_version or generated["version"] != config.js_version:
            raise ValueError(
                f"Jupyter source/generated versions must both be {config.js_version!r}. "
                f"Got {source['version']!r} and {generated['version']!r}",
            )
        if not (generated_root / "anywidget.js").is_file():
            raise FileNotFoundError("src/bokeh/jupyter/anywidget.js")
        load = generated["jupyterlab"]["_build"]["load"]
        if not (generated_root / "labextension" / load).is_file():
            raise FileNotFoundError(f"src/bokeh/jupyter/labextension/{load}")
    except Exception as e:
        return FAILED("Generated Jupyter frontend verification failed", details=e.args)
    return PASSED("Generated Jupyter frontend matches the release version")


def update_switcher_json(
        config: Config,
        system: System,
        major_versions:int=2,
        minor_versions:int=5,
    ) -> ActionReturn:

    switcher_path = DOCS_PATH / "switcher.json"
    base_url = "https://docs.bokeh.org/en/"

    try:
        tags = []
        for tag in get_tags(config, system):
            try:
                normalized_tag = str(V(tag))
            except ValueError:
                raise ValueError(f"Got invalid version string {tag!r}.")
            if re.match(ANY_VERSION, normalized_tag) is None:
                raise ValueError(f"Got invalid version string {tag!r}.")
            tags.append(normalized_tag)
        if config.version not in tags:
            tags.append(config.version)
        tags.sort(key=V, reverse=True)

        major_counter = 0
        minor_counter = 0
        minor_limit_reached = minor_versions == 0
        switcher_list: list[dict[str, str | bool]] = []
        version_list: set[str] = set()
        major_list: list[str] = []
        latest_stable: str | None = None
        newest_prerelease: tuple[str, str] | None = None
        for tag in tags:
            m = re.match(ANY_VERSION, tag)
            assert m is not None
            major = m[2]
            minor = m[3]
            dev = m[5]
            major_minor = f"{major}.{minor}"

            if dev is not None:
                if newest_prerelease is None:
                    newest_prerelease = (tag, major_minor)
                continue

            is_new_major = major not in major_list
            if is_new_major:
                if major_counter == major_versions:
                    break
                major_counter += 1
                minor_counter = 0
                major_list.append(major)
            elif major_minor in version_list or minor_limit_reached:
                continue

            minor_counter += 1
            if minor_counter == minor_versions:
                minor_limit_reached = True
            if latest_stable is None:
                latest_stable = tag
                entry: dict[str, str | bool] = {
                    "name": f"{tag} (latest)",
                    "version": tag,
                    "url": f"{base_url}latest/",
                    "preferred": True,
                }
            else:
                entry = {
                    "version": tag,
                    "url": f"{base_url}{tag}/",
                }
            switcher_list.append(entry)
            version_list.add(major_minor)
            if major_counter == major_versions and minor_limit_reached:
                break

        if newest_prerelease is not None:
            dev_tag, major_minor = newest_prerelease
            if latest_stable is None or V(dev_tag) > V(latest_stable):
                switcher_list.append({
                    "name": f"dev ({dev_tag})",
                    "version": f"dev-{major_minor}",
                    "url": f"{base_url}dev-{major_minor}/",
                })

        with open(switcher_path, "w") as f:
            json.dump(switcher_list, f, indent=2)
            f.write("\n")

        config.add_modified(str(switcher_path.relative_to(REPO_PATH)))
        return PASSED("Switcher.json was updated.")
    except (OSError, RuntimeError, ValueError) as e:
        return FAILED("Switcher.json update failed", details=e.args)

@skip_for_prerelease
def update_changelog(config: Config, system: System) -> ActionReturn:
    try:
        system.run(f"python -m tools.milestone -a {config.milestone_version}")
        config.add_modified("docs/CHANGELOG")
        return PASSED("Updated CHANGELOG with new closed issues")
    except RuntimeError as e:
        return FAILED("CHANGELOG update failed", details=e.args)


def _tagged_files(system: System, tag: str, *paths: Path) -> list[str]:
    pathspec = " ".join(quote((path.relative_to(REPO_PATH) if path.is_absolute() else path).as_posix()) for path in paths)
    output = system.run(f"git ls-tree -r --name-only -z {tag} -- {pathspec}", capture_stdout_only=True)
    return output.rstrip("\0").split("\0") if output else []


def _read_tagged_file(system: System, tag: str, path: Path) -> str:
    relative = path.relative_to(REPO_PATH) if path.is_absolute() else path
    return system.run(f"git show {quote(f'{tag}:{relative.as_posix()}')}", capture_stdout_only=True)


def carry_forward_release_files(config: Config, system: System) -> ActionReturn:
    """ Carry forward missing release files from older stable tags. """
    manifest_dir = Path("src/bokeh/_sri")
    release_dir = RELEASES_PATH
    try:
        current = V(config.version)
        missing: dict[Path, str] = {}
        for tag in get_tags(config, system):
            if not FULL_VERSION.fullmatch(tag) or V(tag) >= current:
                continue
            manifest = manifest_dir / f"{tag}.json"
            if not manifest.exists():
                for candidate in (manifest, Path("bokeh/_sri") / f"{tag}.json"):
                    if _tagged_files(system, tag, candidate):
                        missing[manifest] = _read_tagged_file(system, tag, candidate)
                        break

            directory = release_dir / tag
            for name in _tagged_files(system, tag, directory):
                source = Path(name)
                if source.name.endswith(".removed") and source.with_name(source.name.removesuffix(".removed")).exists():
                    continue
                if not source.exists() and not source.with_name(source.name + ".removed").is_file():
                    missing[source] = _read_tagged_file(system, tag, source)

        for path, content in missing.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
            config.add_new(str(path))
        return PASSED(f"Carried forward {len(missing)} files from older releases",
                      details=sorted(str(path) for path in missing))
    except (OSError, RuntimeError, ValueError) as error:
        return FAILED("Could not carry forward older release files", details=error.args)


def update_github_link_cards(config: Config, system: System) -> ActionReturn:
    try:
        system.run(f"python {quote(str(DOCS_PATH / 'scripts' / 'refresh_github_link_cards.py'))}")
        config.add_modified(str((DOCS_PATH / "source" / "_static" / "github-link-cards.json").relative_to(REPO_PATH)))
        return PASSED("Updated release-note GitHub metadata")
    except RuntimeError as error:
        return FAILED("Could not refresh release-note GitHub metadata", details=error.args)


@skip_for_prerelease
def update_hash_manifest(config: Config, system: System) -> ActionReturn:
    try:
        system.run(f"python -m tools.sri {config.version}")
        config.add_new(f"src/bokeh/_sri/{config.version}.json")
        return PASSED("Updated SRI hash manifest")
    except RuntimeError as e:
        return FAILED("SRI hash manifest update failed", details=e.args)


def verify_pip_install_from_sdist(config: Config, system: System) -> ActionReturn:
    try:
        system.run("bash tools/ci/verify_pip_install_from_sdist.sh", VERSION=config.version)
        return PASSED("Verified pip install from sdist")
    except RuntimeError as e:
        return FAILED("Verify pip install from sdist failed", details=e.args)

def verify_pip_install_using_sdist(config: Config, system: System) -> ActionReturn:
    try:
        system.run("bash tools/ci/verify_pip_install_using_sdist.sh", VERSION=config.version)
        return PASSED("Verified pip install using sdist")
    except RuntimeError as e:
        return FAILED("Verify pip install using sdist failed", details=e.args)

def verify_pip_install_using_wheel(config: Config, system: System) -> ActionReturn:
    try:
        system.run("bash tools/ci/verify_pip_install_using_wheel.sh", VERSION=config.version)
        return PASSED("Verified pip install using wheel")
    except RuntimeError as e:
        return FAILED("Verify pip install using wheel failed", details=e.args)

def verify_conda_package(config: Config, system: System) -> ActionReturn:
    try:
        system.run(
            f"rattler-build test --package-file dist/conda/noarch/bokeh-{config.version}-py_0.tar.bz2 "
            "--channel conda-forge",
        )
        return PASSED("Verified Conda package")
    except RuntimeError as e:
        return FAILED("Verify Conda package failed", details=e.args)
