#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
"""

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

from typing import Any

from .singletons import Undefined

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "PropertyError",
    "UnknownPropertyError",
    "ValidationError",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

class PropertyError(ValueError):
    """ Base class for errors raised by the properties system when a value
    is rejected, e.g. while setting a property of a model.

    """

class ValidationError(PropertyError):
    """ Raised when a value doesn't match the type of a property, e.g. by
    ``Property.validate()``.

    """

    detail: str | None
    """ The reason for the failure, without the ``failed to validate`` prefix. """

    value: Any
    """ The rejected value, if known (see ``has_value``). """

    has_value: bool

    def __init__(self, message: str, *, detail: str | None = None, value: Any = Undefined) -> None:
        super().__init__(message)
        self.detail = detail
        self.has_value = value is not Undefined
        self.value = value if self.has_value else None

class UnknownPropertyError(AttributeError):
    """ Raised when setting or getting an attribute that isn't a property
    of a model.

    """

    suggestions: list[str]
    """ Names of properties similar to the unknown one, if any. """

    def __init__(self, message: str, *, suggestions: list[str] | None = None) -> None:
        super().__init__(message)
        self.suggestions = suggestions if suggestions is not None else []

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
