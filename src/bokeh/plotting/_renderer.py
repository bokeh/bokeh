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

import sys
from collections.abc import Iterable, Sequence
from typing import TYPE_CHECKING, Any, cast

import numpy as np

from ..core.property.dataspec import ColorSpec, DashPatternSpec
from ..core.property.visual import DashPattern
from ..models.renderers import GlyphRenderer
from ..models.sources import (
    ColumnDataSource,
    GeometryDataSource,
    IndexedDataSource,
)
from ._legends import pop_legend_kwarg, update_legend

if TYPE_CHECKING:
    from ..models.glyph import Glyph
    from ..models.plots import Plot

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'create_renderer',
    'make_glyph',
    'pop_visuals',
)

RENDERER_ARGS = ['name', 'coordinates', 'x_range_name', 'y_range_name',
                 'level', 'view', 'visible', 'muted', 'theme_role']

type Attrs = dict[str, Any]

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def get_default_color(plot: Plot | None = None) -> str:
    colors = [
        "#1f77b4",
        "#ff7f0e", "#ffbb78",
        "#2ca02c", "#98df8a",
        "#d62728", "#ff9896",
        "#9467bd", "#c5b0d5",
        "#8c564b", "#c49c94",
        "#e377c2", "#f7b6d2",
        "#7f7f7f",
        "#bcbd22", "#dbdb8d",
        "#17becf", "#9edae5",
    ]
    if plot:
        renderers = plot.renderers
        glyph_renderers = [r for r in renderers if isinstance(r, GlyphRenderer)]
        num_renderers = len(glyph_renderers)
        return colors[num_renderers]
    else:
        return colors[0]

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

def create_renderer(glyphclass: type[Glyph], plot: Plot, *, implicit_source: IndexedDataSource | None = None,
                    **kwargs: Any) -> GlyphRenderer[Glyph]:
    if (problem := plot._coordinates_error(kwargs.get("coordinates"))) is not None:
        raise ValueError(problem)

    # convert data source, if necessary
    is_user_source = _convert_data_source(kwargs)

    # save off legend kwargs before we get going
    legend_kwarg, legend_name = pop_legend_kwarg(kwargs)

    renderer_kws = _pop_renderer_args(kwargs, implicit_source=implicit_source)
    source = renderer_kws['data_source']
    glyphclass.check_source(source)

    # handle the main glyph, need to process literals
    generated: dict[str, str] = {}
    glyph_visuals = pop_visuals(glyphclass, kwargs, generated_colors=generated)
    incompatible_literal_spec_values: list[str] = []
    incompatible_literal_spec_values += _process_sequence_literals(glyphclass, kwargs, source, is_user_source)
    incompatible_literal_spec_values += _process_sequence_literals(glyphclass, glyph_visuals, source, is_user_source)
    if is_user_source and incompatible_literal_spec_values:
        from ..util.strings import nice_join
        raise RuntimeError(_GLYPH_SOURCE_MSG % nice_join(list(dict.fromkeys(incompatible_literal_spec_values)), conjunction="and"))

    def variant_visuals(prefix: str, *, alpha: float | None = None) -> tuple[Attrs, dict[str, str]]:
        colors: dict[str, str] = {}
        values = pop_visuals(glyphclass, kwargs, prefix=prefix, defaults=glyph_visuals,
                             override_defaults={} if alpha is None else {'alpha': alpha}, generated_colors=colors)
        return values, colors

    nonselection = variant_visuals('nonselection_', alpha=0.1)
    selection = variant_visuals('selection_') if any(key.startswith('selection_') for key in kwargs) else None
    hover = variant_visuals('hover_') if any(key.startswith('hover_') for key in kwargs) else None
    muted = variant_visuals('muted_', alpha=0.2)

    series_index = sum(isinstance(renderer, GlyphRenderer) for renderer in plot.renderers)

    def create_glyph(visuals: tuple[Attrs, dict[str, str]] | None) -> Glyph | None:
        if visuals is None:
            return None
        values, colors = visuals
        result = make_glyph(glyphclass, kwargs, values)
        assert result is not None
        if colors:
            result.generated_colors = dict(sorted(colors.items()))
            if "line_color" in colors or "fill_color" in colors:
                result.series_index = series_index
        if (role := renderer_kws.get('theme_role')) is not None:
            result.theme_role = role
        return result

    for prefix, variant in (("nonselection_", nonselection), ("selection_", selection), ("hover_", hover), ("muted_", muted)):
        if variant is not None:
            values, _ = variant
            incompatible_literal_spec_values += _process_sequence_literals(glyphclass, values, source, is_user_source,
                                                                            name_prefix=prefix)
    if incompatible_literal_spec_values:
        from ..util.strings import nice_join
        raise RuntimeError(_GLYPH_SOURCE_MSG % nice_join(list(dict.fromkeys(incompatible_literal_spec_values)), conjunction="and"))

    glyph = create_glyph((glyph_visuals, generated))
    nonselection_glyph = create_glyph(nonselection)
    selection_glyph = create_glyph(selection)
    hover_glyph = create_glyph(hover)
    muted_glyph = create_glyph(muted)
    assert glyph is not None

    glyph_renderer = GlyphRenderer(
        glyph=glyph,
        nonselection_glyph=nonselection_glyph or "auto",
        selection_glyph=selection_glyph or "auto",
        hover_glyph=hover_glyph,
        muted_glyph=muted_glyph or "auto",
        **renderer_kws)

    plot.renderers.append(glyph_renderer)

    if legend_kwarg:
        # It must be after the renderer is added because if it creates a new `LegendItem`,
        # the referenced renderer must already be present.
        update_legend(plot, legend_kwarg, legend_name, glyph_renderer)

    return glyph_renderer

