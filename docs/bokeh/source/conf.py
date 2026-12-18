# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------

import locale

locale.setlocale(locale.LC_TIME, "C")

import os
import re
from datetime import date
from pathlib import Path

from sphinx.errors import SphinxError
from sphinx.util import logging

from bokeh import __version__
from bokeh.settings import settings

# -- Project configuration -----------------------------------------------------

author = "Bokeh Contributors"
year = date.today().year

copyright = f"©{year} {author}."

project = "Bokeh"

release = version = settings.docs_version() or __version__

# -- Sphinx configuration -----------------------------------------------------

add_module_names = False

exclude_patterns = ["docs/includes/*", "docs/releases/[0-9]*.[0-9]*.[0-9]*/**"]

extensions = [
    "sphinxext.opengraph",
    "sphinx_copybutton",
    "sphinx_design",
    "sphinx_favicon",
    "sphinx.ext.autodoc",
    "sphinx.ext.autosummary",
    "sphinx.ext.duration",
    "sphinx.ext.ifconfig",
    "sphinx.ext.napoleon",
    "sphinx.ext.intersphinx",
    "sphinx.ext.viewcode",
    "sphinx_llm.txt",
    "bokeh.sphinxext.bokeh_plot",
    "bokeh.sphinxext._internal.bokeh_autodoc",
    "bokeh.sphinxext._internal.bokeh_dataframe",
    "bokeh.sphinxext._internal.bokeh_color",
    "bokeh.sphinxext._internal.bokeh_enum",
    "bokeh.sphinxext._internal.bokeh_example_metadata",
    "bokeh.sphinxext._internal.bokeh_gallery",
    "bokeh.sphinxext._internal.bokeh_markdown",
    "bokeh.sphinxext._internal.bokeh_model",
    "bokeh.sphinxext._internal.bokeh_options",
    "bokeh.sphinxext._internal.bokeh_palette",
    "bokeh.sphinxext._internal.bokeh_palette_group",
    "bokeh.sphinxext._internal.bokeh_prop",
    "bokeh.sphinxext._internal.bokeh_release_pages",
    "bokeh.sphinxext._internal.bokeh_roles",
    "bokeh.sphinxext._internal.bokeh_sampledata_xref",
    "bokeh.sphinxext._internal.bokeh_settings",
    "bokeh.sphinxext._internal.bokeh_sitemap",
    "bokeh.sphinxext._internal.bokehjs_content",
]

needs_sphinx = "4.3.2"

rst_epilog = open("rst_epilog.txt").read()

# -- Extensions configuration --------------------------------------------------

autodoc_member_order = "groupwise"

autodoc_type_aliases = {
    "ArrayLike": "ArrayLike",  # This avoids complicated Unions in generated docs
}

bokeh_example_subdirs = [
    "advanced/extensions",
    "advanced/integration",
    "basic/*",
    "interaction/*",
    "models",
    "models/structure",
    "output/webgl",
    "plotting",
    "styling/*",
    "topics/*",
]

# Categories without a corresponding examples directory.
bokeh_example_categories = ["topics/vector_fields"]

copybutton_prompt_text = ">>> "

intersphinx_mapping = {
    "numpy"       : ("https://numpy.org/doc/stable/", None),
    "pandas"      : ("https://pandas.pydata.org/docs/", None),
    "python"      : ("https://docs.python.org/3/", None),
    "sphinx"      : ("https://www.sphinx-doc.org/en/master/", None),
    "xyzservices" : ("https://xyzservices.readthedocs.io/en/stable/", None),
}

# Markdown version of every page, and an llms.txt index of those pages

# Build the Markdown pages after the HTML pages, from the same doctrees. The
# default is a concurrent build with its own doctrees, which would run every
# bokeh-plot example a second time.
llms_txt_build_parallel = False

llms_txt_description = (
    "Bokeh is a Python library for creating interactive visualizations for modern web browsers. "
    "This index lists the Markdown version of the Bokeh documentation."
)

# These pages still have a Markdown version. They are left out of llms.txt
# because an agent that reads the index loads all of it into its context. With
# all pages, the index is about 150 KB instead of 33 KB, which costs an agent
# more than four times as many tokens. The pages that are listed link to the
# pages that are left out.
llms_txt_exclude = [
    "docs/examples/**",              # one page per example, linked from docs/examples
    "docs/reference/models/*/*/**",  # one page per model, linked from docs/reference/models/*
]

# An llms.txt in every directory would mostly repeat the reference tree.
llms_txt_nested_enabled = False

# Publish page.md next to page.html, without an additional page.html.md
llms_txt_suffix_mode = "replace"

