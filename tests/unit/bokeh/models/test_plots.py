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

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------
from unittest import mock
from unittest.mock import MagicMock, patch

import pytest
import xyzservices.providers as xyz

from bokeh.core.collections import Many
from bokeh.core.validation import check_integrity, process_validation_issues
from bokeh.core.validation.check import ValidationIssue, ValidationIssues
from bokeh.models import (
    CartesianMapping,
    CategoricalScale,
    CoordinateMapping,
    CustomJS,
    DataRange1d,
    FactorRange,
    GlyphRenderer,
    Grid,
    HoverTool,
    Label,
    Legend,
    LinearAxis,
    LinearScale,
    LogScale,
    PanTool,
    PolarMapping,
    PolarPlot,
    Range1d,
    ResetTool,
    Title,
    WMTSTileSource,
    XYPlot,
    ZoomInTool,
    ZoomOutTool,
)
from bokeh.models.dom import HTML
from bokeh.plotting import figure

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------


class TestPlotLegendProperty:
    def test_basic(self) -> None:
        plot = figure(tools='')
        with pytest.raises(LookupError, match=r"Use plot\.legends"):
            plot.legend
        assert plot.legends == []
        plot.scatter([1,2], [3,4], legend_label="foo")
        assert plot.legend is plot.legends[0]
        assert len(plot.legends) == 1

    def test_warning(self) -> None:
        plot = figure(tools='')
        with pytest.warns(UserWarning, match=r"Setting 'location' on an empty Many collection has no effect") as warns:
            plot.legends.location = "above"
        assert len(warns) == 1


class TestPlotSelect:
    def setup_method(self):
        self._plot = figure(tools='pan')
        self._plot.scatter([1,2,3], [3,2,1], name='foo')

    @patch('bokeh.models.plots.find')
    def test_string_arg(self, mock_find: MagicMock) -> None:
        self._plot.select('foo')
        assert mock_find.called
        assert mock_find.call_args[0][1] == dict(name='foo')

    @patch('bokeh.models.plots.find')
    def test_type_arg(self, mock_find: MagicMock) -> None:
        self._plot.select(PanTool)
        assert mock_find.called
        assert mock_find.call_args[0][1] == dict(type=PanTool)

    @patch('bokeh.models.plots.find')
    def test_kwargs(self, mock_find: MagicMock) -> None:
        kw = dict(name='foo', type=GlyphRenderer)
        self._plot.select(**kw)
        assert mock_find.called
        assert mock_find.call_args[0][1] == kw

    @patch('bokeh.models.plots.find')
    def test_single_selector_kwarg(self, mock_find: MagicMock) -> None:
        kw = dict(name='foo', type=GlyphRenderer)
        self._plot.select(selector=kw)
        assert mock_find.called
        assert mock_find.call_args[0][1] == kw

    def test_selector_kwarg_and_extra_kwargs(self) -> None:
        with pytest.raises(TypeError) as exc:
            self._plot.select(selector=dict(foo='foo'), bar='bar')
        assert "when passing 'selector' keyword arg, not other keyword args may be present" == str(exc.value)

    def test_bad_arg_type(self) -> None:
        with pytest.raises(TypeError) as exc:
            self._plot.select(10)
        assert "selector must be a dictionary, string or plot object." == str(exc.value)

    def test_too_many_args(self) -> None:
        with pytest.raises(TypeError) as exc:
            self._plot.select('foo', 'bar')
        assert 'select accepts at most ONE positional argument.' == str(exc.value)

    def test_no_input(self) -> None:
        with pytest.raises(TypeError) as exc:
            self._plot.select()
        assert 'select requires EITHER a positional argument, OR keyword arguments.' == str(exc.value)

    def test_arg_and_kwarg(self) -> None:
        with pytest.raises(TypeError) as exc:
            self._plot.select('foo', type=PanTool)
        assert 'select accepts EITHER a positional argument, OR keyword arguments (not both).' == str(exc.value)


