#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from abc import abstractmethod
from typing import (
    Any,
    Callable,
    ClassVar,
    Literal,
    NotRequired,
    Sequence,
    TypedDict,
    Unpack,
)

from .._types import (
    Alpha,
    Color,
    Date,
    Datetime,
    NonNegative,
    Percent,
)
from ..core.enums import (
    AnchorType as Anchor,
    AutoType as Auto,
    DimensionsType as Dimensions,
    DimensionType as Dimension,
    LocationType as Location,
    PanDirectionType as PanDirection,
    RegionSelectionModeType as RegionSelectionMode,
    SelectionModeType as SelectionMode,
    SortDirectionType as SortDirection,
    ToolNameType as ToolName,
    TooltipAttachmentType as TooltipAttachment,
    TooltipFieldFormatterType as TooltipFieldFormatter,
)
from ..core.property_aliases import IconLikeType as IconLike
from ..model.model import Model, _ModelInit
from .annotations import BoxAnnotation, PolyAnnotation, Span
from .axes import Axis
from .callbacks import Callback, CustomJS
from .dom import DOMElement
from .glyph import Glyph, XYGlyph
from .glyphs import (
    HStrip,
    Line,
    LRTBGlyph,
    MultiLine,
    Patches,
    Rect,
    VStrip,
)
from .misc.group_by import GroupBy
from .ranges import Range
from .renderers import CrosshairAxisLabel, DataRenderer
from .renderers.axis_label import AxisLabelStyleOptions
from .renderers.glyph_renderer import ColumnarSourceRenderer, EditableRenderer
from .ui.menus import Menu, _MenuInit
from .ui.ui_element import UIElement, _UIElementInit

class Modifiers(TypedDict):
    shift: NotRequired[bool]
    ctrl: NotRequired[bool]
    alt: NotRequired[bool]

class _ToolInit(_ModelInit, total=False):
    icon: IconLike | None
    label: str | None
    description: str | None
    visible: bool
    group: str | bool

class Tool(Model):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_ToolInit]) -> None: ...

    icon: IconLike | None = ...
    label: str | None = ...
    description: str | None = ...
    visible: bool = ...
    group: str | bool = ...

    _known_aliases: ClassVar[dict[str, Callable[[], Tool]]]

    @classmethod
    def from_string(cls, name: str) -> Tool: ...
    @classmethod
    def register_alias(cls, name: str, constructor: Callable[[], Tool]) -> None: ...

class _ToolProxyInit(_ModelInit, total=False):
    tools: list[Tool]
    active: bool
    disabled: bool

class ToolProxy(Model):
    def __init__(self, **kwargs: Unpack[_ToolProxyInit]) -> None: ...

    tools: list[Tool] = ...
    active: bool = ...
    disabled: bool = ...

class _ActionToolInit(_ToolInit, total=False):
    ...

class ActionTool(Tool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_ActionToolInit]) -> None: ...

class _PlotActionToolInit(_ActionToolInit, total=False):
    ...

class PlotActionTool(ActionTool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_PlotActionToolInit]) -> None: ...

class _GestureToolInit(_ToolInit, total=False):
    ...

class GestureTool(Tool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_GestureToolInit]) -> None: ...

class _DragInit(_GestureToolInit, total=False):
    ...

class Drag(GestureTool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_DragInit]) -> None: ...

class _ScrollInit(_GestureToolInit, total=False):
    ...

class Scroll(GestureTool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_ScrollInit]) -> None: ...

class _TapInit(_GestureToolInit, total=False):
    ...

class Tap(GestureTool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_TapInit]) -> None: ...

class _SelectToolInit(_GestureToolInit, total=False):
    renderers: Auto | list[DataRenderer]

class SelectTool(GestureTool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_SelectToolInit]) -> None: ...

    renderers: Auto | list[DataRenderer] = ...

class _RegionSelectToolInit(_SelectToolInit, total=False):
    mode: RegionSelectionMode
    continuous: bool
    persistent: bool
    greedy: bool

