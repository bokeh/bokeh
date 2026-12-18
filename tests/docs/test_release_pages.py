from pathlib import Path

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
    assert "/tree/3.10.2/src/bokeh/_sri/3.10.2.json" in major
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

    def unavailable(*args, **kwargs):
        raise URLError("Offline")

    monkeypatch.setattr(pages, "urlopen", unavailable)
    monkeypatch.setattr(pages, "check_output", lambda *args, **kwargs: "3.10.2\n4.0.0rc1\n")
    with pytest.warns(UserWarning, match="local stable Git tags"):
        assert pages.published_versions() == {Version("3.10.2")}
    with pytest.raises(URLError):
        pages.published_versions(strict=True)


def test_final_release_links_to_guide_published_during_deploy(release_sources: Path, tmp_path: Path) -> None:
    output = tmp_path / "news"
    assemble_news(release_sources, output, Version("4.0.0"), published=PUBLISHED, categories={})
    landing = (output / "landing.inc").read_text()
    assert "/migration-guide/4.0/#migration-4-0-0-34567" in landing
