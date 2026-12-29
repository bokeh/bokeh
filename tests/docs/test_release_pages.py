from pathlib import Path
from typing import Any
from xml.etree.ElementTree import ParseError

import pytest
from packaging.version import Version

from bokeh.sphinxext._internal.bokeh_release_pages import (
    assemble_migration,
    assemble_news,
    read_news_fragment,
    sitemap_versions,
)

PUBLISHED = {Version("3.10.0"), Version("3.9.0"), Version("3.10.2")}


def test_sitemap_versions() -> None:
    sitemap = b"""<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <sitemap><loc>https://docs.bokeh.org/en/latest/sitemap.xml</loc></sitemap>
      <sitemap><loc>https://docs.bokeh.org/en/dev-4.0/sitemap.xml</loc></sitemap>
      <sitemap><loc>https://docs.bokeh.org/en/3.10.2/sitemap.xml</loc></sitemap>
    </sitemapindex>"""
    assert sitemap_versions(sitemap) == {Version("3.10.2")}


@pytest.fixture
def release_sources(tmp_path: Path) -> Path:
    files = {
        "3.9.0/summary.rst": "Earlier series.\n\n* Earlier entry (:bokeh-pull:`11111`).\n",
        "3.10.0/summary.rst": "Feature release summary.\n\n* Shared maintenance.\n",
        "3.10.0/12345-news.rst": "* Correct an API.\n",
        "3.10.0/56789-news.rst": ".. migration: extensions\n\n* Introduce an API.\n",
        "3.10.0/67890-news.rst": ".. migration: 12345\n\n* Update support.\n",
        "3.10.0/12345-migration.rst": "Replace the API\n~~~~~~~~~~~~~~~\n\nUse the replacement.\n",
        "3.10.0/migration-topics/extensions.rst": "Update extensions\n~~~~~~~~~~~~~~~~~\n\nRebuild them.\n",
        "3.10.0/upgrade.rst": "Update extensions before deploying.\n",
        "3.10.2/23456-news.rst": "* Change to extension registration (:bokeh-pull:`23456`).\n",
        "4.0.0/34567-news.rst": "* Upcoming change.\n",
        "4.0.0/34567-migration.rst": "Upcoming recipe\n~~~~~~~~~~~~~~~\n\nComing soon.\n",
    }
    source = tmp_path / "releases"
    for name, text in files.items():
        path = source / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
    return source


def test_release_series_and_migration_links(release_sources: Path, tmp_path: Path) -> None:
    output = tmp_path / "news"
    assemble_news(release_sources, output, Version("4.0.0rc1"), published=PUBLISHED,
                  categories={"12345": "BUG", "56789": "FEAT", "67890": "TASK"})
    landing = (output / "landing.inc").read_text()
    assert "Upcoming change (:bokeh-pull:`34567`)." in landing
    assert ".. _series-4-0:\n\nBokeh 4.0\n---------" in landing
    assert "Earlier series." not in landing
    assert ":hidden:" in landing
    assert "Bokeh 4.x releases <releases/4/index>" in landing
    major = (output / "3/index.rst").read_text()
    assert major.index(".. _series-3-10:") < major.index(".. _series-3-9:")
    assert major.index("release-3-10-2") < major.index("release-3-10-0")
    assert "/migration-guide/3.10/#migration-3-10-0-12345" in major
    assert "/migration-guide/3.10/#migration-3-10-0-extensions" in major
    assert major.count("(:bokeh-pull:`12345`).") == 1
    assert major.count("(:bokeh-pull:`23456`).") == 1
    assert major.count("/migration-guide/3.10/#migration-3-10-0-12345") == 2
    assert ".. migration:" not in major
    assert major.index("Feature release summary.") < major.index("* Shared maintenance.")
    assert major.index("* Shared maintenance.") < major.index("Additional changes:")
    assert major.index("Additional changes:") < major.index(".. rubric:: Features")
    assert major.index(".. rubric:: Features") < major.index(".. rubric:: Bugs") < major.index(".. rubric:: Tasks")
    assert "**BUG**" not in major and "**FEAT**" not in major and "**TASK**" not in major
    assert "[`Migration guide </migration-guide/>`__]" not in major
    assert "Earlier series." in major
    earlier = major.split(".. _release-3-9-0:", 1)[1]
    assert "Earlier entry (:bokeh-pull:`11111`)." in earlier
    assert ".. rubric::" not in earlier
    assert "https://raw.githubusercontent.com/bokeh/bokeh/refs/tags/3.10.2/src/bokeh/_sri/3.10.2.json" in major
    assert "https://raw.githubusercontent.com/bokeh/bokeh/refs/tags/3.10.2/src/bokeh/_sri/3.9.0.json" in major
    assert "Table of SRI Hashes" not in major
    assert "/_sri/4.0.0.json" not in landing
    assert 'data-release-series-redirect href="../index.html#series-3-10"' in (
        output / "3/3.10/index.rst"
    ).read_text()


