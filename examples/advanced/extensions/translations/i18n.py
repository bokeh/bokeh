''' Define a custom i18n model with configurable locale, translation strings, languages and automatic translations.

.. bokeh-example-metadata::
    :title: I18n
    :keywords: i18n
    :apis: bokeh.model.Model
    :no-index:
'''

from __future__ import annotations

# Standard library imports
from typing import Any

# Bokeh imports
from bokeh.core.property.any import Any as AnyProperty
from bokeh.core.property.container import Dict, List, Tuple
from bokeh.core.property.either import Either
from bokeh.core.property.primitive import Bool, String
from bokeh.model import Model


class I18n(Model):
    """ Allows to configure i18n aspects of the document, its models and the application. """

    __implementation__ = "i18n.ts"

    # explicit __init__ to support Init signatures
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)

    locale = String(default="en", help="""
    Currently selected language locale code.
    """)

    locales_codes = List(String, default=["en"], help="""
    List of locales codes supported.
    """)

    translations = Dict(String, Either(Dict(String, String), Dict(String, AnyProperty)), default={}, help="""
    Dictionary with all the defined translations dictionaries available.
    """)

    languages = List(Tuple(String, String), default=[("English", "en")], help="""
    List of tuples with supported locales codes and their respective label to show.
    """)

    source_language = String(default="en", help="""
    Language locale code of the source language of the strings.
    """)

    auto_t_enabled = Bool(default=False, help="""
    If auto translations (only Chrome >= 138) should be done.
    """)
