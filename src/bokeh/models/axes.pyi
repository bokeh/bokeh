#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

# pyright: reportIncompatibleVariableOverride=false

from abc import abstractmethod
from typing import Literal, Sequence, Unpack

from .._types import Datetime, TextLike
from ..core.enums import (
    AlignType as Align,
    AutoType as Auto,
    AxisLabelStandoffModeType as AxisLabelStandoffMode,
    CorrectionPolicyType as CorrectionPolicy,
    LabelOrientationType as LabelOrientation,
)
from ..core.property_aliases import (
    BorderRadiusType as BorderRadius,
    PaddingType as Padding,
)
from ..core.property_mixins import (
    ScalarAxisLabelBackgroundFillProps as AxisLabelBackgroundFill,
    ScalarAxisLabelBackgroundHatchProps as AxisLabelBackgroundHatch,
    ScalarAxisLabelBorderLineProps as AxisLabelBorderLine,
    ScalarAxisLabelTextProps as AxisLabelText,
    ScalarAxisLineProps as AxisLine,
    ScalarBackgroundFillProps as BackgroundFill,
    ScalarBackgroundHatchProps as BackgroundHatch,
    ScalarGroupTextProps as GroupText,
    ScalarHoverAxisLabelBackgroundFillProps as HoverAxisLabelBackgroundFill,
    ScalarHoverAxisLabelBackgroundHatchProps as HoverAxisLabelBackgroundHatch,
    ScalarHoverAxisLabelBorderLineProps as HoverAxisLabelBorderLine,
    ScalarHoverAxisLabelTextProps as HoverAxisLabelText,
    ScalarHoverAxisLineProps as HoverAxisLine,
    ScalarHoverBackgroundFillProps as HoverBackgroundFill,
    ScalarHoverBackgroundHatchProps as HoverBackgroundHatch,
    ScalarHoverMajorLabelBackgroundFillProps as HoverMajorLabelBackgroundFill,
    ScalarHoverMajorLabelBackgroundHatchProps as HoverMajorLabelBackgroundHatch,
    ScalarHoverMajorLabelBorderLineProps as HoverMajorLabelBorderLine,
    ScalarHoverMajorLabelTextProps as HoverMajorLabelText,
    ScalarHoverMajorTickLineProps as HoverMajorTickLine,
    ScalarHoverMinorTickLineProps as HoverMinorTickLine,
    ScalarMajorLabelBackgroundFillProps as MajorLabelBackgroundFill,
    ScalarMajorLabelBackgroundHatchProps as MajorLabelBackgroundHatch,
    ScalarMajorLabelBorderLineProps as MajorLabelBorderLine,
    ScalarMajorLabelTextProps as MajorLabelText,
    ScalarMajorTickLineProps as MajorTickLine,
    ScalarMinorTickLineProps as MinorTickLine,
    ScalarSeparatorLineProps as SeparatorLine,
    ScalarSubgroupTextProps as SubgroupText,
    _ScalarAxisLabelBackgroundFillPropsInit as _AxisLabelBackgroundFillInit,
    _ScalarAxisLabelBackgroundHatchPropsInit as _AxisLabelBackgroundHatchInit,
    _ScalarAxisLabelBorderLinePropsInit as _AxisLabelBorderLineInit,
    _ScalarAxisLabelTextPropsInit as _AxisLabelTextInit,
    _ScalarAxisLinePropsInit as _AxisLineInit,
    _ScalarBackgroundFillPropsInit as _BackgroundFillInit,
    _ScalarBackgroundHatchPropsInit as _BackgroundHatchInit,
    _ScalarGroupTextPropsInit as _GroupTextInit,
    _ScalarHoverAxisLabelBackgroundFillPropsInit as _HoverAxisLabelBackgroundFillInit,
    _ScalarHoverAxisLabelBackgroundHatchPropsInit as _HoverAxisLabelBackgroundHatchInit,
    _ScalarHoverAxisLabelBorderLinePropsInit as _HoverAxisLabelBorderLineInit,
    _ScalarHoverAxisLabelTextPropsInit as _HoverAxisLabelTextInit,
    _ScalarHoverAxisLinePropsInit as _HoverAxisLineInit,
    _ScalarHoverBackgroundFillPropsInit as _HoverBackgroundFillInit,
    _ScalarHoverBackgroundHatchPropsInit as _HoverBackgroundHatchInit,
    _ScalarHoverMajorLabelBackgroundFillPropsInit as _HoverMajorLabelBackgroundFillInit,
    _ScalarHoverMajorLabelBackgroundHatchPropsInit as _HoverMajorLabelBackgroundHatchInit,
    _ScalarHoverMajorLabelBorderLinePropsInit as _HoverMajorLabelBorderLineInit,
    _ScalarHoverMajorLabelTextPropsInit as _HoverMajorLabelTextInit,
    _ScalarHoverMajorTickLinePropsInit as _HoverMajorTickLineInit,
    _ScalarHoverMinorTickLinePropsInit as _HoverMinorTickLineInit,
    _ScalarMajorLabelBackgroundFillPropsInit as _MajorLabelBackgroundFillInit,
    _ScalarMajorLabelBackgroundHatchPropsInit as _MajorLabelBackgroundHatchInit,
    _ScalarMajorLabelBorderLinePropsInit as _MajorLabelBorderLineInit,
    _ScalarMajorLabelTextPropsInit as _MajorLabelTextInit,
    _ScalarMajorTickLinePropsInit as _MajorTickLineInit,
    _ScalarMinorTickLinePropsInit as _MinorTickLineInit,
    _ScalarSeparatorLinePropsInit as _SeparatorLineInit,
    _ScalarSubgroupTextPropsInit as _SubgroupTextInit,
)
from .formatters import (
    TickFormatter,
)
from .labeling import LabelingPolicy
from .ranges import Factor
from .renderers.renderer import GuideRenderer, _GuideRendererInit
from .tickers import (
    Ticker,
)

