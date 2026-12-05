#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
"""
Models representing selector queries for UI components.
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


from typing import TYPE_CHECKING

from ..core.has_props import abstract
from ..core.property.primitive import String
from ..core.property.required import Required
from ..model import Model

# <generated: tools/codegen/inits.py>
if TYPE_CHECKING:
    from abc import abstractmethod
    from typing import Unpack

    from ..inits import (
        ByClassInit,
        ByCSSInit,
        ByIDInit,
        ByXPathInit,
        SelectorInit,
    )
# </generated>

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "ByID",
    "ByClass",
    "ByCSS",
    "ByXPath",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@abstract
class Selector(Model):
    """ Base class for selector queries. """

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[SelectorInit]) -> None: ...
    # </generated>

class ByID(Selector):
    """ Represents a CSS ID selector query. """

    _init_args = ("query",)

    query = Required(String, help="""
    Element CSS ID without ``#`` prefix. Alternatively use ``ByCSS("#id")``.
    """)

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        def __init__(self, query: str = ..., /, **kwargs: Unpack[ByIDInit]) -> None: ...  # pyright: ignore[reportGeneralTypeIssues]
    # </generated>

class ByClass(Selector):
    """ Represents a CSS class selector query. """

    _init_args = ("query",)

    query = Required(String, help="""
    CSS class name without ``.`` prefix. Alternatively use ``ByCSS(".class")``.
    """)

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        def __init__(self, query: str = ..., /, **kwargs: Unpack[ByClassInit]) -> None: ...  # pyright: ignore[reportGeneralTypeIssues]
    # </generated>

class ByCSS(Selector):
    """ Represents a CSS selector query. """

    _init_args = ("query",)

    query = Required(String, help="""
    CSS selector query (see https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_Selectors).
    """)

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        def __init__(self, query: str = ..., /, **kwargs: Unpack[ByCSSInit]) -> None: ...  # pyright: ignore[reportGeneralTypeIssues]
    # </generated>

class ByXPath(Selector):
    """ Represents an XPath selector query. """

    _init_args = ("query",)

    query = Required(String, help="""
    XPath selector query (see https://developer.mozilla.org/en-US/docs/Web/XPath).
    """)

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        def __init__(self, query: str = ..., /, **kwargs: Unpack[ByXPathInit]) -> None: ...  # pyright: ignore[reportGeneralTypeIssues]
    # </generated>

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