class TestPlotValidation:
    def test_missing_renderers(self) -> None:
        p = figure()
        p.renderers = []
        with mock.patch('bokeh.core.validation.check.log') as mock_logger:
            issues = check_integrity([p])
            process_validation_issues(issues)
        assert mock_logger.warning.call_count == 1
        assert mock_logger.warning.call_args[0][0].startswith("W-1000 (MISSING_RENDERERS): Plot has no renderers")

    def test_missing_scale(self) -> None:
        p = figure()

        with pytest.raises(ValueError):
            p.x_scale = None

        with pytest.raises(ValueError):
            p.y_scale = None

    def test_missing_range(self) -> None:
        p = figure()

        with pytest.raises(ValueError):
            p.x_range = None

        with pytest.raises(ValueError):
            p.y_range = None

    def test_bad_extra_range_name(self) -> None:
        p = figure()
        p.xaxis.x_range_name="junk"
        with mock.patch('bokeh.core.validation.check.log') as mock_logger:
            issues = check_integrity([p])
            process_validation_issues(issues)
        assert mock_logger.error.call_count == 1
        assert mock_logger.error.call_args[0][0].startswith(
            "E-1020 (BAD_EXTRA_RANGE_NAME): An extra range name is configured with a name that does not correspond to any range: x_range_name='junk' [LinearAxis",
        )

        p = figure()
        p.extra_x_ranges['foo'] = Range1d()
        p.grids.x_range_name="junk"
        with mock.patch('bokeh.core.validation.check.log') as mock_logger:
            issues = check_integrity([p])
            process_validation_issues(issues)
        assert mock_logger.error.call_count == 1
        assert mock_logger.error.call_args[0][0].startswith(
            "E-1020 (BAD_EXTRA_RANGE_NAME): An extra range name is configured with a name that does not correspond to any range: x_range_name='junk' [Grid",
        )
        assert mock_logger.error.call_args[0][0].count("Grid") == 2

    def test_bad_extra_range_only_immediate_refs(self) -> None:
        # test whether adding a figure (*and* it's extra ranges)
        # to another's references doesn't create a false positive
        p, dep = figure(), figure()
        dep.extra_x_ranges['foo'] = Range1d()
        dep.grids.x_range_name="foo"
        p.grids[0].js_on_change("dimension", CustomJS(code = "", args = {"toto": dep.grids[0]}))
        with mock.patch('bokeh.core.validation.check.log') as mock_logger:
            issues = check_integrity([p])
            process_validation_issues(issues)
        assert mock_logger.error.call_count == 0

    def test_min_preferred_max_width__issue13716(self):
        p = figure(min_width=100, width=200, max_width=300)
        p.circle([1, 2, 3], [1, 2, 3])
        issues = check_integrity([p])
        assert issues == ValidationIssues()

        p = figure(min_width=100, max_width=300)
        p.circle([1, 2, 3], [1, 2, 3])
        issues = check_integrity([p])
        assert issues == ValidationIssues()

        p = figure(min_width=100, max_width=300, sizing_mode="stretch_width")
        p.circle([1, 2, 3], [1, 2, 3])
        issues = check_integrity([p])
        assert issues == ValidationIssues()

        p = figure(min_width=100, max_width=300, sizing_mode="fixed")
        p.circle([1, 2, 3], [1, 2, 3])
        issues = check_integrity([p])
        assert issues == ValidationIssues(error=[
            ValidationIssue(code=1022, name="MIN_PREFERRED_MAX_WIDTH", text="Expected min_width <= width <= max_width"),
        ])

    def test_min_preferred_max_height__issue13716(self):
        p = figure(min_height=100, height=200, max_height=300)
        p.circle([1, 2, 3], [1, 2, 3])
        issues = check_integrity([p])
        assert issues == ValidationIssues()

        p = figure(min_height=100, max_height=300)
        p.circle([1, 2, 3], [1, 2, 3])
        issues = check_integrity([p])
        assert issues == ValidationIssues()

        p = figure(min_height=100, max_height=300, sizing_mode="stretch_height")
        p.circle([1, 2, 3], [1, 2, 3])
        issues = check_integrity([p])
        assert issues == ValidationIssues()

        p = figure(min_height=100, max_height=300, sizing_mode="fixed")
        p.circle([1, 2, 3], [1, 2, 3])
        issues = check_integrity([p])
        assert issues == ValidationIssues(error=[
            ValidationIssue(code=1023, name="MIN_PREFERRED_MAX_HEIGHT", text="Expected min_height <= height <= max_height"),
        ])