class _AxisInit(_GuideRendererInit, _AxisLabelTextInit, _AxisLabelBackgroundFillInit, _AxisLabelBackgroundHatchInit,
        _AxisLabelBorderLineInit, _MajorLabelTextInit, _MajorLabelBackgroundFillInit, _MajorLabelBackgroundHatchInit,
        _MajorLabelBorderLineInit, _AxisLineInit, _MajorTickLineInit, _MinorTickLineInit, _BackgroundFillInit,
        _BackgroundHatchInit, _HoverAxisLabelTextInit, _HoverAxisLabelBackgroundFillInit, _HoverAxisLabelBackgroundHatchInit,
        _HoverAxisLabelBorderLineInit, _HoverMajorLabelTextInit, _HoverMajorLabelBackgroundFillInit,
        _HoverMajorLabelBackgroundHatchInit, _HoverMajorLabelBorderLineInit, _HoverAxisLineInit, _HoverMajorTickLineInit,
        _HoverMinorTickLineInit, _HoverBackgroundFillInit, _HoverBackgroundHatchInit, total=False):
    dimension: Auto | Literal[0, 1]
    face: Auto | Literal["front", "back"]
    bounds: Auto | tuple[float, float] | tuple[Datetime, Datetime]
    ticker: Ticker
    formatter: TickFormatter
    axis_label: TextLike | None
    axis_label_standoff: int
    axis_label_standoff_mode: AxisLabelStandoffMode
    axis_label_orientation: LabelOrientation | float
    axis_label_align: Align
    axis_label_padding: Padding
    axis_label_border_radius: BorderRadius
    axis_label_correction_policy: CorrectionPolicy
    major_label_standoff: int
    major_label_orientation: LabelOrientation | float
    major_label_overrides: dict[float | str, TextLike]
    major_label_policy: LabelingPolicy
    major_label_padding: Padding
    major_label_border_radius: BorderRadius
    major_tick_in: int
    major_tick_out: int
    minor_tick_in: int
    minor_tick_out: int
    fixed_location: None | float | Factor