def make_glyph(glyphclass: type[Glyph], kws: Attrs, extra: Attrs | None) -> Glyph | None:
    if extra is None:
        return None
    kws = kws.copy()
    kws.update(extra)
    return glyphclass(**kws)

def pop_visuals(glyphclass: type[Glyph], props: Attrs, *, prefix: str = "", defaults: Attrs = {},
        override_defaults: Attrs = {}, generated_colors: dict[str, str] | None = None) -> Attrs:
    """
    Applies basic cascading logic to deduce properties for a glyph.

    Args:
        glyphclass :
            the type of glyph being handled

        props (dict) :
            Maps properties and prefixed properties to their values.
            Keys in `props` matching `glyphclass` visual properties (those of
            'line_', 'fill_', 'hatch_' or 'text_', possibly included with a
            prefix, e.g. 'background_fill_') with added `prefix` will get
            popped, other keys will be ignored.
            Keys take the form '[{prefix}][{feature}_]{trait}'.
            Keys of the form '{prefix}{trait}' work as lower precedence aliases
              for {trait} for all {features}, as long as the glyph has no
              property called {trait}. I.e. this won't apply to "width" in a
              `rect` glyph. The 'color' alias only applies to features that
              aren't included with a prefix, e.g. not to 'background_fill'.
            Ex: {'fill_color': 'blue', 'selection_line_width': 0.5}

        prefix (str) :
            Prefix used when accessing `props`. Ex: 'selection_'

        defaults (dict) :
            Property fallback, in case prefixed property not in `props` or
            `override_defaults`.
            Ex. 'line_width' here may be used for 'selection_line_width'.

        override_defaults (dict) :
            Explicitly provided fallback based on '{trait}', in case property
            not set in `props`.
            Ex. 'width' here may be used for 'selection_line_width'.

    Returns:
        result (dict) :
            Resulting properties for the instance (no prefixes).

    Notes:
        Feature trait 'text_color', as well as traits 'color' and 'alpha', have
        ultimate defaults in case those can't be deduced.
    """
    defaults = defaults.copy()
    override_defaults = override_defaults.copy()
    special_colors = {'text_color': 'black', 'hatch_color': 'black'}

    trait_defaults: Attrs = {}
    trait_defaults.setdefault('color', get_default_color())
    trait_defaults.setdefault('alpha', 1.0)

    result: Attrs = {}
    traits: set[str] = set()
    prop_names = set(glyphclass.properties())
    visual_props = filter(_is_visual, prop_names)
    for name in visual_props:
        feature, trait = _split_feature_trait(name)
        assert trait is not None # guaranteed by _is_visual()

        # A secondary visual, e.g. "background_fill_color" of the text's bounding
        # box, shouldn't take the color of the primary visual or the default color.
        is_secondary = feature not in _VISUAL_FEATURES
        allows_alias = not (is_secondary and trait == "color")

        # e.g. "line_color", "selection_fill_alpha", "hover_background_fill_color"
        if prefix+name in props:
            result[name] = props.pop(prefix+name)

        # e.g. "nonselection_alpha"
        elif allows_alias and trait not in prop_names and prefix+trait in props:
            result[name] = props[prefix+trait]

        # e.g. an alpha to use for non-selection if none is provided
        elif trait in override_defaults:
            result[name] = override_defaults[trait]

        # e.g. use values off the main glyph
        elif name in defaults:
            result[name] = defaults[name]

        elif name in special_colors:
            if generated_colors is not None:
                generated_colors[name] = special_colors[name]
            else:
                result[name] = special_colors[name]

        # e.g. not specified anywhere else
        elif allows_alias and trait in trait_defaults:
            if trait == "color" and generated_colors is not None:
                generated_colors[name] = trait_defaults[trait]
            else:
                result[name] = trait_defaults[trait]

        if trait not in prop_names:
            traits.add(trait)

    for trait in traits:
        props.pop(prefix+trait, None)

    return result

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def _convert_data_source(kwargs: Attrs) -> bool:
    is_user_source = kwargs.get('source', None) is not None
    if is_user_source:
        source = kwargs['source']
        if not isinstance(source, IndexedDataSource):
            try:
                # try converting the source to ColumnDataSource
                source = ColumnDataSource(source)
            except ValueError as err:
                msg = f"Failed to auto-convert {type(source)} to ColumnDataSource.\n Original error: {err}"
                raise ValueError(msg).with_traceback(sys.exc_info()[2])

            # update kwargs so that others can use the new source
            kwargs['source'] = source

    return is_user_source