def test_plot_add_layout_raises_error_if_not_render() -> None:
    plot = figure()
    with pytest.raises(ValueError):
        plot.add_layout(Range1d())


def test_plot_add_layout_adds_label_to_plot_renderers() -> None:
    plot = figure()
    label = Label()
    plot.add_layout(label)
    assert label in plot.center


def test_plot_add_layout_adds_axis_to_renderers_and_side_renderers() -> None:
    plot = figure()
    axis = LinearAxis()
    plot.add_layout(axis, 'left')
    assert axis in plot.left


def test_plot_add_layout_moves_an_existing_renderer() -> None:
    plot = figure()
    axis = LinearAxis()

    plot.add_layout(axis, 'left')
    assert axis in plot.left
    assert axis not in plot.right
    assert axis not in plot.above
    assert axis not in plot.below
    assert axis not in plot.center

    plot.add_layout(axis, 'above')
    assert axis not in plot.left
    assert axis not in plot.right
    assert axis in plot.above
    assert axis not in plot.below
    assert axis not in plot.center

def test_plot_add_layout_moves_an_existing_renderer_added_manually() -> None:
    plot = figure()
    axis = LinearAxis()
    grid = Grid()

    plot.left = [axis, grid, axis]
    assert grid in plot.left
    assert axis in plot.left
    assert axis not in plot.right
    assert axis not in plot.above
    assert axis not in plot.below
    assert axis not in plot.center

    plot.add_layout(axis, 'above')
    assert grid in plot.left
    assert axis not in plot.left
    assert axis not in plot.right
    assert axis in plot.above
    assert axis not in plot.below
    assert axis not in plot.center

def test_sizing_mode_property_is_fixed_by_default() -> None:
    plot = figure()
    assert plot.sizing_mode is None


class BaseTwinAxis:
    """Base class for testing extra ranges"""

    def verify_axis(self, axis_name):
        plot = XYPlot()
        range_obj = getattr(plot, f"extra_{axis_name}_ranges")
        range_obj["foo_range"] = self.get_range_instance()
        assert range_obj["foo_range"]

    def test_x_range(self) -> None:
        self.verify_axis('x')

    def test_y_range(self) -> None:
        self.verify_axis('y')

    @staticmethod
    def get_range_instance():
        raise NotImplementedError


class TestCategoricalTwinAxis(BaseTwinAxis):
    """Test whether extra x and y ranges can be categorical"""

    @staticmethod
    def get_range_instance():
        return FactorRange('foo', 'bar')


class TestLinearTwinAxis(BaseTwinAxis):
    """Test whether extra x and y ranges can be Range1d"""

    @staticmethod
    def get_range_instance():
        return Range1d(0, 42)


def test_plot_with_no_title_specified_creates_an_empty_title() -> None:
    plot = XYPlot()
    assert plot.title.text == ""


def test_plot_if_title_is_converted_from_string_to_Title() -> None:
    plot = XYPlot()
    plot.title = "A title"
    plot.title.text_color = "olive"
    assert isinstance(plot.title, Title)
    assert plot.title.text == "A title"
    assert plot.title.text_color == "olive"


def test__check_required_scale_has_scales() -> None:
    plot = XYPlot()
    check = plot._check_required_scale()
    assert check == []


def test__check_required_scale_missing_scales() -> None:
    with pytest.raises(ValueError):
        XYPlot(x_scale=None, y_scale=None)


def test__check_compatible_scale_and_ranges_compat_numeric() -> None:
    plot = XYPlot(x_scale=LinearScale(), x_range=Range1d())
    check = plot._check_compatible_scale_and_ranges()
    assert check == []

    plot = XYPlot(y_scale=LogScale(), y_range=DataRange1d())
    check = plot._check_compatible_scale_and_ranges()
    assert check == []


def test__check_compatible_scale_and_ranges_compat_factor() -> None:
    plot = XYPlot(x_scale=CategoricalScale(), x_range=FactorRange())
    check = plot._check_compatible_scale_and_ranges()
    assert check == []


