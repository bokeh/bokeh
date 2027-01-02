#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
'''

'''
#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAbstractUsage=false, reportArgumentType=false, reportAttributeAccessIssue=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from collections.abc import Sequence
from dataclasses import dataclass
from difflib import get_close_matches
from enum import Enum, auto
from typing import TYPE_CHECKING, Any, Literal

import numpy as np

from bokeh.core.property.vectorization import Expr, Field, Value

from ...core.enums import Anchor
from ...core.property.auto import Auto
from ...core.property.container import List
from ...core.property.either import Either
from ...core.property.init_only import InitOnly
from ...core.property.instance import Instance, InstanceDefault
from ...core.property.nullable import Nullable
from ...core.property.primitive import Bool
from ...core.property.required import Required
from ...core.property.singletons import _NotGiven
from ...core.validation import error
from ...core.validation.errors import (
    BAD_COLUMN_NAME,
    INDEXEDSUBSET_FILTERS_WITH_CONNECTED,
)
from ..filters import AllIndices
from ..glyph import ConnectedGlyph, Glyph, RThetaGlyph, SupportsPathMarking, XYGlyph
from ..glyphs import (
    AnnularWedge,
    BaseMultiLine,
    Bezier,
    Geometry,
    HBar,
    Line,
    LRTBGlyph,
    Marker,
    MultiScatter,
    PolarMultiLine,
    PolarSector,
    Segment,
    VBar,
    Wedge,
)
from ..graphics import Marking, PathPlacement
from ..sources import (
    MESH_VIRTUAL_FIELDS,
    ColumnDataSource,
    GeometryDataSource,
    IndexedDataSource,
    IndexedSubset,
    MeshDataSource,
    RecordDataSource,
    WebDataSource,
)
from ._glyph_attachment import GlyphAttachment
from .attached_labels import AttachedLabels, RowAttachment
from .axis_label import GlyphAxisLabel
from .renderer import DataRenderer

if TYPE_CHECKING:
    from ...core.enums import AngleReferenceType
    from ...core.has_props import HasProps
    from ..annotations import ArrowHead, ColorBar
    from ..coordinates import PlotMapping

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "GlyphRenderer",
)

_GLYPH_NAMES = ("glyph", "selection_glyph", "nonselection_glyph", "hover_glyph", "muted_glyph")


def _geometry_fields(source: GeometryDataSource) -> list[str]:
    # BokehJS also derives coordinate fields from geometry values.
    return [*source.column_names, "x", "y", "z", "xs", "ys", "zs"]


def _mesh_z_missing(source: MeshDataSource) -> bool:
    vertices, name = source.vertices, source.z_field
    if isinstance(vertices, ColumnDataSource) and not isinstance(vertices, WebDataSource):
        return name not in vertices.data
    if isinstance(vertices, GeometryDataSource):
        return name not in _geometry_fields(vertices)
    if isinstance(vertices, RecordDataSource):
        return not any(name in record for record in vertices.records)
    return False  # The browser may provide the field.


def _validate_glyph_source(renderer: HasProps, value: object) -> bool:
    # Construction and deserialization can supply the source and glyphs in either order.
    if isinstance(value, IndexedDataSource):
        for name in _GLYPH_NAMES:
            if isinstance(glyph := renderer._property_values.get(name), Glyph):
                glyph.check_source(value)
    elif isinstance(value, Glyph) and (source := renderer._property_values.get("data_source")) is not None:
        value.check_source(source)
    return True


class _AtKind(Enum):
    NAMED = auto()
    FRACTION = auto()
    SEQUENCE = auto()
    FIELD = auto()
    OTHER = auto()


@dataclass(frozen=True)
class _AtSpec:
    value: Any
    kind: _AtKind


def _normalize_at(at: Any, operation: str) -> _AtSpec:
    if isinstance(at, Field) or (isinstance(at, dict) and "field" in at):
        return _AtSpec(at, _AtKind.FIELD)
    if isinstance(at, np.ndarray):
        if at.ndim != 1:
            raise ValueError(f"{operation} placement arrays must be one-dimensional")
        return _AtSpec(at.tolist(), _AtKind.SEQUENCE)
    if isinstance(at, str):
        return _AtSpec(at, _AtKind.NAMED)
    if isinstance(at, Sequence) and not isinstance(at, (bytes, bytearray)):
        return _AtSpec(list(at), _AtKind.SEQUENCE)
    if isinstance(at, (int, float)) and not isinstance(at, bool):
        return _AtSpec(at, _AtKind.FRACTION)
    return _AtSpec(at, _AtKind.OTHER)


