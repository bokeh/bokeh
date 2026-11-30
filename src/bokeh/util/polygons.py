#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Internal helpers for polygon geometry. '''
from __future__ import annotations

from collections.abc import Iterable

import numpy as np
from numpy.typing import ArrayLike

from ..geometry import MultiPolygon, multi_polygon


def multi_polygon_geometry(
    xs: Iterable[Iterable[ArrayLike]],
    ys: Iterable[Iterable[ArrayLike]],
) -> MultiPolygon:
    coordinates = [
        [np.column_stack((x_ring, y_ring)) for x_ring, y_ring in zip(x_part, y_part, strict=True)]
        for x_part, y_part in zip(xs, ys, strict=True)
    ]
    return multi_polygon(coordinates)