def test__check_compatible_scale_and_ranges_incompat_numeric_scale_and_factor_range() -> None:
    plot = XYPlot(x_scale=LinearScale(), x_range=FactorRange())
    check = plot._check_compatible_scale_and_ranges()
    assert check != []


def test__check_compatible_scale_and_ranges_incompat_factor_scale_and_numeric_range() -> None:
    plot = XYPlot(x_scale=CategoricalScale(), x_range=DataRange1d())
    check = plot._check_compatible_scale_and_ranges()
    assert check != []


@pytest.mark.parametrize("test_input, provider", [
    ("OpenStreetMap Mapnik", xyz.OpenStreetMap.Mapnik),
    ("OSM", xyz.OpenStreetMap.Mapnik),
    ("CARTODBPOSITRON", xyz.CartoDB.Positron),
    ("CARTODBPOSITRON_RETINA", xyz.CartoDB.Positron),
    ("STAMEN_TERRAIN", xyz.Stadia.StamenTerrain),
    ("STAMEN_TERRAIN_RETINA", xyz.Stadia.StamenTerrain),
    ("STAMEN_TONER", xyz.Stadia.StamenToner),
    ("STAMEN_TONER_BACKGROUND", xyz.Stadia.StamenTonerBackground),
    ("STAMEN_TONER_LABELS", xyz.Stadia.StamenTonerLabels),
    ("ESRI_IMAGERY", xyz.Esri.WorldImagery),
    (xyz.Stadia.StamenTerrain, xyz.Stadia.StamenTerrain),
    ])
@pytest.mark.filterwarnings("ignore:CartoDB tiles now require an API key:UserWarning")
def test_add_tile(test_input, provider):
    plot = figure(x_range=(-2000000, 6000000), y_range=(-1000000, 7000000),
            x_axis_type="mercator", y_axis_type="mercator")
    plot.add_tile(test_input)
    tile_source = plot.renderers[0].tile_source
    sf = "@2x" if "RETINA" in test_input else None
    assert tile_source.url == provider.build_url(scale_factor=sf)
    assert tile_source.attribution == provider.html_attribution
    assert tile_source.pixel_ratio == (2 if sf and "{r}" in provider.url else 1)
    if hasattr(provider, "max_zoom"):
        assert tile_source.max_zoom == provider.max_zoom

    # test retina keyword
    if "RETINA" not in test_input and "{r}" in provider.url:
        plot2 = figure(x_range=(-2000000, 6000000), y_range=(-1000000, 7000000),
            x_axis_type="mercator", y_axis_type="mercator")
        plot2.add_tile(test_input, retina=True)
        tile_source2 = plot2.renderers[0].tile_source
        assert tile_source2.url == provider.build_url(scale_factor="@2x")
        assert tile_source2.pixel_ratio == 2

def test_add_tile_tilesource():
    mapnik = xyz.OpenStreetMap.Mapnik
    tilesource = WMTSTileSource(
        url=mapnik.build_url(),
        attribution=mapnik.html_attribution,
        min_zoom=mapnik.get("min_zoom", 0),
        max_zoom=mapnik.get("max_zoom", 30),
    )
    plot = figure(x_range=(-2000000, 6000000), y_range=(-1000000, 7000000),
            x_axis_type="mercator", y_axis_type="mercator")
    plot.add_tile(tilesource)
    tile_source = plot.renderers[0].tile_source

    assert tile_source.url == mapnik.build_url()
    assert tile_source.attribution == mapnik.html_attribution

def test_Plot_add_tools() -> None:
    plot = XYPlot()
    assert len(plot.tools) == 0

    pan = PanTool()
    plot.add_tools(pan)
    assert plot.tools == [pan]

    zoom_in = ZoomInTool()
    zoom_out = ZoomOutTool()

    plot.add_tools("reset", zoom_in, zoom_out)
    assert plot.tools[0] == pan
    assert isinstance(plot.tools[1], ResetTool)
    assert plot.tools[2:] == [zoom_in, zoom_out]

    with pytest.raises(ValueError):
        plot.add_tools("foobar")

    with pytest.raises(ValueError):
        plot.add_tools(0)

