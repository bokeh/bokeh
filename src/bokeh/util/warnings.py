#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Provide Bokeh warning utilities. '''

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
import sys
import warnings
from os import sep
from os.path import dirname

if sys.version_info >= (3, 13):
    from warnings import deprecated  # novermin
else:
    from typing_extensions import deprecated

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'BOKEH_DEPRECATION_MESSAGE_PATTERN',
    'BokehDeprecationWarning',
    'BokehUserWarning',
    'deprecated',
    'find_stack_level',
    'warn',
    'warn_deprecated',
)

BOKEH_DEPRECATION_MESSAGE_PATTERN = r".* was deprecated in Bokeh "

# Include the separator so sibling directories aren't treated as part of Bokeh.
_BOKEH_WARNING_PREFIXES = (dirname(dirname(__file__)) + sep,)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class BokehDeprecationWarning(DeprecationWarning):
    """A deprecation warning that applications can filter separately in Bokeh 3.x."""

class BokehUserWarning(UserWarning):
    """A user warning that applications can filter separately."""

def warn(message: str, category: type[Warning] | None = None, stacklevel: int | None = None) -> None:
    """Issue a warning attributed to the caller outside Bokeh unless given an explicit stack level."""
    if stacklevel is None:
        warnings.warn(message, category, skip_file_prefixes=_BOKEH_WARNING_PREFIXES)
    else:
        warnings.warn(message, category, stacklevel=stacklevel)

def warn_deprecated(old: str, new: str, *, since: tuple[int, int, int], extra: str | None = None) -> None:
    """Issue a versioned deprecation warning with a suggested replacement."""
    version = ".".join(map(str, since))
    message = f"{old!r} was deprecated in Bokeh {version} and will be removed, use {new!r} instead."
    if extra is not None:
        message += " " + extra.strip()
    warn(message, BokehDeprecationWarning)

def find_stack_level() -> int:
    """Find the first place in the stack that is not inside Bokeh.

    Inspired by: pandas.util._exceptions.find_stack_level
    """
    import inspect
    import os

    import bokeh

    pkg_file = getattr(bokeh, "__file__", None)
    if pkg_file is None:
        return 2

    pkg_dir = os.path.dirname(pkg_file)

    # https://stackoverflow.com/questions/17407119/python-inspect-stack-is-slow
    frame = inspect.currentframe()
    n = 0
    try:
        while frame:
            fname = inspect.getfile(frame)
            if fname.startswith(pkg_dir):
                frame = frame.f_back
                n += 1
            else:
                break
    finally:
        del frame
    return n

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