def _pop_renderer_args(kwargs: Attrs, *, implicit_source: IndexedDataSource | None = None) -> Attrs:
    result = {attr: kwargs.pop(attr) for attr in RENDERER_ARGS if attr in kwargs}
    source = kwargs.pop('source', None)
    result['data_source'] = (source if source is not None else
                             implicit_source if implicit_source is not None else ColumnDataSource())
    return result

def _is_scalar_dash_pattern(val: Any) -> bool:
    """Check if value should be treated as a scalar dash pattern (not per-glyph data)."""
    if isinstance(val, np.ndarray):
        return val.ndim == 1 and val.dtype.kind in ('i', 'u')
    elif isinstance(val, (list, tuple)):
        return len(val) > 0 and all(isinstance(v, int) for v in val)
    return False

def _validate_color_array(val: np.ndarray, var: str) -> None:
    """Validate numpy array for ColorSpec properties."""
    valid_formats = [
        val.dtype == "uint32" and val.ndim == 1,   # 0xRRGGBBAA
        val.dtype == "uint8" and val.ndim == 1,    # greys
        val.dtype.kind == "U" and val.ndim == 1,   # CSS strings
        (val.dtype == "uint8" or val.dtype.kind == "f") and val.ndim == 2 and val.shape[1] in (3, 4),  # RGB/RGBA
    ]
    if not any(valid_formats):
        raise RuntimeError(
            f"Color columns need to be of type uint32[N], uint8[N] or uint8/float[N, {{3, 4}}] "
            f"({var} is {val.dtype}[{', '.join(map(str, val.shape))}])",
        )