def test_Plot_hold_restores_after_exception() -> None:
    plot = XYPlot()

    with pytest.raises(RuntimeError):  # noqa: PT012  (the raise is the point: it proves the context manager unwinds)
        with plot.hold(render=True):
            assert plot.hold_render is True
            raise RuntimeError("boom")

    assert plot.hold_render is False

def test_Plot_no_data_message_is_None_by_default() -> None:
    # issue #9473: the message is opt-in, so existing plots don't change
    assert XYPlot().no_data_message is None
    assert figure().no_data_message is None

@pytest.mark.parametrize("message", ["No data", HTML(html="<b>No</b> data")])
def test_Plot_no_data_message_accepts_text_and_HTML(message: str | HTML) -> None:
    # issue #9473
    plot = figure(no_data_message=message)
    assert plot.no_data_message is message

def test_Plot_no_data_message_rejects_other_values() -> None:
    # issue #9473
    with pytest.raises(ValueError):
        XYPlot(no_data_message=10)

def test_remove_tools_single():
    pan = PanTool()
    reset = ResetTool()
    plot = XYPlot(tools=[pan, reset])

    plot.remove_tools(pan)
    assert len(plot.tools) == 1
    assert plot.tools[0] == reset

def test_remove_tools_multiple():
    pan = PanTool()
    reset = ResetTool()
    plot = XYPlot(tools=[pan, reset])

    plot.remove_tools(pan, reset)
    assert len(plot.tools) == 0

def test_remove_tools_invalid():
    pan = PanTool()
    reset = ResetTool()
    plot = XYPlot(tools=[pan, reset])
    zoom_in = ZoomInTool()

    with pytest.raises(ValueError) as e:
        plot.remove_tools(zoom_in)
    assert str(e.value).startswith("Invalid tool ZoomInTool")

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------


class TestPlotManyIntegration:
    def test_get_set_single(self) -> None:
        p = figure()
        assert len(p.xaxes) == 1
        assert p.xaxis is p.xaxes[0]

        # check both singular and plural access
        assert p.xaxis.formatter.power_limit_low != 100
        assert p.xaxes[0].formatter.power_limit_low != 100

        p.axes.formatter.power_limit_low = 100

        assert p.xaxis.formatter.power_limit_low == 100
        assert p.xaxes[0].formatter.power_limit_low == 100

    def test_get_set_multi(self) -> None:
        p = figure()
        assert len(p.axes) == 2
        assert p.axis is p.axes[0]

        # check both ways to access
        assert p.axes[0].formatter.power_limit_low != 100
        assert p.axes[1].formatter.power_limit_low != 100
        assert p.axes.formatter[0].power_limit_low != 100
        assert p.axes.formatter[1].power_limit_low != 100

        p.axes.formatter.power_limit_low = 100

        assert p.axes[0].formatter.power_limit_low == 100
        assert p.axes[1].formatter.power_limit_low == 100
        assert p.axes.formatter[0].power_limit_low == 100
        assert p.axes.formatter[1].power_limit_low == 100