def test_migration_preview_and_published_anchors(release_sources: Path, tmp_path: Path) -> None:
    output = tmp_path / "guide"
    inventory = assemble_migration(release_sources, output, published=PUBLISHED)
    index = (output / "index.rst").read_text()
    assert ".. list-table::" in index
    assert ":doc:`3.10 <3.10/index>`" in index
    assert "oldest to newest" in index
    assert set(inventory) == {"3.10.0/12345", "3.10.0/extensions"}
    guide = (output / "3.10/index.rst").read_text()
    assert guide.index("Update extensions before deploying.") < guide.index("migration-3-10-0-12345")
    assert "Replace the API\n~~~~~~~~~~~~~~~" in guide
    assert "References: `#12345 <https://github.com/bokeh/bokeh/pull/12345>`__" in guide
    assert "Use the replacement.\n" in guide
    assert "\n\n(`#12345" not in guide
    assert "migration-3-10-2" not in guide
    assert not (output / "4.0/index.rst").exists()

    preview = assemble_migration(release_sources, tmp_path / "preview")
    assert preview["4.0.0/34567"] == "/migration-guide/4.0/#migration-4-0-0-34567"


def test_migration_index_orders_series_numerically(release_sources: Path, tmp_path: Path) -> None:
    for version in ("3.2.0", "3.9.0", "2.4.0"):
        directory = release_sources / version
        directory.mkdir(exist_ok=True)
        (directory / "upgrade.rst").write_text("Upgrade instructions.\n")
    output = tmp_path / "guide"
    assemble_migration(release_sources, output)
    index = (output / "index.rst").read_text().split(".. toctree::")[0]
    assert index.index("Bokeh 4.x") < index.index("Bokeh 3.x") < index.index("Bokeh 2.x")
    assert index.index(":doc:`3.2 ") < index.index(":doc:`3.9 ") < index.index(":doc:`3.10 ")


def test_migration_references_collect_and_deduplicate_links(release_sources: Path, tmp_path: Path) -> None:
    path = release_sources / "3.10.0/12345-migration.rst"
    path.write_text(
        "Replace the API\n~~~~~~~~~~~~~~~\n\n"
        "Use the replacement (`#12345 <https://github.com/bokeh/bokeh/pull/12345>`__).\n\n"
        "Handle errors (`#42 <https://github.com/bokeh/bokeh/issues/42>`__).\n\n"
        "See `implementation details <https://github.com/bokeh/bokeh/pull/12345>`__.\n\n"
        "After:\n\n.. code-block:: python\n\n    replacement()\n",
    )
    output = tmp_path / "guide"
    assemble_migration(release_sources, output, published=PUBLISHED)
    guide = (output / "3.10/index.rst").read_text()
    assert "References: `#12345 <https://github.com/bokeh/bokeh/pull/12345>`__, `#42 <https://github.com/bokeh/bokeh/issues/42>`__" in guide
    assert "Use the replacement.\n" in guide
    assert "Handle errors.\n" in guide
    assert "See `implementation details <https://github.com/bokeh/bokeh/pull/12345>`__." in guide
    assert "After:\n\n.. code-block:: python\n\n    replacement()" in guide
    assert guide.index("References:") < guide.index("Use the replacement.")


@pytest.mark.parametrize("target", ["missing", "extensions", "3.10.0/extensions", "../12345", "", "0"])
def test_invalid_migration_target_fails_the_news_build(
    release_sources: Path, tmp_path: Path, target: str,
) -> None:
    path = release_sources / "3.10.2/23456-news.rst"
    path.write_text(f".. migration: {target}\n\n* Change extension registration.\n")
    with pytest.raises(ValueError, match="migration"):
        assemble_news(release_sources, tmp_path / "news", Version("3.10.2"), published=PUBLISHED, categories={})


@pytest.mark.parametrize("text", ["* One.\n* Two.\n", "* One.\n  \n  * Nested.\n", "One.\n"])
def test_news_fragment_rejects_multiple_items_or_missing_marker(tmp_path: Path, text: str) -> None:
    path = tmp_path / "12345-news.rst"
    path.write_text(text)
    with pytest.raises(ValueError, match="Expected one RST bullet"):
        read_news_fragment(path)