def _process_sequence_literals(glyphclass: type[Glyph], kwargs: Attrs, source: IndexedDataSource,
                               is_user_source: bool, *, name_prefix: str = "") -> list[str]:
    incompatible_literal_spec_values: list[str] = []
    dataspecs = glyphclass.dataspecs()
    all_properties = glyphclass.properties()

    for var, val in kwargs.items():
        # Skip non-iterables and dicts
        if not isinstance(val, Iterable) or isinstance(val, dict):
            continue

        # Handle dash patterns specially to avoid list ambiguity
        # DashPattern/DashPatternSpec should treat integer sequences like [6, 3] as scalar patterns
        if var in all_properties and isinstance(all_properties[var], (DashPatternSpec, DashPattern)):
            if _is_scalar_dash_pattern(val):
                # Convert numpy arrays to lists for serialization
                if isinstance(val, np.ndarray):
                    kwargs[var] = val.tolist()
                continue

        # Let non-dataspecs handle their own validation
        if var not in dataspecs:
            continue

        # Strings and color tuples are handled by dataspecs as-is
        if isinstance(val, str):
            continue
        dataspec = dataspecs[var]
        if isinstance(dataspec, ColorSpec) and dataspec.is_color_tuple_shape(val):
            continue

        # Validate numpy arrays
        if isinstance(val, np.ndarray):
            if isinstance(dataspec, ColorSpec):
                _validate_color_array(val, var)
            elif val.ndim != 1:
                raise RuntimeError(f"Columns need to be 1D ({var} is not)")

        # Add sequence to data source or mark as incompatible
        if is_user_source:
            incompatible_literal_spec_values.append(name_prefix + var)
        else:
            assert isinstance(source, (ColumnDataSource, GeometryDataSource))
            name = name_prefix + var
            if name in source.data and source.data[name] is not val:
                i = 1
                while f"{name}__{i}" in source.data:
                    i += 1
                name = f"{name}__{i}"
            if name not in source.data:
                source.add(cast(Sequence[Any], val), name=name)
            kwargs[var] = name

    return incompatible_literal_spec_values

_VISUAL_FEATURES = ("line", "fill", "hatch", "text", "global")

def _split_feature_trait(ft: str) -> tuple[str, str | None]:
    """Split a property name at its visual feature.

    The feature may be included with a prefix, so it ends at the first visual
    feature name. Ex. 'line_color' => ['line', 'color'], 'background_fill_color'
    => ['background_fill', 'color'], 'text_line_height' => ['text', 'line_height'].
    Names without a visual feature are split at the first '_'.
    """
    parts = ft.split("_")
    for i, part in enumerate(parts[:-1]):
        if part in _VISUAL_FEATURES:
            return "_".join(parts[:i+1]), "_".join(parts[i+1:])
    match ft.split("_", 1):
        case [feature, trait]:
            return feature, trait
        case _:
            return ft, None

def _is_visual(ft: str) -> bool:
    """Whether a feature trait name is visual"""
    feature, trait = _split_feature_trait(ft)
    return feature.split("_")[-1] in _VISUAL_FEATURES and trait is not None

_GLYPH_SOURCE_MSG = """

Expected %s to reference fields in the supplied data source.

When a 'source' argument is passed to a glyph method, values that are sequences
(like lists or arrays) must come from references to data columns in the source.

For instance, as an example:

    source = ColumnDataSource(data=dict(x=a_list, y=an_array))

    p.scatter(x='x', y='y', source=source, ...) # pass column names and a source

Alternatively, *all* data sequences may be provided as literals as long as a
source is *not* provided:

    p.scatter(x=a_list, y=an_array, ...)  # pass actual sequences and no source

"""

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