# Write an anchor before each section and each API object, such as
# <a id="bokeh.plotting.figure.line"></a>. The links between Markdown pages
# have the same fragments as in HTML, for example
# figure.md#bokeh.plotting.figure.line. Without the anchors, nothing in the
# target Markdown page marks the place that such a link points to.
markdown_anchor_sections = True
markdown_anchor_signatures = True

# One line per paragraph
markdown_flavor = "github"

napoleon_include_init_with_doc = True

duration_n_slowest = 10
duration_write_json = None

ogp_site_url = "https://docs.bokeh.org/en/latest/"
ogp_image = "http://static.bokeh.org/og/logotype-on-hex.png"
ogp_custom_meta_tags = (
    '<meta name="image" property="og:image" content="http://static.bokeh.org/og/logotype-on-hex.png">',
)

pygments_style = "sphinx"

# suppress some useless and annoying messages from sphinx.ext.viewcode
logging.getLogger("sphinx.ext.viewcode").logger.addFilter(lambda rec: not rec.msg.startswith("Didn't find"))

# -- Options for HTML output ---------------------------------------------------

html_context = {
    "show_homepage_hero": True,
    "default_mode": "light",
    "AUTHOR": author,
    "DESCRIPTION": "Bokeh visualization library, documentation site.",
    "SITEMAP_BASE_URL": "https://docs.bokeh.org/en/", # Trailing slash is needed
    "VERSION": version,
}

html_js_files = ["github-hovercards.js"]
html_css_files = ["custom.css"]

html_static_path = ["_static"]

html_theme ="pydata_sphinx_theme"

html_title = f"{project} {version} Documentation"

# avoid CORS error on local docs build for the switcher.json file
if "BOKEH_DOCS_VERSION" in os.environ:
    json_url = "https://docs.bokeh.org/switcher.json"
else:
    json_url = "../switcher.json"
if "dev" in version or "rc" in version:
    version_match = "dev-" + re.match(r"\d\.\d+", version).group()
else:
    version_match = version

# html_logo configured in navbar-logo.html

html_theme_options = {
    "analytics": {
        "plausible_analytics_domain": "docs.bokeh.org",
        "plausible_analytics_url": "https://plausible.io/js/script.js",
    },
    "external_links": [
        {"name": "Tutorial",  "url": "https://github.com/bokeh/tutorial/"},
        {"name": "Community", "url": "https://bokeh.org/community/"},
    ],
    "github_url": "https://github.com/bokeh/bokeh",
    "navbar_align": "left",
    "navbar_end": ["navbar-icon-links"],
    "navbar_start": ["navbar-logo", "version-switcher"],
    "pygments_light_style": "xcode",
    "secondary_sidebar_items": ["page-toc", "edit-this-page"],
    "show_nav_level": 2,
    "show_toc_level": 1,
    "switcher": {
        "json_url": json_url,
        "version_match": version_match,
    },
    "use_edit_page_button": False,
    "show_version_warning_banner": True,
    "header_links_before_dropdown": 8,
}

html_sidebars = {
    "docs/examples": [],
    "docs/examples/**": [],
    "docs/gallery": [],
    "index": [],
    "*.rst": ["search-field.html", "sidebar-nav-bs.html"],
    "dev_guide/**": ["search-field.html", "sidebar-nav-bs.html"],
    "first_steps/**": ["search-field.html", "sidebar-nav-bs.html"],
    "reference/**": ["search-field.html", "sidebar-nav-bs.html"],
    "docs/releases*": ["search-field.html", "sidebar-nav-bs.html"],
    "user_guide/**": ["search-field.html", "sidebar-nav-bs.html"],
}

favicons = [
    {
        "rel": "icon",
        "sizes": "16x16",
        "href": "https://static.bokeh.org/favicon/favicon-16x16.png",
    },
    {
        "rel": "icon",
        "sizes": "32x32",
        "href": "https://static.bokeh.org/favicon/favicon-32x32.png",
    },
    {
        "rel": "apple-touch-icon",
        "sizes": "180x180",
        "href": "https://static.bokeh.org/favicon/apple-touch-icon.png",
    },
]

templates_path = ["_templates"]

def setup(app):
    for name in ("bokeh-hero.webp", "bokeh-hero-600.webp"):
        if not (Path(app.confdir) / "_static" / "images" / name).is_file():
            raise SphinxError(f"Missing homepage image {name}. Run python docs/bokeh/scripts/optimize_hero.py to regenerate it.")

    app.add_object_type("confval", "confval", objname="configuration value", indextemplate="pair: %s; configuration value")
    app.add_js_file(None, body=f"const BOKEH_CURRENT_VERSION = {version!r};", priority=100)
    app.add_js_file("custom.js")