class TestPlotPluralAccessors:
    def test_accessors(self) -> None:
        hover = HoverTool()
        plot = figure(tools=[hover])
        plot.scatter([1, 2], [3, 4], legend_label="foo")

        assert isinstance(plot.axes, Many)
        assert isinstance(plot.xaxes, Many)
        assert isinstance(plot.yaxes, Many)
        assert plot.axis is plot.axes[0]
        assert plot.xaxis is plot.xaxes[0]
        assert plot.yaxis is plot.yaxes[0]
        assert list(plot.xaxes) == plot.xaxes

        assert isinstance(plot.grids, Many)
        assert isinstance(plot.xgrids, Many)
        assert isinstance(plot.ygrids, Many)
        assert plot.grid is plot.grids[0]
        assert plot.xgrid is plot.xgrids[0]
        assert plot.ygrid is plot.ygrids[0]

        assert isinstance(plot.legends, Many)
        assert plot.legend is plot.legends[0]
        assert all(isinstance(legend, Legend) for legend in plot.legends)
        assert isinstance(plot.hovers, Many)
        assert plot.hover is hover
        assert plot.hovers == [hover]

    @pytest.mark.parametrize(("singular", "plural"), [
        ("axis", "axes"),
        ("xaxis", "xaxes"),
        ("yaxis", "yaxes"),
        ("grid", "grids"),
        ("xgrid", "xgrids"),
        ("ygrid", "ygrids"),
        ("legend", "legends"),
        ("hover", "hovers"),
    ])
    def test_empty_singular_accessors(self, singular: str, plural: str) -> None:
        plot = figure(x_axis_type=None, y_axis_type=None, tools="")

        with pytest.raises(LookupError, match=rf"Use plot\.{plural}"):
            getattr(plot, singular)
        assert getattr(plot, plural).first is None

    def test_accessors_are_snapshots(self) -> None:
        plot = figure()
        axes = plot.axes
        grids = plot.grids

        axes.clear()
        grids.clear()

        assert len(plot.axes) == 2
        assert len(plot.grids) == 2

    def test_axes_and_grids_only_include_owned_guides(self) -> None:
        plot = figure()
        foreign = figure()
        plot.js_on_change("title", CustomJS(args=dict(foreign=foreign), code=""))

        assert list(plot.axes) == [plot.xaxis, plot.yaxis]
        assert list(plot.grids) == [plot.xgrid, plot.ygrid]
        assert foreign.xaxis not in plot.axes
        assert foreign.xgrid not in plot.grids

    def test_select_returns_many(self) -> None:
        plot = figure()

        result = plot.select(LinearAxis)

        assert isinstance(result, Many)
        assert set(result) == set(plot.axes)

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------


def test_xy_plot_hierarchy_and_mapping() -> None:
    from bokeh.models import CartesianMapping, Plot

    with pytest.raises(TypeError, match="Plot is abstract"):
        Plot()
    assert "x_range" not in Plot.properties()
    assert "x_range" in XYPlot.properties()
    for name in ("axis", "axes", "grid", "grids"):
        assert name not in Plot.__dict__
        assert name in XYPlot.__dict__
        assert name in PolarPlot.__dict__
    for name in ("xaxis", "xaxes", "yaxis", "yaxes", "xgrid", "xgrids", "ygrid", "ygrids"):
        assert not hasattr(Plot, name)
        assert not hasattr(PolarPlot, name)
        assert hasattr(XYPlot, name)
    assert "add_tile" not in Plot.__dict__
    assert hasattr(XYPlot, "add_tile")
    p = figure()
    q = XYPlot()
    assert isinstance(p, XYPlot)
    assert isinstance(p, Plot)
    assert isinstance(p.coordinate_system, CartesianMapping)
    assert p.coordinate_system is not q.coordinate_system
    assert not {"x_range", "y_range", "x_scale", "y_scale", "plot"} & set(p.coordinate_system.properties())


@pytest.mark.parametrize("factory, mapping_type", [
    (XYPlot, CartesianMapping), (figure, CartesianMapping),
    (PolarPlot, PolarMapping),
])
def test_coordinate_mapping_is_required_fresh_and_fixed(factory, mapping_type) -> None:
    first = factory()
    second = factory()
    assert isinstance(first.coordinate_system, mapping_type)
    assert first.coordinate_system is not second.coordinate_system
    mapping = mapping_type()
    plot = factory(coordinate_system=mapping)
    assert plot.coordinate_system is mapping
    with pytest.raises(RuntimeError, match="readonly"):
        plot.coordinate_system = mapping_type()
    with pytest.raises(RuntimeError, match="readonly"):
        plot.update(coordinate_system=mapping)
    assert plot.coordinate_system is mapping
    with pytest.raises(ValueError):
        factory(coordinate_system=None)
    with pytest.raises(ValueError):
        factory(coordinate_system=CoordinateMapping())


@pytest.mark.parametrize("factory, name", [(figure, "x_range"), (PolarPlot, "radial_range")])
def test_coordinate_properties_preserve_callbacks(factory, name) -> None:
    from bokeh.core.property.instance import Instance

    plot = factory()
    old = getattr(plot, name)
    changes = []
    plot.on_change(name, lambda attr, old, new: changes.append((attr, old, new)))
    callback = CustomJS(code="console.log(cb_obj)")
    plot.js_on_change(name, callback)
    mapping = plot.coordinate_system
    replacement = Range1d()
    setattr(plot, name, replacement)
    assert changes == [(name, old, replacement)]
    assert callback in plot._js_property_callbacks[f"change:{name}"]
    assert plot.coordinate_system is mapping
    assert getattr(plot, name) is replacement
    assert isinstance(plot.lookup(name).property, Instance)
    assert not check_integrity(plot.references()).error


