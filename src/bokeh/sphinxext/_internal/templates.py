# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
"""

"""

# -----------------------------------------------------------------------------
# Boilerplate
# -----------------------------------------------------------------------------
from __future__ import annotations

import logging  # isort:skip

log = logging.getLogger(__name__)

# -----------------------------------------------------------------------------
# Imports
# -----------------------------------------------------------------------------

from os.path import dirname, join

from jinja2 import Environment, FileSystemLoader, select_autoescape

# -----------------------------------------------------------------------------
# Globals and constants
# -----------------------------------------------------------------------------

__all__ = (
    "BJS_CODEPEN_INIT",
    "BJS_EPILOGUE",
    "BJS_HTML",
    "BJS_PROLOGUE",
    "COLOR_DETAIL",
    "ENUM_DETAIL",
    "GALLERY_PAGE",
    "JINJA_DETAIL",
    "MODEL_DETAIL",
    "RELEASE_NEWS",
    "RELEASE_SERIES",
    "RELEASE_MAJOR",
    "RELEASE_LANDING",
    "RELEASE_ARCHIVE",
    "RELEASE_REDIRECT",
    "MIGRATION_INDEX",
    "MIGRATION_SERIES",

    "OPTIONS_DETAIL",
    "PALETTE_DETAIL",
    "PALETTE_GROUP_DETAIL",
    "PROP_DETAIL",
    "SETTINGS_DETAIL",
)

# -----------------------------------------------------------------------------
# Private API
# -----------------------------------------------------------------------------

_templates_path = join(dirname(__file__), "_templates")

_env = Environment(
    loader=FileSystemLoader(_templates_path),
    autoescape=select_autoescape(["html"]),
)

# -----------------------------------------------------------------------------
# General API
# -----------------------------------------------------------------------------

# -----------------------------------------------------------------------------
# Dev API
# -----------------------------------------------------------------------------

BJS_PROLOGUE = _env.get_template("bokehjs_content_prologue.html")
BJS_EPILOGUE = _env.get_template("bokehjs_content_epilogue.html")

BJS_CODEPEN_INIT = _env.get_template("bokehjs_codepen_init.html")
BJS_HTML = _env.get_template("bokehjs_html_template.html")

COLOR_DETAIL = _env.get_template("color_detail.html")

ENUM_DETAIL = _env.get_template("enum_detail.rst")

EXAMPLE_METADATA = _env.get_template("example_metadata.rst")
EXAMPLE_INDEX = _env.get_template("example_index.rst")

GALLERY_PAGE = _env.get_template("gallery_page.rst")
GALLERY_DETAIL = _env.get_template("gallery_detail.rst")

JINJA_DETAIL = _env.get_template("jinja_detail.rst")

MODEL_DETAIL = _env.get_template("model_detail.rst")

OPTIONS_DETAIL = _env.get_template("options_detail.rst")

PALETTE_DETAIL = _env.get_template("palette_detail.html")

PALETTE_GROUP_DETAIL = _env.get_template("palette_group_detail.html")

PROP_DETAIL = _env.get_template("prop_detail.rst")

SETTINGS_DETAIL = _env.get_template("settings_detail.rst")

RELEASE_NEWS = _env.get_template("releases/news.rst")
RELEASE_SERIES = _env.get_template("releases/series.rst")
RELEASE_MAJOR = _env.get_template("releases/major.rst")
RELEASE_LANDING = _env.get_template("releases/landing.rst")
RELEASE_ARCHIVE = _env.get_template("releases/archive.rst")
RELEASE_REDIRECT = _env.get_template("releases/redirect.rst")
MIGRATION_INDEX = _env.get_template("releases/migration_index.rst")
MIGRATION_SERIES = _env.get_template("releases/migration_series.rst")

# -----------------------------------------------------------------------------
# Code
# -----------------------------------------------------------------------------