class RegionSelectTool(SelectTool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_RegionSelectToolInit]) -> None: ...

    mode: RegionSelectionMode = ...
    continuous: bool = ...
    persistent: bool = ...
    greedy: bool = ...

class _InspectToolInit(_GestureToolInit, total=False):
    ...

class InspectTool(GestureTool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_InspectToolInit]) -> None: ...

# Properties that bokeh.layouts.gridplot() accepts in toolbar_options.
class _ToolbarOptions(TypedDict, total=False):
    logo: Literal["normal", "grey"] | None
    autohide: bool
    group: bool
    group_types: list[ToolName]
    active_drag: Auto | Drag | ToolProxy | None
    active_inspect: Auto | InspectTool | ToolProxy | Sequence[InspectTool] | None
    active_scroll: Auto | Scroll | ToolProxy | None
    active_tap: Auto | Tap | ToolProxy | None
    active_multi: Auto | GestureTool | ToolProxy | None

class _ToolbarInit(_UIElementInit, _ToolbarOptions, total=False):
    tools: list[Tool | ToolProxy]

class Toolbar(UIElement):
    def __init__(self, **kwargs: Unpack[_ToolbarInit]) -> None: ...

    tools: list[Tool | ToolProxy] = ...
    logo: Literal["normal", "grey"] | None = ...
    autohide: bool = ...
    group: bool = ...
    group_types: list[ToolName] = ...
    active_drag: Auto | Drag | ToolProxy | None = ...
    active_inspect: Auto | InspectTool | ToolProxy | Sequence[InspectTool] | None = ...
    active_scroll: Auto | Scroll | ToolProxy | None = ...
    active_tap: Auto | Tap | ToolProxy | None = ...
    active_multi: Auto | GestureTool | ToolProxy | None = ...

class _ToolMenuInit(_MenuInit, total=False):
    toolbar: Toolbar

class ToolMenu(Menu):
    def __init__(self, **kwargs: Unpack[_ToolMenuInit]) -> None: ...

    toolbar: Toolbar = ...

class _PanToolInit(_DragInit, total=False):
    dimensions: Dimensions

class PanTool(Drag):
    def __init__(self, **kwargs: Unpack[_PanToolInit]) -> None: ...

    dimensions: Dimensions = ...

class _ClickPanToolInit(_PlotActionToolInit, total=False):
    direction: PanDirection
    factor: Percent

class ClickPanTool(PlotActionTool):
    def __init__(self, **kwargs: Unpack[_ClickPanToolInit]) -> None: ...

    direction: PanDirection = ...
    factor: Percent = ...

class _RangeToolInit(_DragInit, total=False):
    x_range: Range | None
    y_range: Range | None
    x_interaction: bool
    y_interaction: bool
    overlay: BoxAnnotation
    start_gesture: Literal["pan", "tap", "none"]

class RangeTool(Drag):
    def __init__(self, **kwargs: Unpack[_RangeToolInit]) -> None: ...

    x_range: Range | None = ...
    y_range: Range | None = ...
    x_interaction: bool = ...
    y_interaction: bool = ...
    overlay: BoxAnnotation = ...
    start_gesture: Literal["pan", "tap", "none"] = ...

class _WheelPanToolInit(_ScrollInit, total=False):
    dimension: Dimension
    modifiers: Modifiers | str

class WheelPanTool(Scroll):
    def __init__(self, **kwargs: Unpack[_WheelPanToolInit]) -> None: ...

    dimension: Dimension = ...

    @property
    def modifiers(self) -> Modifiers: ...
    @modifiers.setter
    def modifiers(self, modifiers: Modifiers | str) -> None: ...

class _WheelZoomToolInit(_ScrollInit, total=False):
    dimensions: Dimensions
    renderers: Auto | list[DataRenderer]
    level: NonNegative[int]
    hit_test: bool
    hit_test_mode: Literal["point", "hline", "vline"]
    hit_test_behavior: GroupBy | Literal["only_hit", "group_by_name"] | list[list[DataRenderer]]
    maintain_focus: bool
    zoom_on_axis: bool
    zoom_together: Literal["none", "cross", "all"]
    speed: float
    modifiers: Modifiers | str

