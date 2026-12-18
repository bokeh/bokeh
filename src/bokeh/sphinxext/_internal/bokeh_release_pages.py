# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
""" Assemble release notes and migration recipes from exact-version sources. """

from __future__ import annotations

import json
import os
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path
from subprocess import CalledProcessError, check_output
from typing import TYPE_CHECKING
from urllib.parse import urlsplit
from urllib.request import urlopen

from packaging.version import Version
from sphinx.util import logging

if TYPE_CHECKING:
    from sphinx.application import Sphinx

    from bokeh.sphinxext._internal import SphinxParallelSpec

from .templates import (
    MIGRATION_INDEX,
    MIGRATION_SERIES,
    RELEASE_ARCHIVE,
    RELEASE_LANDING,
    RELEASE_MAJOR,
    RELEASE_NEWS,
    RELEASE_REDIRECT,
    RELEASE_SERIES,
)

FRAGMENT = re.compile(r"([1-9][0-9]*)-(news|migration)\.rst")
TOPIC = re.compile(r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*")
NEWS_RUBRICS = {"FEAT": "Features", "BUG": "Bugs", "TASK": "Tasks"}
GITHUB_LINK_CARDS = "github-link-cards.json"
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
        entries = self.fragments("migration") + [(path.stem, path) for path in topics]
        return [(key, path) for key, path in entries if _read(path)]


def releases(source: Path) -> list[Release]:
    result = []
    for directory in source.iterdir():
        if not directory.is_dir() or directory.name.isdecimal():
            continue
        version = Version(directory.name)
        if str(version) != directory.name or len(version.release) != 3:
            raise ValueError(f"Expected a canonical exact version: {directory}")
        for path in directory.iterdir():
            if path.name == ".DS_Store":
                continue
            if path.name == "migration-topics" and path.is_dir():
                for topic in path.iterdir():
                    if topic.name == ".DS_Store":
                        continue
                    if topic.suffix != ".rst" or not TOPIC.fullmatch(topic.stem) or not topic.is_file():
                        raise ValueError(f"Invalid migration topic: {topic}")
            else:
                if not path.is_file() or (path.name not in ("summary.rst", "upgrade.rst") and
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


def published_versions(*, strict: bool = False, source: Path | None = None) -> set[Version]:
    if filename := os.environ.get("BOKEH_RELEASE_SITEMAP"):
        return sitemap_versions(Path(filename).read_bytes())
    try:
        with urlopen(SITEMAP, timeout=20) as response:
            return sitemap_versions(response.read())
    except (OSError, ET.ParseError, ValueError) as error:
        if strict:
            raise
        root = Path(__file__).resolve().parents[4]
        try:
            tags = check_output(["git", "tag", "--list"], cwd=root, text=True, stderr=-1).splitlines()
        except (OSError, CalledProcessError):
            tags = []
        versions = {Version(tag) for tag in tags if re.fullmatch(r"\d+\.\d+\.\d+", tag)}
        origin = "local stable Git tags"
        if not versions:
            source = source or root / "docs/bokeh/source/docs/releases"
            versions = {item.version for item in releases(source)} if source.is_dir() else set()
            origin = "local release sources (publication status unverified)"
        logging.getLogger(__name__).info("Release sitemap unavailable (%s). Preview uses %s.", error, origin)
        return versions


def _read(path: Path) -> str:
    """ Read RST, treating comment-only files as withdrawn entries. """
    text = path.read_text(encoding="utf-8-sig").strip() if path.is_file() else ""
    comment = False
    empty_comment = False
    for line in text.splitlines():
        if not line.strip():
            if empty_comment:
                comment = False
            continue
        marker = re.fullmatch(r"\.\.(?:[ \t]+(.*))?", line)
        if marker is not None and not re.match(
            r"(?:\S+::(?:\s|$)|_[^ \t]|\||\[[^]]+\](?:\s|$))", marker[1] or "",
        ):
            comment = True
            empty_comment = not (marker[1] or "").strip()
        elif comment and line[0].isspace():
            empty_comment = False
        else:
            return text
    return ""


def _write(root: Path, name: str, *blocks: str, suffix: str = ".rst") -> None:
    path = root / f"{name}{suffix}"
    path.parent.mkdir(parents=True, exist_ok=True)
    content = "\n\n".join(block for block in blocks if block) + "\n"
    if not path.exists() or path.read_text(encoding="utf-8") != content:
        path.write_text(content, encoding="utf-8")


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
    groups = _group([item for item in items if item.recipes() or _read(item.source / "upgrade.rst")])
    entries = [f"{series}/index" for series in groups]
    index_groups: dict[int, list[str]] = {}
    for series in sorted(groups, key=Version):
        index_groups.setdefault(Version(series).major, []).append(series)
    _write(output, "index", MIGRATION_INDEX.render(entries=entries, groups=index_groups).strip())
    for series, group in groups.items():
        sections = []
        for item in group:
            recipes = []
            for key, path in item.recipes():
                recipe = read_migration_fragment(path)
                recipe, references = migration_references(recipe, key)
                recipes.append((key, recipe, references))
            sections.append(dict(item=item, upgrade=_read(item.source / "upgrade.rst"), recipes=recipes))
        _write(output, f"{series}/index",
               MIGRATION_SERIES.render(series=series, releases=sections, pulls=PULLS).strip())
    return inventory


def migration_references(recipe: str, key: str) -> tuple[str, dict[str, str]]:
    """ Extract attribution groups while preserving instructional prose and literal code. """
    references = {f"{PULLS}{key}": key} if key.isdecimal() else {}
    link = re.compile(r"`([^`]+) <(https://github\.com/bokeh/bokeh/(?:issues|pull)/(\d+))>`__?")

    def attribution(text: str) -> bool:
        links = list(link.finditer(text))
        remainder = link.sub("", text)
        return bool(links) and all(match[1] == f"#{match[3]}" for match in links) and bool(
            re.fullmatch(r"(?:see\s+)?[\s,.]*", remainder, flags=re.IGNORECASE),
        )

    def collect(text: str) -> None:
        for match in link.finditer(text):
            references[match[2]] = match[3]

    def parenthetical(match: re.Match[str]) -> str:
        if attribution(match[1]):
            collect(match[1])
            return ""
        return match[0]

    output = []
    literal = False
    for paragraph in re.split(r"(\n[ \t]*\n)", recipe):
        if not paragraph.strip():
            output.append(paragraph)
            continue
        if literal and paragraph[0].isspace():
            output.append(paragraph)
            continue
        directive = re.search(r"(?m)^\s*\.\. ([\w-]+)::", paragraph)
        literal = ((directive is None and paragraph.rstrip().endswith("::")) or
                   (directive is not None and directive[1] in ("code-block", "code", "sourcecode")) or
                   paragraph.lstrip().startswith(">>> "))
        if literal:
            output.append(paragraph)
            continue
        pieces = re.split(r"(``.*?``)", paragraph, flags=re.DOTALL)
        for index in range(0, len(pieces), 2):
            text = pieces[index]
            if attribution(text.strip().removeprefix("References:").strip()):
                collect(text)
                pieces[index] = link.sub("", text).rstrip() if index else ""
            else:
                collect(text)
                pieces[index] = re.sub(r"[ \t]*\(([^()]*)\)", parenthetical, text)
        output.append("".join(pieces))
    return "".join(output), references


def read_migration_fragment(path: Path) -> str:
    recipe = _read(path)
    if not recipe:
        return ""
    lines = recipe.splitlines()
    if len(lines) < 2 or not re.fullmatch(r"~+", lines[1]):
        raise ValueError(f"Expected a recipe title underlined with '~': {path}")
    return recipe


def read_news_fragment(path: Path) -> tuple[str, str | None]:
    bullet = _read(path)
    if not bullet:
        return "", None
    target = None
    if bullet.startswith(".. migration:"):
        comment, separator, bullet = bullet.partition("\n\n")
        target = comment.removeprefix(".. migration:").strip()
        if not separator or not (re.fullmatch(r"[1-9][0-9]*", target) or TOPIC.fullmatch(target)):
            raise ValueError(f"Expected a migration PR number or topic name followed by a blank line: {path}")
        recipe = (path.parent / f"{target}-migration.rst" if target.isdecimal() else
                  path.parent / "migration-topics" / f"{target}.rst")
        if not recipe.is_file():
            raise ValueError(f"Unknown migration recipe {target!r} in {path.parent.name}: {path}")
    if not bullet.startswith("* ") or any(
        not line.startswith("  ") or not line.strip() for line in bullet.splitlines()[1:]
    ):
        raise ValueError(f"Expected one RST bullet beginning with '* ' and no blank lines: {path}")
    return bullet, target


def _news_body(item: Release, inventory: dict[str, str], sri_links: dict[str, str], categories: dict[str, str], *,
               anchor_prefix: str = "", grouped: bool = False) -> str:
    version = str(item.version)
    fragments = item.fragments("news")
    bullets = []
    for key, path in fragments:
        bullet, target = read_news_fragment(path)
        if not bullet:
            continue
        # Older tags can still contain the former inline category marker.
        legacy = NEWS_TYPE.match(bullet)
        if legacy:
            bullet = f"* {bullet[legacy.end():]}"
        kind = categories.get(key, legacy[1] if legacy else "")
        pr_link = f":bokeh-pull:`{key}`"
        if pr_link not in bullet:
            period = "." if bullet.endswith(".") else ""
            bullet = f"{bullet.removesuffix('.')} ({pr_link}){period}"
        recipe = f"{version}/{target or key}"
        if url := inventory.get(recipe):
            bullet += f" [`Migration guide <{url}>`__]"
        bullets.append((kind, bullet))

    summary = _read(item.source / "summary.rst")
    if grouped:
        summary = re.sub(r"^~{2,}$", lambda match: "^" * len(match[0]), summary, flags=re.MULTILINE)
    additional = "Additional changes:" if bullets and re.search(r"^\* ", summary, re.MULTILINE) else ""

    groups: dict[str, list[str]] = {kind: [] for kind in ("", *NEWS_RUBRICS)}
    for kind, bullet in bullets:
        groups[kind].append(bullet)
    return RELEASE_NEWS.render(
        item=item, version=version, anchor_prefix=anchor_prefix, grouped=grouped,
        summary=summary, additional=additional,
        groups=[(NEWS_RUBRICS.get(kind, ""), entries) for kind, entries in groups.items()],
        sri_url=sri_links.get(version),
    ).strip()


def assemble_news(source: Path, output: Path, version: Version, *,
                  published: set[Version], categories: dict[str, str], migration_preview: bool = False) -> None:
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
    final_release = not version.is_prerelease and version.local is None
    guide_items = [item for item in all_items if item.version in published or
                   ((migration_preview or final_release) and item.version.release == version.release)]
    inventory = migration_inventory(guide_items)
    guide_series = {
        item.series for item in guide_items if item.recipes() or _read(item.source / "upgrade.rst")
    }
    majors: dict[int, list[Release]] = {}
    for item in items:
        majors.setdefault(item.version.major, []).append(item)
    current_major = items[0].version.major if items else None
    entries = [f"Bokeh {major}.x releases <releases/{major}/index>" for major in majors]
    entries.append("releases/archive")
    landing = []
    aliases = []
    for major, group in majors.items():
        is_current = major == current_major
        sections = []
        for series, versions in _group(group).items():
            slug = series.replace(".", "-")
            guide_url = f"{GUIDE}{series}/" if series in guide_series else None
            bodies = [_news_body(item, inventory, sri_links, categories, grouped=True) for item in versions]
            if is_current:
                landing.append(RELEASE_SERIES.render(
                    series=series, slug=slug, guide_url=guide_url, releases=bodies, anchor_prefix="",
                ).strip())
                bodies = [_news_body(item, inventory, sri_links, categories, grouped=True,
                                     anchor_prefix="major-") for item in versions]
            sections.append(RELEASE_SERIES.render(
                series=series, slug=slug, guide_url=guide_url, releases=bodies,
                anchor_prefix="major-" if is_current else "",
            ).strip())
            # Preserve the previous series URLs while keeping them out of navigation.
            target = "../../../releases.html" if is_current else "../index.html"
            _write(output, f"{major}/{series}/index", RELEASE_REDIRECT.render(
                series=series, slug=slug, target=target,
            ).strip())
            if not is_current:
                aliases.extend(versions)
        _write(output, f"{major}/index", RELEASE_MAJOR.render(major=major, sections=sections).strip())
    _write(output, "landing", RELEASE_LANDING.render(
        sections=landing, aliases=aliases, entries=entries,
    ).strip(), suffix=".inc")
    pages = {"archive.rst"}
    pages.update(f"{major}/index.rst" for major in majors)
    pages.update(f"{item.version.major}/{item.series}/index.rst" for item in items)
    for path in output.glob("[0-9]*/**/index.rst"):
        if path.relative_to(output).as_posix() not in pages:
            path.unlink()
    _write(output, "archive", RELEASE_ARCHIVE.render(
        releases=[_news_body(item, inventory, sri_links, categories, anchor_prefix="archive-") for item in items],
    ).strip())


def _generate_news(app: Sphinx) -> None:
    docs = Path(app.srcdir) / "docs"
    cards = json.loads((Path(app.srcdir) / "_static" / GITHUB_LINK_CARDS).read_text(encoding="utf-8"))
    categories = {key: entry[2] for key, entry in cards.items() if len(entry) > 2 and entry[2] in NEWS_RUBRICS}
    assemble_news(docs / "releases", docs / "releases", Version(app.config.release),
                  published=published_versions(strict=bool(os.environ.get("BOKEH_DOCS_VERSION")),
                                               source=docs / "releases"), categories=categories,
                  migration_preview=app.config.bokeh_migration_preview)


def setup(app: Sphinx) -> SphinxParallelSpec:
    app.add_config_value("bokeh_migration_preview", False, "html", types=[bool])
    app.connect("builder-inited", _generate_news)
    return {"parallel_read_safe": True, "parallel_write_safe": True}
