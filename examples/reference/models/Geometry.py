''' Draw all seven geometry types with one low-level Geometry glyph.

Each source row is one feature. A multipart geometry or collection occupies
one row with all its members. Hover to inspect the geometry type, or tap any
part to select its feature. The polygon's interior ring remains unfilled.

.. bokeh-example-metadata::
    :title: Geometry glyph
    :keywords: geometry, point, multipoint, linestring, multilinestring, polygon, multipolygon, collection, holes, selection
    :apis: bokeh.geometry, bokeh.models.Geometry, bokeh.models.GeometryDataSource
    :example-ref: bokeh.models.glyphs.geometry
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
from bokeh.models import Geometry, GeometryDataSource, HoverTool, TapTool
from bokeh.plotting import figure, show

geometries = [
    point([1.6, 5.6]),
    multi_point([[4.5, 5.3], [5.5, 6.3], [6.5, 5.3]]),
    line_string([[8.2, 5.2], [9, 6.6], [9.8, 5.7], [10.7, 6.3]]),
    multi_line_string([[[12.3, 5.2], [12.9, 6.5], [13.5, 6.1]], [[14, 5.3], [14.8, 6.5]]]),
    polygon([
        [[0.3, 1], [3.1, 1], [3.1, 3.8], [0.3, 3.8]],  # Exterior ring.
        [[1.1, 1.8], [2.3, 1.8], [2.3, 3], [1.1, 3]],  # Interior ring (hole).
    ]),
    multi_polygon([
        [[[4.2, 1], [5.2, 1], [4.2, 3.8]]],
        [[[5.7, 1], [7, 1], [7, 3.8]]],
    ]),
    geometry_collection([
        point([8.6, 3.3]),
        line_string([[8.6, 3.3], [10.4, 3.3], [10.4, 2.4]]),
        polygon([[[8.6, 1], [10.4, 1], [10.4, 2.4], [8.6, 2.4]]]),
    ]),
]

source = GeometryDataSource(geometries=geometries, data=dict(
    kind=[geometry["type"] for geometry in geometries],
    color=["#0072B2", "#0072B2", "#D55E00", "#D55E00", "#009E73", "#009E73", "#AA4499"],
    label_x=[1.6, 5.5, 9.5, 13.5, 1.7, 5.6, 9.5],
    label_y=[7.2, 7.2, 7.2, 7.2, 0.5, 0.5, 0.5],
))

p = figure(frame_width=672, frame_height=336, x_range=(-0.5, 15.5), y_range=(0, 8),
           tools=["pan", "wheel_zoom", "reset"])
renderer = p.add_glyph(source, Geometry(geometry="geometry", fill_color="color", line_color="color",
                                      size=16, line_width=3, fill_alpha=0.55))
p.text(source=source, x="label_x", y="label_y", text="kind",
       text_align="center", text_font_size="10px", text_color="#444444", nonselection_text_alpha=1)
p.add_tools(
    TapTool(mode="replace", renderers=[renderer]),
    HoverTool(renderers=[renderer], tooltips=[("Geometry", "@kind"), ("Feature", "$index")]),
)
p.axes.visible = False
p.grids.visible = False

show(p)