class WheelZoomTool(Scroll):
    def __init__(self, **kwargs: Unpack[_WheelZoomToolInit]) -> None: ...

    dimensions: Dimensions = ...
    renderers: Auto | list[DataRenderer] = ...
    level: NonNegative[int] = ...
    hit_test: bool = ...
    hit_test_mode: Literal["point", "hline", "vline"] = ...

    @property
    def hit_test_behavior(self) -> GroupBy | Literal["only_hit"]: ...
    @hit_test_behavior.setter
    def hit_test_behavior(self, hit_test_behavior: GroupBy | Literal["only_hit", "group_by_name"] | list[list[DataRenderer]]) -> None: ...

    maintain_focus: bool = ...
    zoom_on_axis: bool = ...
    zoom_together: Literal["none", "cross", "all"] = ...
    speed: float = ...

    @property
    def modifiers(self) -> Modifiers: ...
    @modifiers.setter
    def modifiers(self, modifiers: Modifiers | str) -> None: ...

class _CustomActionInit(_ActionToolInit, total=False):
    active: bool
    disabled: bool
    callback: Callback | None
    active_callback: Callback | Auto | None

class CustomAction(ActionTool):
    def __init__(self, **kwargs: Unpack[_CustomActionInit]) -> None: ...

    active: bool = ...
    disabled: bool = ...
    callback: Callback | None = ...
    active_callback: Callback | Auto | None = ...

class _SaveToolInit(_ActionToolInit, total=False):
    filename: str | None

class SaveTool(ActionTool):
    def __init__(self, **kwargs: Unpack[_SaveToolInit]) -> None: ...

    filename: str | None = ...

class _CopyToolInit(_ActionToolInit, total=False):
    ...

class CopyTool(ActionTool):
    def __init__(self, **kwargs: Unpack[_CopyToolInit]) -> None: ...

class _ResetToolInit(_PlotActionToolInit, total=False):
    ...

class ResetTool(PlotActionTool):
    def __init__(self, **kwargs: Unpack[_ResetToolInit]) -> None: ...

class _TapToolInit(_TapInit, _SelectToolInit, total=False):
    mode: SelectionMode
    behavior: Literal["select", "inspect"]
    gesture: Literal["tap", "doubletap"]
    modifiers: Modifiers | str
    callback: Callback | None

class TapTool(Tap, SelectTool):
    def __init__(self, **kwargs: Unpack[_TapToolInit]) -> None: ...

    mode: SelectionMode = ...
    behavior: Literal["select", "inspect"] = ...
    gesture: Literal["tap", "doubletap"] = ...
    modifiers: Modifiers | str = ...
    callback: Callback | None = ...

class _LoupeToolInit(_InspectToolInit, total=False):
    location: Auto | Anchor
    size: int
    magnification: float

class LoupeTool(InspectTool):
    def __init__(self, **kwargs: Unpack[_LoupeToolInit]) -> None: ...

    location: Auto | Anchor = ...
    size: int = ...
    magnification: float = ...

class _CrosshairToolInit(_InspectToolInit, total=False):
    overlay: Auto | Span | tuple[Span, Span]
    dimensions: Dimensions
    line_color: Color
    line_alpha: Alpha
    line_width: float
    axis_labels: Sequence[CrosshairAxisLabel]
    show_axis_labels: bool

class CrosshairTool(InspectTool):
    def __init__(self, **kwargs: Unpack[_CrosshairToolInit]) -> None: ...

    overlay: Auto | Span | tuple[Span, Span] = ...
    dimensions: Dimensions = ...
    line_color: Color = ...
    line_alpha: Alpha = ...
    line_width: float = ...
    axis_labels: list[CrosshairAxisLabel] = ...
    show_axis_labels: bool = ...
    def add_axis_labels(self, *, axis: Axis | None = ..., side: Location | None = ...,
        template: str = ..., **kwargs: Unpack[AxisLabelStyleOptions]) -> CrosshairAxisLabel: ...

