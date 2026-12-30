''' Explore a field survey containing points, routes, habitat areas and collections.

One row describes one feature, including every member of a multipart geometry.
Hover for feature attributes. Tap either sensor in the northern group, either
island, or any member of the survey station to select that entire feature.

.. bokeh-example-metadata::
    :title: Mixed geometry field survey
    :keywords: geometry, point, multipoint, linestring, polygon, collection, hover, selection
    :apis: bokeh.geometry, bokeh.models.GeometryDataSource, bokeh.plotting.figure.geometry, bokeh.models.HoverTool
    :gallery: A field survey with sensor groups, trails, habitat holes and a mixed survey station.
'''

from bokeh.geometry import (
    geometry_collection,
    line_string,
    multi_line_string,
    multi_point,
    multi_polygon,
    point,
    polygon,
)
from bokeh.models import GeometryDataSource, HoverTool
from bokeh.plotting import figure, show

geometries = [
    point([1.5, 5.5]),
    multi_point([[3.5, 6], [4.5, 6.5], [5.5, 6]]),
    line_string([[1, 1], [2, 2], [2.5, 3.5], [1.5, 4.8]]),
    multi_line_string([[[3, 1], [4, 2], [4.8, 3]], [[5.2, 3.4], [6, 4.5], [6.5, 5.5]]]),
    polygon([
        [[7, 4], [10, 4], [10, 7], [7, 7]],
        [[8, 5], [9, 5], [9, 6], [8, 6]],  # Interior ring excludes a protected pond.
    ]),
    multi_polygon([
        [[[7, 1], [8, 1], [8.5, 2.5], [7.5, 3]]],
        [[[9, 1.5], [10, 1], [10.5, 2.5], [9.5, 3]]],
    ]),
    geometry_collection([
        polygon([[[11.5, 3.5], [13, 3.5], [13, 5], [11.5, 5]]]),
        line_string([[12.2, 5], [12.2, 6.5]]),
        point([12.2, 6.5]),
    ]),
]

source = GeometryDataSource(geometries=geometries, data=dict(
    name=["Lookout", "Northern sensors", "Ridge trail", "Creek crossings", "Habitat reserve", "Island habitat", "Survey station"],
    kind=[geometry["type"] for geometry in geometries],
    color=["#0072B2", "#009E73", "#D55E00", "#CC79A7", "#009E73", "#E69F00", "#0072B2"],
    marker=["star", "circle", "circle", "circle", "circle", "circle", "diamond"],
))

p = figure(width=900, height=570, x_range=(0, 14), y_range=(0, 8), match_aspect=True,
           title="One survey · seven geometry types · one renderer",
           tools="pan,wheel_zoom,tap,box_select,lasso_select,reset", active_drag="box_select")
features = p.geometry(source=source, fill_color="color", line_color="color", marker="marker",
                      size=20, line_width=3, fill_alpha=0.45,
                      nonselection_fill_alpha=0.08, nonselection_line_alpha=0.2)

p.add_tools(HoverTool(renderers=[features], tooltips=[("Feature", "@name"), ("Geometry", "@kind")]))
p.text([1.5, 4.5, 1.5, 4.8, 8.5, 8.7, 12.2], [7.1, 7.1, 0.5, 0.5, 7.3, 0.5, 7.3],
       text=source.data["name"], text_align="center", text_font_size="11px", text_color="#36454f")
p.xaxis.axis_label = "East (km)"
p.yaxis.axis_label = "North (km)"
p.grids.grid_line_color = "#eeeeee"

show(p)
