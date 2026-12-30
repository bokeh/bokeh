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

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from typing import TYPE_CHECKING, Any

from ..transform import stack
from ..util.datatypes import SequenceLike, is_SequenceLike

if TYPE_CHECKING:
    from ..core.has_props import HasProps

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'double_stack',
    'single_stack',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

def _validate_stackers(stackers: object) -> None:
    if not is_SequenceLike(stackers):
        raise ValueError("Stackers must be a sequence")

def _is_broadcast_value(glyph: type[HasProps] | None, name: str, value: Any) -> bool:
    """Whether a keyword value should be distributed across the stackers.

    A list or tuple can either be one complete glyph property value (e.g.
    ``border_radius=(16, 0, 16, 0)`` or ``line_dash=[6, 3]``) or a sequence
    with one value per stacker (e.g. ``color=["blue", "red"]``). Prefer the
    former whenever the target glyph property accepts the value as a whole.
    """
    if not isinstance(value, (list, tuple)):
        return False
    if glyph is None:
        return True
    descriptor = glyph.lookup(name, raises=False)
    if descriptor is None:
        return True
    return not descriptor.property.is_valid(value)

def single_stack(stackers: SequenceLike[str], spec: str, *, glyph: type[HasProps] | None = None, **kw: Any) -> list[dict[str, Any]]:
    _validate_stackers(stackers)

    if spec in kw:
        raise ValueError(f"Stack property '{spec}' cannot appear in keyword args")

    lengths = { len(x) for k, x in kw.items() if _is_broadcast_value(glyph, k, x) }

    # lengths will be empty if there are no kwargs supplied at all
    if len(lengths) > 0:
        if len(lengths) != 1:
            raise ValueError(f"Keyword argument sequences for broadcasting must all be the same lengths. Got lengths: {sorted(list(lengths))!r}")
        if lengths.pop() != len(stackers):
            raise ValueError("Keyword argument sequences for broadcasting must be the same length as stackers")

    s: list[str] = []

    _kw: list[dict[str, Any]] = []

    for i, val in enumerate(stackers):
        d: dict[str, Any] = {'name': val}
        s.append(val)

        d[spec] = stack(*s)

        for k, v in kw.items():
            if _is_broadcast_value(glyph, k, v):
                d[k] = v[i]
            else:
                d[k] = v

        _kw.append(d)

    return _kw

def double_stack(stackers: SequenceLike[str], spec0: str, spec1: str, *, glyph: type[HasProps] | None = None, **kw: Any) -> list[dict[str, Any]]:
    _validate_stackers(stackers)

    for name in (spec0, spec1):
        if name in kw:
            raise ValueError(f"Stack property '{name}' cannot appear in keyword args")

    lengths = { len(x) for k, x in kw.items() if _is_broadcast_value(glyph, k, x) }

    # lengths will be empty if there are no kwargs supplied at all
    if len(lengths) > 0:
        if len(lengths) != 1:
            raise ValueError(f"Keyword argument sequences for broadcasting must all be the same lengths. Got lengths: {sorted(list(lengths))!r}")
        if lengths.pop() != len(stackers):
            raise ValueError("Keyword argument sequences for broadcasting must be the same length as stackers")

    s0: list[str] = []
    s1: list[str] = []

    _kw: list[dict[str, Any]] = []

    for i, val in enumerate(stackers):
        d: dict[str, Any] = {'name': val}
        s0 = list(s1)
        s1.append(val)

        d[spec0] = stack(*s0)
        d[spec1] = stack(*s1)

        for k, v in kw.items():
            if _is_broadcast_value(glyph, k, v):
                d[k] = v[i]
            else:
                d[k] = v

        _kw.append(d)

    return _kw

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