class _BoxZoomToolInit(_DragInit, total=False):
    dimensions: Dimensions | Auto
    overlay: BoxAnnotation
    match_aspect: bool
    origin: Literal["corner", "center"]

class BoxZoomTool(Drag):
    def __init__(self, **kwargs: Unpack[_BoxZoomToolInit]) -> None: ...

    dimensions: Dimensions | Auto = ...
    overlay: BoxAnnotation = ...
    match_aspect: bool = ...
    origin: Literal["corner", "center"] = ...

class _ZoomBaseToolInit(_PlotActionToolInit, total=False):
    renderers: Auto | list[DataRenderer]
    dimensions: Dimensions
    factor: Percent
    level: NonNegative[int]

class ZoomBaseTool(PlotActionTool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_ZoomBaseToolInit]) -> None: ...

    renderers: Auto | list[DataRenderer] = ...
    dimensions: Dimensions = ...
    factor: Percent = ...
    level: NonNegative[int] = ...

class _ZoomInToolInit(_ZoomBaseToolInit, total=False):
    ...

class ZoomInTool(ZoomBaseTool):
    def __init__(self, **kwargs: Unpack[_ZoomInToolInit]) -> None: ...

class _ZoomOutToolInit(_ZoomBaseToolInit, total=False):
    maintain_focus: bool

class ZoomOutTool(ZoomBaseTool):
    def __init__(self, **kwargs: Unpack[_ZoomOutToolInit]) -> None: ...

    maintain_focus: bool = ...

class _BoxSelectToolInit(_DragInit, _RegionSelectToolInit, total=False):
    dimensions: Dimensions
    overlay: BoxAnnotation
    origin: Literal["corner", "center"]

class BoxSelectTool(Drag, RegionSelectTool):
    def __init__(self, **kwargs: Unpack[_BoxSelectToolInit]) -> None: ...

    dimensions: Dimensions = ...
    overlay: BoxAnnotation = ...
    origin: Literal["corner", "center"] = ...

class _LassoSelectToolInit(_DragInit, _RegionSelectToolInit, total=False):
    overlay: PolyAnnotation

class LassoSelectTool(Drag, RegionSelectTool):
    def __init__(self, **kwargs: Unpack[_LassoSelectToolInit]) -> None: ...

    overlay: PolyAnnotation = ...

class _PolySelectToolInit(_TapInit, _RegionSelectToolInit, total=False):
    overlay: PolyAnnotation

class PolySelectTool(Tap, RegionSelectTool):
    def __init__(self, **kwargs: Unpack[_PolySelectToolInit]) -> None: ...

    overlay: PolyAnnotation = ...

class _CustomJSHoverInit(_ModelInit, total=False):
    args: dict[str, Any]
    code: str

class CustomJSHover(Model):
    def __init__(self, **kwargs: Unpack[_CustomJSHoverInit]) -> None: ...

    args: dict[str, Any] = ...
    code: str = ...

class _HoverToolInit(_InspectToolInit, total=False):
    renderers: Auto | list[DataRenderer]
    callback: Callback | None
    tooltips: None | DOMElement | str | list[tuple[str, str]] | dict[str, str]
    formatters: dict[str, TooltipFieldFormatter | CustomJSHover]
    filters: dict[str, CustomJS | list[CustomJS]]
    sort_by: str | list[str | tuple[str, SortDirection | Literal[1, -1]]] | None
    limit: int | None
    mode: Literal["mouse", "hline", "vline"]
    muted_policy: Literal["show", "ignore"]
    point_policy: Literal["snap_to_data", "follow_mouse", "none"]
    line_policy: Literal["prev", "next", "nearest", "interp", "none"]
    anchor: Anchor
    attachment: TooltipAttachment
    show_arrow: bool

