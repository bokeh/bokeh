#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Type aliases of values of Bokeh's properties.

These aliases are evaluated lazily, so they can refer to models without
importing them at runtime.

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

if TYPE_CHECKING:
    import datetime

    from .models.nodes import Node
    from .models.ranges import Factor
    from .models.text import BaseText

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

type NonNegative[T] = T
type Positive[T] = T
type Readonly[T] = T

type TextLike = str | BaseText

type Date = str | datetime.date
type Datetime = str | datetime.date | datetime.datetime
type Time = str | datetime.time
type TimeDelta = datetime.timedelta

type Color = str | tuple[int, int, int] | tuple[int, int, int, float]
type ColorHex = Color

type Alpha = float
type Size = float
type Angle = float
type Percent = float

type FontSize = str
type FontStyle = str

type Regex = str

type Bytes = bytes
type JSON = str

type CoordinateLike = float | Datetime | Factor
type Coordinate = CoordinateLike | Node

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