def test_news_fragment_requires_blank_line_after_migration_comment(release_sources: Path) -> None:
    path = release_sources / "3.10.0/56789-news.rst"
    path.write_text(".. migration: extensions\n* Introduce an API.\n")
    with pytest.raises(ValueError, match="blank line"):
        read_news_fragment(path)


@pytest.mark.parametrize("preview", [False, True])
def test_unpublished_migration_links_are_preview_only(release_sources: Path, tmp_path: Path, preview: bool) -> None:
    output = tmp_path / "news"
    assemble_news(release_sources, output, Version("4.0.0rc1"), published=PUBLISHED,
                  categories={}, migration_preview=preview)
    landing = (output / "landing.inc").read_text()
    assert ("/migration-guide/4.0/" in landing) is preview


def test_sitemap_network_failure_falls_back_only_for_preview(monkeypatch: pytest.MonkeyPatch) -> None:
    from urllib.error import URLError

    from bokeh.sphinxext._internal import bokeh_release_pages as pages

    monkeypatch.delenv("BOKEH_RELEASE_SITEMAP", raising=False)

    def unavailable(*args: Any, **kwargs: Any) -> Any:
        raise URLError("Offline")

    monkeypatch.setattr(pages, "urlopen", unavailable)
    monkeypatch.setattr(pages, "check_output", lambda *args, **kwargs: "3.10.2\n4.0.0rc1\n")
    assert pages.published_versions() == {Version("3.10.2")}
    with pytest.raises(URLError):
        pages.published_versions(strict=True)


def test_final_release_links_to_guide_published_during_deploy(release_sources: Path, tmp_path: Path) -> None:
    output = tmp_path / "news"
    assemble_news(release_sources, output, Version("4.0.0"), published=PUBLISHED, categories={})
    landing = (output / "landing.inc").read_text()
    assert "/migration-guide/4.0/#migration-4-0-0-34567" in landing


@pytest.mark.parametrize("failure", [ConnectionResetError("reset"), b"not XML", b"<html/>"])
@pytest.mark.parametrize("git_available", [True, False])
def test_offline_preview_without_tags_uses_sources(
    release_sources: Path, monkeypatch: pytest.MonkeyPatch, failure: Exception | bytes, git_available: bool,
) -> None:
    from contextlib import nullcontext
    from subprocess import CalledProcessError
    from types import SimpleNamespace

    from bokeh.sphinxext._internal import bokeh_release_pages as pages

    monkeypatch.delenv("BOKEH_RELEASE_SITEMAP", raising=False)

    def unavailable(*args: Any, **kwargs: Any) -> Any:
        if isinstance(failure, Exception):
            raise failure
        return nullcontext(SimpleNamespace(read=lambda: failure))

    def tags(*args: Any, **kwargs: Any) -> str:
        if not git_available:
            raise CalledProcessError(128, "git")
        return ""

    monkeypatch.setattr(pages, "urlopen", unavailable)
    monkeypatch.setattr(pages, "check_output", tags)
    assert pages.published_versions(source=release_sources) == PUBLISHED | {Version("4.0.0")}
    with pytest.raises((OSError, ValueError, ParseError)):
        pages.published_versions(strict=True, source=release_sources)


def test_finder_files_are_ignored(release_sources: Path, tmp_path: Path) -> None:
    directory = release_sources / "3.10.0"
    (directory / '.DS_Store').write_bytes(b'Finder metadata')
    (directory / 'migration-topics/.DS_Store').write_bytes(b'Finder metadata')
    inventory = assemble_migration(release_sources, tmp_path / "guide")
    assert "3.10.0/12345" in inventory


def test_reference_extraction_preserves_code_and_prose() -> None:
    from bokeh.sphinxext._internal.bokeh_release_pages import migration_references

    issue = '`#42 <https://github.com/bokeh/bokeh/issues/42>`__'
    other = '`#43 <https://github.com/bokeh/bokeh/pull/43>`__'
    code = '`#99 <https://github.com/bokeh/bokeh/pull/99>`__'
    recipe = (
        f"Title\n~~~~~\n\nUse this (see {issue},\n{other}).\n\n"
        f"Behavior fixed in {issue}.\n\nReferences: {issue}\n\n"
        f".. code-block:: text\n\n    Literal {code}\n\n"
        f"Inline literal ``{code}`` stays too.\n"
    )
    body, refs = migration_references(recipe, '123')
    assert 'Use this.' in body
    assert f'Behavior fixed in {issue}.' in body
    assert 'References:' not in body
    assert f'Literal {code}' in body and f'``{code}``' in body
    assert set(refs.values()) == {'123', '42', '43'}