def _supports_fractional_anchor(glyph: Glyph) -> bool:
    return isinstance(glyph, (SupportsPathMarking, Wedge, AnnularWedge))


#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------


class GlyphRenderer(DataRenderer):
    '''

    '''

    def coordinate_error(self, mapping: PlotMapping) -> str | None:
        if not mapping.is_separable and any(isinstance(attachment, GlyphAxisLabel) for attachment in self.attachments):
            return "GlyphAxisLabel requires Cartesian coordinates"
        for name in _GLYPH_NAMES:
            glyph = getattr(self, name)
            if isinstance(glyph, Glyph) and (problem := glyph.coordinate_error(mapping)) is not None:
                return f"{name}: {problem}"
        return None

    @error(INDEXEDSUBSET_FILTERS_WITH_CONNECTED)
    def _check_indexed_subset_filters_with_connected(self):
        if isinstance(self.glyph, ConnectedGlyph) and not isinstance(self.view.filter, AllIndices):
            return str(self)

    @error(BAD_COLUMN_NAME)
    def _check_bad_column_name(self) -> str | None:
        source = self.data_source
        colnames: list[str] | set[str]

        if isinstance(source, GeometryDataSource):
            # A deferred source can acquire attribute fields with its first records.
            if source.length == 0:
                return None
            colnames = _geometry_fields(source)
        elif isinstance(source, MeshDataSource):
            cells = source.cells
            if isinstance(cells, ColumnDataSource) and not isinstance(cells, WebDataSource):
                if len(cells.data.get(source.connectivity_field, ())) == 0:
                    return None
                colnames = {*cells.column_names, *MESH_VIRTUAL_FIELDS}
            elif isinstance(cells, RecordDataSource) and cells.records:
                colnames = set(MESH_VIRTUAL_FIELDS)
            else:
                return None
        elif isinstance(source, ColumnDataSource) and not isinstance(source, WebDataSource):
            colnames = source.column_names
        else:
            return None

        glyph = self.glyph
        props = glyph.properties_with_values(include_defaults=False)
        specs = glyph.dataspecs().keys()
        # Other glyphs may get their default coordinates from a graph layout.
        if isinstance(glyph, (RThetaGlyph, PolarMultiLine, PolarSector)):
            defaults = glyph._args
        elif isinstance(glyph, MultiScatter):
            defaults = ("xs", "ys")
        elif isinstance(glyph, Marker):
            defaults = ("x", "y")
        else:
            defaults = ()
        if defaults and (
            isinstance(source, GeometryDataSource)
            or (isinstance(source, ColumnDataSource) and any(len(column) > 0 for column in source.data.values()))
        ):
            for name in (specs & defaults) - props.keys():
                props[name] = getattr(glyph, name)

        fields = {spec: prop.field for spec, prop in props.items() if spec in specs and isinstance(prop, Field)}
        if isinstance(source, MeshDataSource):
            # Record keys can vary, but the mesh always reserves its virtual fields.
            if isinstance(source.cells, RecordDataSource):
                fields = {spec: name for spec, name in fields.items() if name in MESH_VIRTUAL_FIELDS}
            if "zs" in fields.values() and _mesh_z_missing(source):
                colnames.remove("zs")

        missing = []
        for spec, field in sorted(fields.items()):
            if field not in colnames:
                if close := get_close_matches(field, colnames, n=1):
                    missing.append(f"{spec}={field!r} [closest match: {close[0]!r}]")
                else:
                    missing.append(f"{spec}={field!r} [no close matches]")

        if missing:
            return f"{', '.join(missing)} {{renderer: {self}}}"
        return None

    attachments = List(Instance(GlyphAttachment), help="""
    Attachment models painted with this renderer. This property stores
    attachments for serialization. Use the feature-specific renderer methods
    to add attachments rather than setting this property directly.
    """)

    data_source = InitOnly(Instance(IndexedDataSource), help="""
    Local data source to use when rendering glyphs on the plot. Set this
    property when constructing the renderer. The source must be compatible
    with the main glyph and any explicit interaction glyphs.
    """).asserts(_validate_glyph_source, "incompatible glyph source")

    view = Instance(IndexedSubset, default=InstanceDefault(IndexedSubset), help="""
    A view into the data source to use when rendering glyphs. A default view
    of the entire data source is created when a view is not passed in during
    initialization.

    .. note::
        Only the default (filterless) IndexedSubset is compatible with glyphs that
        have connected topology, such as Line and Patch. Setting filters on
        views for these glyphs will result in a warning and undefined behavior.
    """)

    glyph = Required(Instance(Glyph), help="""
    The glyph to render, in conjunction with the supplied data source
    and ranges.
    """).asserts(_validate_glyph_source, "incompatible glyph source")

    selection_glyph = Nullable(Either(Auto, Instance(Glyph)), default="auto", help="""
    An optional glyph used for selected points.

    If set to "auto" then the standard glyph will be used for selected
    points.
    """).asserts(_validate_glyph_source, "incompatible glyph source")

    nonselection_glyph = Nullable(Either(Auto, Instance(Glyph)), default="auto", help="""
    An optional glyph used for explicitly non-selected points
    (i.e., non-selected when there are other points that are selected,
    but not when no points at all are selected.)

    If set to "auto" then a glyph with a low alpha value (0.1) will
    be used for non-selected points.
    """).asserts(_validate_glyph_source, "incompatible glyph source")

    hover_glyph = Nullable(Instance(Glyph), help="""
    An optional glyph used for inspected points, e.g., those that are
    being hovered over by a ``HoverTool``.
    """).asserts(_validate_glyph_source, "incompatible glyph source")

    muted_glyph = Nullable(Either(Auto, Instance(Glyph)), default="auto", help="""
    An optional glyph that replaces the primary glyph when ``muted`` is set. If
    set to ``"auto"``, it will create a new glyph based off the primary glyph
    with predefined visual properties.
    """).asserts(_validate_glyph_source, "incompatible glyph source")

    muted = Bool(default=False, help="""
    Defines whether this glyph renderer is muted or not. Muted renderer will use
    the muted glyph instead of the primary glyph for rendering. Usually renderers
    are muted by the user through an UI action, e.g. by clicking a legend item, if
    a legend was configured with ``click_policy = "mute"``.
    """)

    def add_path_marking(self, marking: Marking, *,
            at: Literal["start", "middle", "end"] | float | Sequence[float] | np.ndarray | Field | dict[str, Any],
            inset: Any = _NotGiven, angle: Any = 0, angle_reference: AngleReferenceType = "auto",
            selection_marking: Marking | Literal["auto"] | None = "auto",
            nonselection_marking: Marking | Literal["auto"] | None = "auto",
            hover_marking: Marking | Literal["auto"] | None = "auto",
            muted_marking: Marking | Literal["auto"] | None = "auto") -> PathPlacement:
        """Attach a marking to named or fractional positions along a path.

        Fractions measure screen-space path length and must be between 0 and 1.
        A field supplies a list of fractions per source row. An empty list skips
        that row.

        Only named start and end placements accept an inset, measured in screen
        pixels. In the default orientation those placements also trim the shaft.
        Middle and fractional placements leave the shaft intact.

        State-specific markings require explicitly configured state glyphs.
        """
        at_spec = _normalize_at(at, "path marking")
        if inset is not _NotGiven and not (at_spec.kind == _AtKind.NAMED and at_spec.value in ("start", "end")):
            raise ValueError("inset requires at='start' or at='end'")

        nodes = ("start", "middle", "end")
        positions: Any
        if at_spec.kind == _AtKind.NAMED:
            if at_spec.value not in nodes:
                message = f"unknown path marking placement {at!r}. Use 'start', 'middle', 'end', a fraction, a sequence of fractions, or a field spec."
                if matches := get_close_matches(at_spec.value, nodes, n=1):
                    message += f" Did you mean {matches[0]!r}?"
                raise ValueError(f"{message} Use field({at!r}) to refer to a source column.")
            positions = at_spec.value
        elif at_spec.kind == _AtKind.FIELD:
            if isinstance(at_spec.value, Field) and not isinstance(at_spec.value.field, str):
                raise ValueError("the path marking placement field name must be a string")
            positions = at_spec.value
        elif at_spec.kind == _AtKind.SEQUENCE:
            positions = at_spec.value
        else:
            positions = [at_spec.value]

        path_marking = PathPlacement(marking=marking, positions=positions, inset=0 if inset is _NotGiven else inset,
                                 angle=angle, angle_reference=angle_reference)
        return self._add_path_marking(path_marking, selection_marking=selection_marking,
                                    nonselection_marking=nonselection_marking,
                                    hover_marking=hover_marking, muted_marking=muted_marking)

    def add_arrowheads(self, *, at: Literal["start", "middle", "end"] | float | Sequence[float] | np.ndarray | Field | dict[str, Any] = "end",
            head: ArrowHead | Literal["auto"] = "auto",
            angle: Any = 0, angle_reference: AngleReferenceType = "auto") -> PathPlacement:
        """Add arrowheads using :meth:`add_path_marking`.

        The default placement is ``"end"``. The default ``OpenHead`` inherits
        the shaft's line color, alpha, and width. Pass an arrowhead model to
        customize its size and visuals.
        """
        from ..annotations.arrows import auto_arrowhead

        marking = auto_arrowhead() if head == "auto" else head
        return self.add_path_marking(marking, at=at, angle=angle, angle_reference=angle_reference)

    def add_labels(self, text: Any, **kwargs: Any) -> AttachedLabels:
        """ Attach text from a source column or a literal wrapped in ``value()``.

        Use ``rows`` to limit labels to particular source rows and ``at`` to
        choose a host anchor. Offsets use screen pixels by default and also
        accept data units. See
        :ref:`ug_basic_annotations_attached_options` for the complete options
        table, including normal offsets and path rotation, and
        :ref:`ug_topics_graph_edge_labels` for graph label examples.
        """
        labels = AttachedLabels(text=text, **kwargs)
        self._add_row_attachment("add_labels", labels)
        return labels

    def add_axis_labels(self, *, axis: Any = None, side: Any = None, template: str = "$value",
                        **kwargs: Any) -> GlyphAxisLabel:
        """Project host anchors onto an axis rule or frame edge.

        ``at`` selects an anchor or fractions along a supported path. ``rows``
        selects source rows. The returned model remains editable.
        """
        glyph = self.glyph
        if isinstance(glyph, (RThetaGlyph, PolarMultiLine)):
            raise ValueError("add_axis_labels() requires Cartesian coordinates")
        if isinstance(glyph, Line):
            kwargs.setdefault("at", "end")
        at = kwargs.get("at", "auto")
        at_spec = _normalize_at(at, "axis label")
        if at_spec.kind in (_AtKind.FRACTION, _AtKind.SEQUENCE, _AtKind.FIELD) and not _supports_fractional_anchor(glyph):
            raise ValueError(f"add_axis_labels() does not support at={at!r} for {type(glyph).__name__}.")
        if isinstance(glyph, Line) and at_spec.kind == _AtKind.FIELD:
            raise ValueError("Line axis labels require a fixed path placement, not a source field")
        if "at" in kwargs:
            kwargs["at"] = at_spec.value
        label = GlyphAxisLabel(axis=axis, side=side, template=template, **kwargs)
        if at_spec.kind not in (_AtKind.SEQUENCE, _AtKind.FIELD):
            self._validate_attachment_anchor("add_axis_labels", label.at)
        self.attachments.append(label)
        return label

    def _add_row_attachment(self, operation: str, attachment: RowAttachment) -> None:
        self._validate_attachment_anchor(operation, attachment.at)
        self.attachments.append(attachment)

    def _validate_attachment_anchor(self, operation: str, at: Any) -> None:
        glyph = self.glyph
        glyph_name = type(glyph).__name__
        if not isinstance(glyph, (LRTBGlyph, XYGlyph, RThetaGlyph, BaseMultiLine, Segment, Bezier, Geometry)):
            raise ValueError(f"{operation}() does not support {glyph_name}.")

        allowed: tuple[str, ...] = ("auto", "middle", *Anchor) if isinstance(glyph, LRTBGlyph) else (
            "auto", "middle", "center", "center_center",
        )
        path = _supports_fractional_anchor(glyph)
        if isinstance(glyph, (HBar, VBar)) or path:
            allowed += ("start", "end")

        if isinstance(at, (Field, Expr)):
            if not path:
                raise ValueError(f"{operation}() does not support at={at!r} for {glyph_name}.")
        else:
            at = at.value if isinstance(at, Value) else at
            at_spec = _normalize_at(at, "attachment anchor")
            if not (at_spec.kind == _AtKind.FRACTION and path) and at_spec.value not in allowed:
                raise ValueError(f"{operation}() does not support at={at!r} for {glyph_name}.")

    def _add_path_marking(self, path_marking: PathPlacement, *,
            selection_marking: Marking | Literal["auto"] | None = "auto",
            nonselection_marking: Marking | Literal["auto"] | None = "auto",
            hover_marking: Marking | Literal["auto"] | None = "auto",
            muted_marking: Marking | Literal["auto"] | None = "auto") -> PathPlacement:
        states = [
            (self.selection_glyph, selection_marking),
            (self.nonselection_glyph, nonselection_marking),
            (self.hover_glyph, hover_marking),
            (self.muted_glyph, muted_marking),
        ]
        glyph = self.glyph
        if not isinstance(glyph, SupportsPathMarking):
            raise ValueError(f"add_path_marking() does not support {type(glyph).__name__}.")

        for state_glyph, marking in states:
            if marking is not None and isinstance(state_glyph, Glyph) and not isinstance(state_glyph, SupportsPathMarking):
                raise ValueError(f"add_path_marking() does not support {type(state_glyph).__name__}.")
        glyph.path_markings.append(path_marking)

        for glyph, state_marking in states:
            if not isinstance(glyph, SupportsPathMarking) or state_marking is None:
                continue
            if state_marking == "auto":
                glyph.path_markings.append(path_marking)
            else:
                glyph.path_markings.append(PathPlacement(marking=state_marking,
                    positions=path_marking.positions, inset=path_marking.inset, angle=path_marking.angle,
                    angle_units=path_marking.angle_units, angle_reference=path_marking.angle_reference))

        return path_marking

    def construct_color_bar(self, **kwargs: Any) -> ColorBar:
        ''' Construct and return a new ``ColorBar`` for this ``GlyphRenderer``.

        The function will check for a color mapper on an appropriate property
        of the GlyphRenderer's main glyph, in this order:

        * ``fill_color.transform`` for FillGlyph
        * ``line_color.transform`` for LineGlyph
        * ``text_color.transform`` for TextGlyph
        * ``color_mapper`` for Image

        In general, the function will "do the right thing" based on glyph type.
        If different behavior is needed, ColorBars can be constructed by hand.

        Extra keyword arguments may be passed in to control ``ColorBar``
        properties such as `title`.

        Returns:
            ColorBar

        '''
        from ...core.property.vectorization import Field
        from ..annotations import ColorBar
        from ..glyph import FillGlyph, LineGlyph, TextGlyph
        from ..glyphs import Image, ImageStack
        from ..mappers import ColorMapper

        if isinstance(self.glyph, FillGlyph):
            fill_color = self.glyph.fill_color
            if not (isinstance(fill_color, Field) and isinstance(fill_color.transform, ColorMapper)):
                raise ValueError("expected fill_color to be a field with a ColorMapper transform")
            return ColorBar(color_mapper=fill_color.transform, **kwargs)

        elif isinstance(self.glyph, LineGlyph):
            line_color = self.glyph.line_color
            if not (isinstance(line_color, Field) and isinstance(line_color.transform, ColorMapper)):
                raise ValueError("expected line_color to be a field with a ColorMapper transform")
            return ColorBar(color_mapper=line_color.transform, **kwargs)

        elif isinstance(self.glyph, TextGlyph):
            text_color = self.glyph.text_color
            if not (isinstance(text_color, Field) and isinstance(text_color.transform, ColorMapper)):
                raise ValueError("expected text_color to be a field with a ColorMapper transform")
            return ColorBar(color_mapper=text_color.transform, **kwargs)

        elif isinstance(self.glyph, (Image, ImageStack)):
            return ColorBar(color_mapper=self.glyph.color_mapper, **kwargs)

        else:
            raise ValueError(f"construct_color_bar does not handle glyph type {type(self.glyph).__name__}")

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
