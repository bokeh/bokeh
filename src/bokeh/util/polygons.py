#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Internal helpers for geometry coordinates. '''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------
from collections.abc import Iterable

import numpy as np
from numpy.typing import ArrayLike

from ..geometry import MultiLineString, MultiPolygon, multi_line_string, multi_polygon

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "multi_line_geometry",
    "multi_polygon_geometry",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------


def multi_line_geometry(xs: ArrayLike, ys: ArrayLike) -> MultiLineString:
    """Turn a contour level's NaN-separated coordinates into distinct paths."""
    points = np.column_stack((xs, ys))
    finite = np.isfinite(points).all(axis=1)
    # Each transition starts or ends a finite run, even at the array boundaries.
    bounds = np.flatnonzero(np.diff(finite, prepend=False, append=False))
    return multi_line_string([points[start:end] for start, end in bounds.reshape(-1, 2)])


def multi_polygon_geometry(
    xs: Iterable[Iterable[ArrayLike]],
    ys: Iterable[Iterable[ArrayLike]],
) -> MultiPolygon:
    coordinates = [
        [np.column_stack((x_ring, y_ring)) for x_ring, y_ring in zip(x_part, y_part, strict=True)]
        for x_part, y_part in zip(xs, ys, strict=True)
    ]
    return multi_polygon(coordinates)