class HoverTool(InspectTool):
    def __init__(self, **kwargs: Unpack[_HoverToolInit]) -> None: ...

    renderers: Auto | list[DataRenderer] = ...
    callback: Callback | None = ...
    tooltips: None | DOMElement | str | list[tuple[str, str]] | dict[str, str] = ...
    formatters: dict[str, TooltipFieldFormatter | CustomJSHover] = ...
    filters: dict[str, CustomJS | list[CustomJS]] = ...
    sort_by: str | list[str | tuple[str, SortDirection | Literal[1, -1]]] | None = ...
    limit: int | None = ...
    mode: Literal["mouse", "hline", "vline"] = ...
    muted_policy: Literal["show", "ignore"] = ...
    point_policy: Literal["snap_to_data", "follow_mouse", "none"] = ...
    line_policy: Literal["prev", "next", "nearest", "interp", "none"] = ...
    anchor: Anchor = ...
    attachment: TooltipAttachment = ...
    show_arrow: bool = ...

class _HelpToolInit(_ActionToolInit, total=False):
    redirect: str

class HelpTool(ActionTool):
    def __init__(self, **kwargs: Unpack[_HelpToolInit]) -> None: ...

    redirect: str = ...

class _ExamineToolInit(_ActionToolInit, total=False):
    ...

class ExamineTool(ActionTool):
    def __init__(self, **kwargs: Unpack[_ExamineToolInit]) -> None: ...

class _FullscreenToolInit(_ActionToolInit, total=False):
    ...

class FullscreenTool(ActionTool):
    def __init__(self, **kwargs: Unpack[_FullscreenToolInit]) -> None: ...

class _UndoToolInit(_PlotActionToolInit, total=False):
    ...

class UndoTool(PlotActionTool):
    def __init__(self, **kwargs: Unpack[_UndoToolInit]) -> None: ...

class _RedoToolInit(_PlotActionToolInit, total=False):
    ...

class RedoTool(PlotActionTool):
    def __init__(self, **kwargs: Unpack[_RedoToolInit]) -> None: ...

class _EditToolInit(_GestureToolInit, total=False):
    default_overrides: dict[str, Any]
    empty_value: bool | int | float | Date | Datetime | Color | str

class EditTool(GestureTool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_EditToolInit]) -> None: ...

    default_overrides: dict[str, Any] = ...
    empty_value: bool | int | float | Date | Datetime | Color | str = ...

class _PolyToolInit(_EditToolInit, total=False):
    vertex_renderer: EditableRenderer[XYGlyph] | None

class PolyTool(EditTool):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_PolyToolInit]) -> None: ...

    @property
    def vertex_renderer(self) -> ColumnarSourceRenderer[XYGlyph] | None: ...

    @vertex_renderer.setter
    def vertex_renderer(self, vertex_renderer: EditableRenderer[XYGlyph] | None) -> None: ...

type _BoxGlyph = LRTBGlyph | Rect | HStrip | VStrip
type _PolyGlyph = MultiLine | Patches

# list[R] accepts prebuilt lists. Keeping R in the second alternative lets
# mypy check mixed list literals against the glyph family without inferring list[object].
type _RendererList[G: Glyph, R] = list[R] | list[EditableRenderer[G] | R]

# Accept the same glyph subclasses on append as on assignment, while keeping
# the full GlyphRenderer API available when reading items.
class _EditRenderers[G: Glyph](list[ColumnarSourceRenderer[G]]):
    def append(self, renderer: EditableRenderer[G], /) -> None: ...

class _BoxEditToolInit[RendererType](_EditToolInit, _DragInit, _TapInit, total=False):
    renderers: _RendererList[_BoxGlyph, RendererType]
    dimensions: Dimensions
    num_objects: int

class BoxEditTool(EditTool, Drag, Tap):
    def __init__[RendererType: EditableRenderer[_BoxGlyph]](self, **kwargs: Unpack[_BoxEditToolInit[RendererType]]) -> None: ...

    @property
    def renderers(self) -> _EditRenderers[_BoxGlyph]: ...

    @renderers.setter
    def renderers[RendererType: EditableRenderer[_BoxGlyph]](self, renderers: _RendererList[_BoxGlyph, RendererType]) -> None: ...

    dimensions: Dimensions = ...
    num_objects: int = ...

