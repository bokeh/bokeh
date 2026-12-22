#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

# pyright: reportIncompatibleVariableOverride=false

# Standard library imports
from dataclasses import dataclass
from typing import Literal, Sequence

# Bokeh imports
from .._types import Datetime, TextLike
from ..core.enums import (
    AlignType as Align,
    AutoType as Auto,
    CorrectionPolicyType as CorrectionPolicy,
    LabelOrientationType as LabelOrientation,
)
from ..core.has_props import abstract
from ..core.property_mixins import (
    ScalarAxisLabelTextProps as AxisLabelText,
    ScalarAxisLineProps as AxisLine,
    ScalarBackgroundFillProps as BackgroundFill,
    ScalarBackgroundHatchProps as BackgroundHatch,
    ScalarGroupTextProps as GroupText,
    ScalarMajorLabelTextProps as MajorLabelText,
    ScalarMajorTickLineProps as MajorTickLine,
    ScalarMinorTickLineProps as MinorTickLine,
    ScalarSeparatorLineProps as SeparatorLine,
    ScalarSubgroupTextProps as SubgroupText,
)
from .formatters import TickFormatter
from .labeling import LabelingPolicy
from .ranges import Factor
from .renderers import GuideRenderer
from .tickers import Ticker

class _Ticker:
    def __get__(self, obj: Axis, owner: type[Axis]) -> Ticker: ...
    def __set__(self, obj: Axis, value: Ticker | Sequence[float]) -> None: ...

@abstract
@dataclass(init=False)
class Axis(GuideRenderer, AxisLabelText, MajorLabelText, AxisLine, MajorTickLine, MinorTickLine, BackgroundFill, BackgroundHatch):

    dimension: Auto | Literal[0, 1] = ...

    face: Auto | Literal["front", "back"] = ...

    bounds: Auto | tuple[float, float] | tuple[Datetime, Datetime] = ...

    ticker: _Ticker = ...

    formatter: TickFormatter = ...

    axis_label: TextLike | None = ...

    axis_label_standoff: int = ...

    axis_label_orientation: LabelOrientation | float = ...

    axis_label_align: Align = ...

    axis_label_correction_policy: CorrectionPolicy = ...

    major_label_standoff: int = ...

    major_label_orientation: LabelOrientation | float = ...

    major_label_overrides: dict[float | str, TextLike] = ...

    major_label_policy: LabelingPolicy = ...

    major_tick_in: int = ...

    major_tick_out: int = ...

    minor_tick_in: int = ...

    minor_tick_out: int = ...

    fixed_location: None | float | Factor = ...

@abstract
@dataclass(init=False)
class ContinuousAxis(Axis):
    ...

@dataclass
class LinearAxis(ContinuousAxis):

    ...

@dataclass
class LogAxis(ContinuousAxis):

    ...

@dataclass
class CategoricalAxis(Axis, SeparatorLine, GroupText, SubgroupText):

    group_label_orientation: LabelOrientation | float = ...

    subgroup_label_orientation: LabelOrientation | float = ...

@dataclass
class DatetimeAxis(LinearAxis):

    ...

@dataclass
class MercatorAxis(LinearAxis):

    ...

@dataclass
class TimedeltaAxis(LinearAxis):

    ...