def test_references_after_inline_literals_preserve_punctuation() -> None:
    from bokeh.sphinxext._internal.bokeh_release_pages import migration_references

    body, refs = migration_references('Replace ``a`` with ``b``. `#12 <https://github.com/bokeh/bokeh/pull/12>`__', '123')
    assert body == 'Replace ``a`` with ``b``.'
    assert set(refs.values()) == {'123', '12'}


def test_release_docs_require_a_valid_sitemap(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from types import SimpleNamespace
    from urllib.error import URLError

    from bokeh.sphinxext._internal import bokeh_release_pages as pages

    static = tmp_path / '_static'
    static.mkdir()
    (static / pages.GITHUB_LINK_CARDS).write_text('{}')
    app: Any = SimpleNamespace(srcdir=tmp_path, config=SimpleNamespace(release='4.0.0', bokeh_migration_preview=False))
    monkeypatch.delenv('BOKEH_RELEASE_SITEMAP', raising=False)
    monkeypatch.setenv('BOKEH_DOCS_VERSION', '4.0.0')

    def unavailable(*args: Any, **kwargs: Any) -> Any:
        raise URLError('Offline')

    monkeypatch.setattr(pages, 'urlopen', unavailable)
    with pytest.raises(URLError):
        pages._generate_news(app)


def test_reference_extraction_handles_admonitions_without_touching_doctests() -> None:
    from bokeh.sphinxext._internal.bokeh_release_pages import migration_references

    issue = '`#42 <https://github.com/bokeh/bokeh/issues/42>`__'
    code = '`#99 <https://github.com/bokeh/bokeh/pull/99>`__'
    recipe = f'Title\n~~~~~\n\n.. note::\n\n    Update this (see {issue}).\n\n>>> print("{code}")\n'
    body, refs = migration_references(recipe, '123')
    assert 'Update this.' in body
    assert f'>>> print("{code}")' in body
    assert set(refs.values()) == {'123', '42'}


@pytest.mark.parametrize('empty', [
    '',
    '\n \t\n',
    '.. this file is intentionally blank do not remove\n',
    '\ufeff.. this file is intentionally blank do not remove\n',
    '\ufeff',
    '..\tThis is a comment.\n',
    '..\n   This is an ordinary comment continuation\n',
    '.. Retired advice.\n\n   Kept to prevent re-import.\n\n.. Another comment.\n',
])
def test_empty_fragments_and_guides_render_nothing(release_sources: Path, tmp_path: Path, empty: str) -> None:
    from bokeh.sphinxext._internal.bokeh_release_pages import read_migration_fragment

    directory = release_sources / '3.10.0'
    for name in ('12345-news.rst', '12345-migration.rst', 'summary.rst', 'upgrade.rst',
                 'migration-topics/extensions.rst'):
        (directory / name).write_text(empty, encoding="utf-8")
    (directory / '56789-news.rst').write_text('.. migration: extensions\n\n* Keep this change.\n')
    assert read_news_fragment(directory / '12345-news.rst') == ('', None)
    assert read_migration_fragment(directory / '12345-migration.rst') == ''
    inventory = assemble_migration(release_sources, tmp_path / 'migration', published=PUBLISHED)
    assert '3.10.0/12345' not in inventory
    assert '3.10.0/extensions' not in inventory
    assert not (tmp_path / 'migration/3.10/index.rst').exists()
    assemble_news(release_sources, tmp_path / 'news', Version('4.0.0rc1'), published=PUBLISHED, categories={})
    major = (tmp_path / 'news/3/index.rst').read_text()
    assert ':bokeh-pull:`12345`' not in major
    assert 'Keep this change (:bokeh-pull:`56789`).' in major
    assert ':bokeh-pull:`67890`' in major
    assert '/migration-guide/3.10/' not in major


@pytest.mark.parametrize('content', [
    '.. note::\n\n   Keep this advice.\n',
    '..   note::\n\n   Keep this advice.\n',
    '.. _target:\n',
    '.. |replacement| replace:: content\n',
    '.. [1] Footnote content.\n',
    '.. _malformed target\n',
    '.. |malformed substitution\n',
    '..\n\n   This is a block quote, not a comment.\n',
])
def test_rst_markup_is_not_mistaken_for_comments(release_sources: Path, tmp_path: Path, content: str) -> None:
    directory = release_sources / '3.9.0'
    (directory / 'upgrade.rst').write_text(content)
    assemble_migration(release_sources, tmp_path / 'guide', published=PUBLISHED)
    assert content.strip() in (tmp_path / 'guide/3.9/index.rst').read_text()