class _PointDrawToolInit[RendererType](_EditToolInit, _DragInit, _TapInit, total=False):
    renderers: _RendererList[XYGlyph, RendererType]
    add: bool
    drag: bool
    num_objects: int

class PointDrawTool(EditTool, Drag, Tap):
    def __init__[RendererType: EditableRenderer[XYGlyph]](self, **kwargs: Unpack[_PointDrawToolInit[RendererType]]) -> None: ...

    @property
    def renderers(self) -> _EditRenderers[XYGlyph]: ...

    @renderers.setter
    def renderers[RendererType: EditableRenderer[XYGlyph]](self, renderers: _RendererList[XYGlyph, RendererType]) -> None: ...

    add: bool = ...
    drag: bool = ...
    num_objects: int = ...

class _PolyDrawToolInit[RendererType](_PolyToolInit, _DragInit, _TapInit, total=False):
    renderers: _RendererList[_PolyGlyph, RendererType]
    drag: bool
    num_objects: int

class PolyDrawTool(PolyTool, Drag, Tap):
    def __init__[RendererType: EditableRenderer[_PolyGlyph]](self, **kwargs: Unpack[_PolyDrawToolInit[RendererType]]) -> None: ...

    @property
    def renderers(self) -> _EditRenderers[_PolyGlyph]: ...

    @renderers.setter
    def renderers[RendererType: EditableRenderer[_PolyGlyph]](self, renderers: _RendererList[_PolyGlyph, RendererType]) -> None: ...

    drag: bool = ...
    num_objects: int = ...

class _FreehandDrawToolInit[RendererType](_EditToolInit, _DragInit, _TapInit, total=False):
    renderers: _RendererList[_PolyGlyph, RendererType]
    num_objects: int

class FreehandDrawTool(EditTool, Drag, Tap):
    def __init__[RendererType: EditableRenderer[_PolyGlyph]](self, **kwargs: Unpack[_FreehandDrawToolInit[RendererType]]) -> None: ...

    @property
    def renderers(self) -> _EditRenderers[_PolyGlyph]: ...

    @renderers.setter
    def renderers[RendererType: EditableRenderer[_PolyGlyph]](self, renderers: _RendererList[_PolyGlyph, RendererType]) -> None: ...

    num_objects: int = ...

class _PolyEditToolInit[RendererType](_PolyToolInit, _DragInit, _TapInit, total=False):
    renderers: _RendererList[_PolyGlyph, RendererType]

class PolyEditTool(PolyTool, Drag, Tap):
    def __init__[RendererType: EditableRenderer[_PolyGlyph]](self, **kwargs: Unpack[_PolyEditToolInit[RendererType]]) -> None: ...

    @property
    def renderers(self) -> _EditRenderers[_PolyGlyph]: ...

    @renderers.setter
    def renderers[RendererType: EditableRenderer[_PolyGlyph]](self, renderers: _RendererList[_PolyGlyph, RendererType]) -> None: ...

class _LineEditToolInit[RendererType](_EditToolInit, _DragInit, _TapInit, total=False):
    renderers: _RendererList[Line, RendererType]
    intersection_renderer: EditableRenderer[XYGlyph]
    dimensions: Dimensions

class LineEditTool(EditTool, Drag, Tap):
    def __init__[RendererType: EditableRenderer[Line]](self, **kwargs: Unpack[_LineEditToolInit[RendererType]]) -> None: ...

    @property
    def renderers(self) -> _EditRenderers[Line]: ...

    @renderers.setter
    def renderers[RendererType: EditableRenderer[Line]](self, renderers: _RendererList[Line, RendererType]) -> None: ...

    @property
    def intersection_renderer(self) -> ColumnarSourceRenderer[XYGlyph]: ...

    @intersection_renderer.setter
    def intersection_renderer(self, intersection_renderer: EditableRenderer[XYGlyph]) -> None: ...

    dimensions: Dimensions = ...
