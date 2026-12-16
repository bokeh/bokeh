#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAttributeAccessIssue=false, reportIndexIssue=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from functools import wraps
from inspect import Parameter, Signature, signature
from typing import Any, Callable, cast

from ..models.sources import IndexedDataSource
from ._docstring import ParameterSpec, generate_docstring
from ._renderer import create_renderer

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'glyph_method',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

type GlyphPreprocessor = Callable[[dict[str, Any]], IndexedDataSource | None]

def glyph_method[F: Callable[..., Any]](glyphclass: Any, *, preprocess: GlyphPreprocessor | None = None,
                                       parameter_defaults: dict[str, Any] | None = None) -> Callable[[F], F]:
    ''' Replace a method with one that creates a renderer for ``glyphclass``.

    The decorated method only provides the typed signature and extra docs.
    Its body is never called. ``preprocess``, if given, can adjust the keyword
    arguments (including positional arguments mapped to their names) before
    the renderer is created.
    '''
    def decorator(func: F) -> F:
        parameters = cast(list[ParameterSpec], glyphclass.parameters())
        if parameter_defaults is not None:
            parameters = [(param.replace(default=parameter_defaults[param.name]), typ, doc)
                          if param.name in parameter_defaults else (param, typ, doc)
                          for param, typ, doc in parameters]

        sigparams = [Parameter("self", Parameter.POSITIONAL_OR_KEYWORD)] + [x[0] for x in parameters] + [Parameter("kwargs", Parameter.VAR_KEYWORD)]

        @wraps(func)
        def wrapped(self: Any, *args: Any, **kwargs: Any) -> Any:
            if len(args) > len(glyphclass._args):
                raise TypeError(f"{wrapped.__name__} takes {len(glyphclass._args)} positional argument but {len(args)} were given")
            for arg, param in zip(args, sigparams[1:]):
                if param.name in kwargs:
                    raise TypeError(f"{wrapped.__name__} got multiple values for argument {param.name!r}")
                kwargs[param.name] = arg
            implicit_source = preprocess(kwargs) if preprocess is not None else None
            if self.coordinates is not None:
                kwargs.setdefault("coordinates", self.coordinates)
            return create_renderer(glyphclass, self.plot, implicit_source=implicit_source, **kwargs)

        cast(Any, wrapped).__signature__ = Signature(parameters=sigparams, return_annotation=signature(func).return_annotation)

        wrapped.__doc__ = generate_docstring(glyphclass, parameters, func.__doc__)

        return cast(F, wrapped)

    return decorator

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