def test_cartesian_roundtrip_and_range_patch() -> None:
    from bokeh.document import Document
    from bokeh.models import CartesianMapping

    shared = Range1d(start=0, end=10)
    p = XYPlot(x_range=shared)
    q = figure(x_range=shared)
    doc = Document()
    doc.add_root(p)
    doc.add_root(q)
    clone = Document.from_json(doc.to_json())
    cp, cq = clone.roots
    assert type(cp) is XYPlot
    assert type(cq) is type(q)
    assert cp.x_range is cq.x_range
    assert isinstance(cp.coordinate_system, CartesianMapping)
    assert cp.coordinate_system is not cq.coordinate_system
    assert cp.coordinate_system.references() == {cp.coordinate_system}
    mapping = cp.coordinate_system
    from bokeh.document.events import ModelChangedEvent
    from bokeh.protocol import patch_doc

    event = ModelChangedEvent(clone, cp, "x_range", Range1d(start=2, end=6))
    clone.apply_json_patch(patch_doc([event]).content)
    assert cp.x_range is not cq.x_range
    assert cp.x_range.start == 2
    assert cp.coordinate_system is mapping


@pytest.mark.parametrize("explicit", [False, True])
def test_cartesian_mapping_cannot_be_replaced_by_patch(explicit: bool) -> None:
    from bokeh.document import Document
    from bokeh.document.events import ModelChangedEvent
    from bokeh.models import CartesianMapping
    from bokeh.protocol import patch_doc

    p = XYPlot(**({"coordinate_system": CartesianMapping()} if explicit else {}))
    doc = Document()
    doc.add_root(p)
    clone = Document.from_json(doc.to_json())
    target = clone.roots[0]
    mapping = target.coordinate_system
    event = ModelChangedEvent(clone, target, "coordinate_system", CartesianMapping())
    with pytest.raises(RuntimeError, match="readonly"):
        clone.apply_json_patch(patch_doc([event]).content)
    assert target.coordinate_system is mapping


@pytest.mark.parametrize("explicit", [False, True])
def test_cartesian_mapping_cannot_be_replaced_by_theme(explicit: bool) -> None:
    from bokeh.models import CartesianMapping

    p = XYPlot(**({"coordinate_system": CartesianMapping()} if explicit else {}))
    mapping = p.coordinate_system
    with pytest.raises(RuntimeError, match="readonly"):
        p.apply_theme({"coordinate_system": CartesianMapping()})
    assert p.coordinate_system is mapping
    p.apply_theme({"background_fill_color": "red"})
    assert p.background_fill_color == "red"
    p.unapply_theme()
    assert p.coordinate_system is mapping


@pytest.mark.parametrize("attributes", [{}, {"x_range": {"$type": "Range1d", "$id": "legacy-range"}}])
def test_legacy_plot_deserialization_reports_migration(attributes: dict[str, object]) -> None:
    from bokeh.core.serialization import DeserializationError, Deserializer

    with pytest.raises(DeserializationError, match="Regenerate serialized plots as XYPlot"):
        Deserializer().decode({"$type": "Plot", "$id": "legacy-plot", **attributes})


def test_xy_plot_deserialization_allows_implicit_default_mapper() -> None:
    from bokeh.document import Document
    from bokeh.models import CartesianMapping

    doc = Document()
    doc.add_root(XYPlot())
    encoded = doc.to_json(deferred=False)
    encoded["roots"][0].pop("coordinate_system")
    clone = Document.from_json(encoded)
    p = clone.roots[0]
    assert isinstance(p, XYPlot)
    assert isinstance(p.coordinate_system, CartesianMapping)
    with pytest.raises(RuntimeError, match="readonly"):
        p.set_from_json("coordinate_system", CartesianMapping())
