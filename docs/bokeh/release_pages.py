# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
""" Assemble release notes and migration recipes from exact-version sources. """

from __future__ import annotations

import os
import re
import tomllib
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING
from urllib.parse import urlsplit
from urllib.request import urlopen

from packaging.version import Version

if TYPE_CHECKING:
    from sphinx.application import Sphinx

    from bokeh.sphinxext._internal import SphinxParallelSpec

FRAGMENT = re.compile(r"([1-9][0-9]*)-(news|migration)\.rst")
TOPIC = re.compile(r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*")
NEWS_RUBRICS = {"FEAT": "Features", "BUG": "Bugs", "TASK": "Tasks"}
NEWS_TYPE = re.compile(r"^\* \*\*(FEAT|BUG|TASK)\*\* ")
GUIDE = "/migration-guide/"
PULLS = "https://github.com/bokeh/bokeh/pull/"
SITEMAP = "https://docs.bokeh.org/sitemap_index.xml"
SITEMAP_NAMESPACE = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
# Earlier notes predate the versioned docs entries in the public sitemap.
FIRST_INDEXED_RELEASE = Version("0.11.0")


@dataclass(frozen=True)
class Release:
    version: Version
    source: Path

    @property
    def series(self) -> str:
        return f"{self.version.major}.{self.version.minor}"

    @property
    def slug(self) -> str:
        return str(self.version).replace(".", "-")

    def fragments(self, kind: str) -> list[tuple[str, Path]]:
        entries = []
        for path in self.source.iterdir():
            if (match := FRAGMENT.fullmatch(path.name)) and match[2] == kind:
                entries.append((match[1], path))
        return sorted(entries, key=lambda entry: int(entry[0]))

    def recipes(self) -> list[tuple[str, Path]]:
        topics = sorted((self.source / "migration-topics").glob("*.rst"))
        return self.fragments("migration") + [(path.stem, path) for path in topics]


def releases(source: Path) -> list[Release]:
    result = []
    for directory in source.iterdir():
        if not directory.is_dir() or directory.name.isdecimal():
            continue
        version = Version(directory.name)
        if str(version) != directory.name or len(version.release) != 3:
            raise ValueError(f"Expected a canonical exact version: {directory}")
        for path in directory.iterdir():
            if path.name == "migration-topics" and path.is_dir():
                for topic in path.iterdir():
                    if topic.suffix != ".rst" or not TOPIC.fullmatch(topic.stem) or not topic.is_file():
                        raise ValueError(f"Invalid migration topic: {topic}")
            elif not path.is_file() or (path.name not in ("summary.rst", "upgrade.rst", "links.toml") and
                                         not FRAGMENT.fullmatch(path.name)):
                raise ValueError(f"Invalid release source: {path}")
        result.append(Release(version, directory))
    return sorted(result, key=lambda item: item.version, reverse=True)


def sitemap_versions(data: bytes) -> set[Version]:
    index = ET.fromstring(data)
    if index.tag != f"{SITEMAP_NAMESPACE}sitemapindex":
        raise ValueError("Expected the Bokeh sitemap index")
    versions = set()
    for loc in index.findall(f"{SITEMAP_NAMESPACE}sitemap/{SITEMAP_NAMESPACE}loc"):
        url = urlsplit(loc.text or "")
        if url.hostname == "docs.bokeh.org" and (match := re.fullmatch(r"/en/(\d+\.\d+\.\d+)/sitemap\.xml", url.path)):
            versions.add(Version(match[1]))
    if not versions:
        raise ValueError("No exact releases found in the Bokeh sitemap index")
    return versions


def published_versions() -> set[Version]:
    if filename := os.environ.get("BOKEH_RELEASE_SITEMAP"):
        return sitemap_versions(Path(filename).read_bytes())
    with urlopen(SITEMAP, timeout=20) as response:
        return sitemap_versions(response.read())


def _read(path: Path) -> str:
    return path.read_text().strip() if path.is_file() else ""


def _heading(title: str, adornment: str) -> str:
    return f"{title}\n{adornment * len(title)}"


def _write(root: Path, name: str, *blocks: str, suffix: str = ".rst") -> None:
    path = root / f"{name}{suffix}"
    path.parent.mkdir(parents=True, exist_ok=True)
    content = "\n\n".join(block for block in blocks if block) + "\n"
    if not path.exists() or path.read_text() != content:
        path.write_text(content)


def _tree(entries: list[str], *, hidden: bool = False) -> str:
    options = "\n   :hidden:" if hidden else ""
    return f".. toctree::\n   :maxdepth: 2{options}\n\n" + "\n".join(f"   {entry}" for entry in entries)


def _group(items: list[Release]) -> dict[str, list[Release]]:
    groups: dict[str, list[Release]] = {}
    for item in items:
        groups.setdefault(item.series, []).append(item)
    return groups


def migration_inventory(items: list[Release]) -> dict[str, str]:
    inventory = {}
    for item in items:
        for key, _ in item.recipes():
            inventory[f"{item.version}/{key}"] = f"{GUIDE}{item.series}/#migration-{item.slug}-{key}"
    return inventory


def assemble_migration(source: Path, output: Path, *,
                       published: set[Version] | None = None) -> dict[str, str]:
    items = releases(source)
    if published is not None:
        items = [item for item in items if item.version in published]
    inventory = migration_inventory(items)
    groups = _group([item for item in items if item.recipes() or (item.source / "upgrade.rst").is_file()])
    intro = "Find upgrade instructions for each release series."
    entries = [f"{series}/index" for series in groups]
    _write(output, "index", _heading("Bokeh migration guide", "="), intro, _tree(entries, hidden=True) if entries else "")
    for series, group in groups.items():
        blocks = [_heading(f"Upgrade to Bokeh {series}", "=")]
        for item in group:
            blocks.extend((f".. _migration-{item.slug}:\n\n" + _heading(str(item.version), "-"),
                           _read(item.source / "upgrade.rst")))
            for key, path in item.recipes():
                recipe = _read(path)
                lines = recipe.splitlines()
                if len(lines) < 2 or not re.fullmatch(r"~+", lines[1]):
                    raise ValueError(f"Expected a recipe title underlined with '~': {path}")
                if key.isdecimal():
                    recipe += f"\n\n(`#{key} <{PULLS}{key}>`__)"
                blocks.append(f".. _migration-{item.slug}-{key}:\n\n{recipe}")
        _write(output, f"{series}/index", *blocks)
    return inventory


def migration_overrides(item: Release, inventory: dict[str, str]) -> dict[str, str]:
    path = item.source / "links.toml"
    overrides = tomllib.loads(_read(path))
    if unknown := overrides.keys() - {key for key, _ in item.fragments("news")}:
        raise ValueError(f"Unknown news entries in {path}: {sorted(unknown)}")
    for key, recipe in overrides.items():
        if not isinstance(recipe, str) or recipe not in inventory:
            raise ValueError(f"Unknown migration recipe {recipe!r} for {key}-news.rst in {path}")
    return overrides


def read_news_fragment(path: Path, *, require_type: bool = False) -> str:
    bullet = _read(path)
    if not bullet.startswith("* ") or any(
        not line.startswith("  ") or not line.strip() for line in bullet.splitlines()[1:]
    ):
        raise ValueError(f"Expected one RST bullet beginning with '* ' and no blank lines: {path}")
    if require_type and NEWS_TYPE.match(bullet) is None:
        raise ValueError(f"Expected a news bullet starting with **BUG**, **FEAT**, or **TASK**: {path}")
    return bullet


def _news_rubrics(bullets: list[str]) -> list[str]:
    groups: dict[str, list[str]] = {kind: [] for kind in ("", *NEWS_RUBRICS)}
    for bullet in bullets:
        match = NEWS_TYPE.match(bullet)
        if match:
            groups[match[1]].append(f"* {bullet[match.end():]}")
        else:
            groups[""].append(bullet)

    blocks = ["\n\n".join(groups[""])]
    for kind, title in NEWS_RUBRICS.items():
        if group := groups[kind]:
            blocks.extend((f".. rubric:: {title}", "\n\n".join(group)))
    return blocks


def _news_body(item: Release, inventory: dict[str, str], sri_links: dict[str, str], *,
               anchor_prefix: str = "", grouped: bool = False) -> str:
    version = str(item.version)
    overrides = migration_overrides(item, inventory)
    fragments = item.fragments("news")
    bullets = []
    for key, path in fragments:
        bullet = read_news_fragment(path)
        pr_link = f":bokeh-pull:`{key}`"
        if pr_link not in bullet:
            period = "." if bullet.endswith(".") else ""
            bullet = f"{bullet.removesuffix('.')} ({pr_link}){period}"
        recipe = overrides.get(key, f"{version}/{key}")
        if url := inventory.get(recipe):
            bullet += f" [`Migration guide <{url}>`__]"
        bullets.append(bullet)

    detail = ["For the full list of changes, consult the `CHANGELOG`_."]
    if item.version.major >= 1:
        url = f"https://docs.bokeh.org/en/{version}/index.html"
        detail.append(f"`Documentation for Bokeh {version} <{url}>`__")
    if url := sri_links.get(version):
        detail.append(f"`SRI hashes (JSON) <{url}>`__")
    label = f"{anchor_prefix}release-{item.slug}"
    summary = _read(item.source / "summary.rst")
    if grouped:
        summary = re.sub(r"^~{2,}$", lambda match: "^" * len(match[0]), summary, flags=re.MULTILINE)
    additional = "Additional changes:" if bullets and re.search(r"^\* ", summary, re.MULTILINE) else ""

    return "\n\n".join(filter(None, [
        f".. _{label}:\n\n" + _heading(version, "~" if grouped else "-"),
        summary,
        additional,
        *_news_rubrics(bullets),
        "\n\n".join(detail),
    ]))


def assemble_news(source: Path, output: Path, version: Version, *, published: set[Version]) -> None:
    from bokeh.resources import get_all_sri_versions
    from bokeh.sphinxext._internal.bokeh_roles import BOKEH_GH

    all_items = releases(source)
    items = [
        item for item in all_items
        if ((item.version in published or item.version < FIRST_INDEXED_RELEASE) and
            item.version <= Version(version.base_version)) or
        item.version.release == version.release
    ]
    # Preview builds can have a local version with no matching GitHub ref.
    sri_ref = max(published, default=None) if version.is_prerelease or version.local else version
    sri_versions = get_all_sri_versions()
    sri_links = {
        str(item.version): f"{BOKEH_GH}/tree/{sri_ref}/src/bokeh/_sri/{item.version}.json"
        for item in items
        if sri_ref is not None and item.version <= sri_ref and str(item.version) in sri_versions
    }
    guide_items = [item for item in all_items if item.version in published or item in items]
    inventory = migration_inventory(guide_items)
    guide_series = {
        item.series for item in guide_items if item.recipes() or (item.source / "upgrade.rst").is_file()
    }
    majors: dict[int, list[Release]] = {}
    for item in items:
        majors.setdefault(item.version.major, []).append(item)
    current_major = items[0].version.major if items else None
    entries = [f"Bokeh {major} releases <releases/{major}/index>" for major in majors]
    entries.append("releases/archive")
    landing = []
    aliases = []
    for major, group in majors.items():
        is_current = major == current_major
        sections = []
        for series, versions in _group(group).items():
            slug = series.replace(".", "-")
            guide_url = f"{GUIDE}{series}/" if series in guide_series else GUIDE
            sections.extend([
                f".. _series-{slug}:\n\n" + _heading(f"Bokeh {series}", "-"),
                f"[`Migration guide <{guide_url}>`__]",
                *[_news_body(item, inventory, sri_links, grouped=True) for item in versions],
            ])
            # Preserve the previous series URLs while keeping them out of navigation.
            target = "../../../releases.html" if is_current else "../index.html"
            _write(output, f"{major}/{series}/index", ":orphan:", _heading(f"Bokeh {series} releases", "="),
                   ".. raw:: html\n\n"
                   f'   <a data-release-series-redirect href="{target}#series-{slug}">Bokeh {series} release notes</a>')
            if not is_current:
                for item in versions:
                    url = f"releases/{major}/index.html#release-{item.slug}"
                    aliases.append(f'   <a id="release-{item.slug}" data-release-redirect href="{url}">{item.version}</a>')
        if is_current:
            landing.extend(sections)
            # Use separate Sphinx labels for the copy on the current major page.
            sections = [re.sub(r"^\.\. _((?:release|series)-[^:]+):", r".. _major-\1:",
                               block, flags=re.MULTILINE) for block in sections]
        _write(output, f"{major}/index", _heading(f"Bokeh {major} releases", "="), *sections)
    if aliases:
        legacy = "\n".join([".. raw:: html", "", '   <div hidden>', *aliases, "   </div>"])
        landing.append(legacy)
    _write(output, "landing", *landing, _tree(entries, hidden=True), suffix=".inc")
    pages = {"archive.rst"}
    pages.update(f"{major}/index.rst" for major in majors)
    pages.update(f"{item.version.major}/{item.series}/index.rst" for item in items)
    for path in output.glob("[0-9]*/**/index.rst"):
        if path.relative_to(output).as_posix() not in pages:
            path.unlink()
    _write(output, "archive", _heading("All Bokeh releases", "="),
           *[_news_body(item, inventory, sri_links, anchor_prefix="archive-") for item in items])


def _generate_news(app: Sphinx) -> None:
    docs = Path(app.srcdir) / "docs"
    assemble_news(docs / "releases", docs / "releases", Version(app.config.release),
                  published=published_versions())


def setup(app: Sphinx) -> SphinxParallelSpec:
    app.connect("builder-inited", _generate_news)
    return {"parallel_read_safe": True, "parallel_write_safe": True}
