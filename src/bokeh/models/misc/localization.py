#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Models for configuring localization (translations) of user-facing text.

"""

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Standard library imports
import json
from pathlib import Path
from typing import Any

# Bokeh imports
from ...core.property.container import Dict, List
from ...core.property.either import Either
from ...core.property.nullable import Nullable
from ...core.property.primitive import String
from ...core.property.struct import Optional, Struct
from ...model import Model

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "Localization",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

PluralForms = Struct(
    zero=Optional(String),
    one=Optional(String),
    two=Optional(String),
    few=Optional(String),
    many=Optional(String),
    other=Optional(String),
)

Message = Either(String, PluralForms)

class Localization(Model):
    """ Configures the locale and user-provided translations of a document.

    User-facing text (button labels, titles, axis labels, tooltips, etc.) is
    translated at render time, using the text itself as a message ID. Text
    without a translation is displayed verbatim, so no API changes are needed
    to make an application translatable:

    .. code-block:: python

        curdoc().config.localization = Localization(
            locale="pl",
            catalogs={
                "pl": {
                    "Submit": "Wyślij",
                    "my_button.label": "Wyślij formularz",  # scoped by ``Model.name``
                    "{count} points": {"one": "{count} punkt", "few": "{count} punkty", "other": "{count} punktów"},
                },
            },
        )

    Data values (e.g. ``Text`` glyph's text) are not translated by default.
    Use the ``Localize`` transform (or ``bokeh.transform.localize()``) to opt in.

    """

    locale = Nullable(String, default=None, help="""
    The locale to use, e.g. ``"pl"`` or ``"pl-PL"``. If ``None``, the locale of
    the browser is used.
    """)

    fallback = List(String, default=[], help="""
    Locales to try, in order, when a message has no translation in ``locale``.
    Regional locales fall back to their language first (``"pl-PL"`` to ``"pl"``).
    """)

    catalogs = Dict(String, Dict(String, Message), default={}, help="""
    Per-locale mappings from message IDs to translations.

    A message ID is either the source text itself, or a scoped key of the form
    ``"<name>.<property>"``, where ``<name>`` is the value of ``Model.name``. The
    latter allows to disambiguate identical source texts.

    Translations can contain ``{name}`` placeholders, and can be given as plural
    forms (``zero``, ``one``, ``two``, ``few``, ``many``, ``other``), selected
    with ``Intl.PluralRules`` based on the ``count`` argument.
    """)

    @classmethod
    def from_files(cls, *paths: str | Path, locale: str | None = None, fallback: list[str] | None = None) -> Localization:
        """ Create localization from JSON catalog files, one per locale, where
        the locale is given by a file's stem, e.g. ``locales/pl.json``.

        """
        catalogs: dict[str, dict[str, Any]] = {}
        for path in map(Path, paths):
            catalogs[path.stem] = json.loads(path.read_text(encoding="utf-8"))
        return cls(locale=locale, fallback=fallback or [], catalogs=catalogs)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