class Axis(GuideRenderer, AxisLabelText, AxisLabelBackgroundFill, AxisLabelBackgroundHatch, AxisLabelBorderLine,
        MajorLabelText, MajorLabelBackgroundFill, MajorLabelBackgroundHatch, MajorLabelBorderLine, AxisLine,
        MajorTickLine, MinorTickLine, BackgroundFill, BackgroundHatch, HoverAxisLabelText, HoverAxisLabelBackgroundFill,
        HoverAxisLabelBackgroundHatch, HoverAxisLabelBorderLine, HoverMajorLabelText, HoverMajorLabelBackgroundFill,
        HoverMajorLabelBackgroundHatch, HoverMajorLabelBorderLine, HoverAxisLine, HoverMajorTickLine, HoverMinorTickLine,
        HoverBackgroundFill, HoverBackgroundHatch):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_AxisInit]) -> None: ...

    dimension: Auto | Literal[0, 1] = ...
    face: Auto | Literal["front", "back"] = ...
    bounds: Auto | tuple[float, float] | tuple[Datetime, Datetime] = ...
    ticker: Ticker = ...
    formatter: TickFormatter = ...
    axis_label: TextLike | None = ...
    axis_label_standoff: int = ...
    axis_label_standoff_mode: AxisLabelStandoffMode = ...
    axis_label_orientation: LabelOrientation | float = ...
    axis_label_align: Align = ...
    axis_label_padding: Padding = ...
    axis_label_border_radius: BorderRadius = ...
    axis_label_correction_policy: CorrectionPolicy = ...
    major_label_standoff: int = ...
    major_label_orientation: LabelOrientation | float = ...
    major_label_overrides: dict[float | str, TextLike] = ...
    major_label_policy: LabelingPolicy = ...
    major_label_padding: Padding = ...
    major_label_border_radius: BorderRadius = ...
    major_tick_in: int = ...
    major_tick_out: int = ...
    minor_tick_in: int = ...
    minor_tick_out: int = ...
    fixed_location: None | float | Factor = ...

class _ContinuousAxisInit(_AxisInit, total=False):
    ...

class ContinuousAxis(Axis):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_ContinuousAxisInit]) -> None: ...

class _LinearAxisInit(_ContinuousAxisInit, total=False):
    ...

class LinearAxis(ContinuousAxis):
    def __init__(self, **kwargs: Unpack[_LinearAxisInit]) -> None: ...


class _LogAxisInit(_ContinuousAxisInit, total=False):
    ...

class LogAxis(ContinuousAxis):
    def __init__(self, **kwargs: Unpack[_LogAxisInit]) -> None: ...


class _CategoricalAxisInit(_AxisInit, _SeparatorLineInit, _GroupTextInit, _SubgroupTextInit, total=False):
    group_label_orientation: LabelOrientation | float
    subgroup_label_orientation: LabelOrientation | float

class CategoricalAxis(Axis, SeparatorLine, GroupText, SubgroupText):
    def __init__(self, **kwargs: Unpack[_CategoricalAxisInit]) -> None: ...

    group_label_orientation: LabelOrientation | float = ...
    subgroup_label_orientation: LabelOrientation | float = ...

class _DatetimeAxisInit(_LinearAxisInit, total=False):
    ...

class DatetimeAxis(LinearAxis):
    def __init__(self, **kwargs: Unpack[_DatetimeAxisInit]) -> None: ...


class _MercatorAxisInit(_LinearAxisInit, total=False):
    ...

class MercatorAxis(LinearAxis):
    def __init__(self, **kwargs: Unpack[_MercatorAxisInit]) -> None: ...


class _TimedeltaAxisInit(_LinearAxisInit, total=False):
    ...

class TimedeltaAxis(LinearAxis):
    def __init__(self, **kwargs: Unpack[_TimedeltaAxisInit]) -> None: ...

class _PolarAxisInit(_GuideRendererInit, _AxisLineInit, _MajorLabelTextInit, total=False):
    major_label_overrides: dict[float | str, TextLike]
    ticker: Ticker | Sequence[float]
    formatter: TickFormatter

class PolarAxis(GuideRenderer, AxisLine, MajorLabelText):
    def __init__(self, **kwargs: Unpack[_PolarAxisInit]) -> None: ...

    major_label_overrides: dict[float | str, TextLike] = ...
    @property
    def ticker(self) -> Ticker: ...
    @ticker.setter
    def ticker(self, ticker: Ticker | Sequence[float]) -> None: ...
    formatter: TickFormatter = ...

class RadialAxis(PolarAxis):
    def __init__(self, **kwargs: Unpack[_PolarAxisInit]) -> None: ...

class _AngularAxisInit(_PolarAxisInit, total=False):
    wrap_labels: bool

class AngularAxis(PolarAxis):
    def __init__(self, **kwargs: Unpack[_AngularAxisInit]) -> None: ...
    wrap_labels: bool = ...
