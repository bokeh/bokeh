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

import numpy as np

from ..core.property.vectorization import field, value
from ..models.annotations import Legend, LegendItem
from ..models.sources import ColumnDataSource, GeometryDataSource

if TYPE_CHECKING:
    from ..core.property.vectorization import Field, Value
    from ..models.glyph import Glyph
    from ..models.plots import Plot
    from ..models.renderers import GlyphRenderer

    type LegendLabel = Field | Value[str | None]

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'pop_legend_kwarg',
    'update_legend',
)

LEGEND_ARGS = ['legend', 'legend_label', 'legend_field', 'legend_group']

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

def pop_legend_kwarg(kwargs: dict[str, Any]) -> tuple[dict[str, Any], str | None]:
    result = {attr: kwargs.pop(attr) for attr in LEGEND_ARGS if attr in kwargs}
    if len(result) > 1:
        from ..util.strings import nice_join

        raise ValueError(f"Only one of {nice_join(LEGEND_ARGS)} may be provided, got: {nice_join(result.keys())}")
    legend_name = kwargs.pop("legend_name", None)
    return result, legend_name

def update_legend(plot: Plot, legend_kwarg: dict[str, Any], legend_name: str | None, glyph_renderer: GlyphRenderer[Glyph]) -> None:
    legend = _get_or_create_legend(plot, legend_name)
    kwarg, value = next(iter(legend_kwarg.items()))

    _LEGEND_KWARG_HANDLERS[kwarg](value, legend, glyph_renderer)

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def _find_legend_item(label: LegendLabel, legend: Legend) -> LegendItem | None:
    for item in legend.items:
        if item.label == label:
            return item
    return None

def _get_or_create_legend(plot: Plot, legend_name: str | None) -> Legend:
    # Using the simpler plot.select(type=Legend) to find the existing legend
    # here is very inefficient on already populated plots, therefore we do it
    # like this. TODO: This will need to be reworked when introducing nested
    # layouts!
    panels = plot.above + plot.below + plot.left + plot.right + plot.center
    legends = [obj for obj in panels if isinstance(obj, Legend)]

    if legend_name is not None:
        legends = [legend for legend in legends if legend.name == legend_name]
        if len(legends) == 1:
            return legends[0]
        elif not legends:
            raise RuntimeError(f"can't find Legend instance with '{legend_name}' name")
        else:
            raise RuntimeError(f"found multiple Legend instances with '{legend_name}' name")
    else:
        legends = [legend for legend in legends if legend.name is None]
        if not legends:
            legend = Legend()
            plot.add_layout(legend)
            return legend
        if len(legends) == 1:
            return legends[0]
        raise RuntimeError(
            f"Plot {plot} configured with more than one legend renderer, cannot use legend_* convenience arguments."
            "Make legends unique by applying a name and assign renderers with 'legend_name' argument to a legend.",
        )

def _handle_legend_field(label: str, legend: Legend, glyph_renderer: GlyphRenderer[Glyph]) -> None:
    if not isinstance(label, str):
        raise ValueError("legend_field value must be a string")
    spec: LegendLabel = field(label)
    item = _find_legend_item(spec, legend)
    if item:
        item.renderers.append(glyph_renderer)
    else:
        new_item = LegendItem(label=spec, renderers=[glyph_renderer])
        legend.items.append(new_item)

_MISSING = object()  # unique sentinel for the missing category

def _is_missing_category(val: Any) -> bool:
    # ``None``, NaN-like floats and masked values are all treated as a single
    # missing legend category.
    if val is None or val is np.ma.masked:
        return True
    try:
        return bool(val != val)
    except Exception:
        return False

def _group_unorderable(column: Any) -> tuple[np.ndarray, np.ndarray]:
    """Group a column whose values ``np.unique`` cannot order.

    Returns one representative value per distinct category, in order of first
    appearance, together with the index of that first occurrence. Values are
    compared by equality rather than by a type-qualified key, so equal Python
    and NumPy scalars (e.g. ``np.str_("a")`` and ``"a"``) share a category.
    ``None``, NaN and masked entries collapse into a single missing category,
    and masked data is never exposed as a legend label.
    """
    if np.ma.isMaskedArray(column):
        data = np.ma.getdata(np.ma.asarray(column, dtype=object))
        mask = np.ma.getmaskarray(column)
        arr = np.array([None if masked else val for val, masked in zip(data, mask)], dtype=object)
    else:
        arr = np.asarray(column, dtype=object)

    reps: list[Any] = []
    inds: list[int] = []
    seen: dict[Any, int] = {}

    for i, val in enumerate(arr):
        if _is_missing_category(val):
            key: Any = _MISSING
        else:
            key = val
        if key in seen:
            continue
        seen[key] = len(reps)
        reps.append(val)
        inds.append(i)

    return np.asarray(reps, dtype=object), np.asarray(inds, dtype=np.intp)

def _handle_legend_group(label: str, legend: Legend, glyph_renderer: GlyphRenderer[Glyph]) -> None:
    if not isinstance(label, str):
        raise ValueError("legend_group value must be a string")

    source = glyph_renderer.data_source
    if source is None:
        raise ValueError("Cannot use 'legend_group' on a glyph without a data source already configured")
    if not isinstance(source, (ColumnDataSource, GeometryDataSource)):
        raise ValueError("legend_group requires a ColumnDataSource or GeometryDataSource. Use legend_field for other indexed sources")
    if label not in source.data:
        raise ValueError("Column to be grouped does not exist in glyph data source")

    column = source.data[label]
    try:
        vals, inds = np.unique(np.asanyarray(column), return_index=True)
    except TypeError:
        # ``np.unique`` sorts the values, which fails when a column mixes
        # values that cannot be ordered against each other, e.g. strings and
        # None. Group by order of first appearance instead (#15475).
        vals, inds = _group_unorderable(column)
    for val, ind in zip(vals, inds):
        new_item = LegendItem(label=value(str(val)), renderers=[glyph_renderer], index=int(ind))
        legend.items.append(new_item)

def _handle_legend_label(label: str, legend: Legend, glyph_renderer: GlyphRenderer[Glyph]) -> None:
    if not isinstance(label, str):
        raise ValueError("legend_label value must be a string")
    spec: LegendLabel = value(label)
    item = _find_legend_item(spec, legend)
    if item:
        item.renderers.append(glyph_renderer)
    else:
        new_item = LegendItem(label=spec, renderers=[glyph_renderer])
        legend.items.append(new_item)

_LEGEND_KWARG_HANDLERS = {
    'legend_label' : _handle_legend_label,
    'legend_field' : _handle_legend_field,
    'legend_group' : _handle_legend_group,
}

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
