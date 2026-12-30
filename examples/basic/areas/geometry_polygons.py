''' Explore holes and disconnected parts of two illustrative habitat areas.

Hover to see each area's attributes. Tap either part of the wetland to select
both parts as one feature, or use box and lasso selection. Interior holes remain
unfilled and do not respond to hover or tap.

.. bokeh-example-metadata::
    :title: Polygon parts and holes
    :keywords: polygons, multipolygon, holes, geometry, attributes, hover, selection
    :apis: bokeh.geometry, bokeh.plotting.figure.geometry, bokeh.models.GeometryDataSource, bokeh.models.HoverTool
    :gallery: The blue wetland and its disconnected part selected, with the orange woodland dimmed.
'''

from bokeh.geometry import multi_polygon, polygon
from bokeh.models import GeometryDataSource, HoverTool
from bokeh.plotting import figure, show

p = figure(width=540, height=540, match_aspect=True,
           title="Habitat areas · hover or select a feature",
           tools="pan,wheel_zoom,box_select,lasso_select,tap,reset", active_drag="box_select")
geometry = [
    multi_polygon([
        [
            [(1, 4), (1, 3), (2, 3), (2, 4)],
            [(1.2, 3.2), (1.6, 3.2), (1.6, 3.6)],
            [(1.8, 3.4), (1.8, 3.8), (1.6, 3.8)],
        ],
        [
            [(3, 1), (3, 3), (4, 1)],
        ],
    ]),
    polygon([
        [(1, 1), (2, 1), (2, 2), (1, 2)],
        [(1.3, 1.3), (1.3, 1.7), (1.7, 1.7), (1.7, 1.3)],
    ]),
]
source = GeometryDataSource(geometries=geometry, data=dict(
    habitat=["Wetland", "Woodland"],
    parts=[2, 1],
    color=["#0072B2", "#D55E00"],
))
renderer = p.geometry(source=source, fill_color="color", fill_alpha=0.65,
                      line_color="color", line_width=2,
                      nonselection_fill_alpha=0.15, nonselection_line_alpha=0.3)
p.add_tools(HoverTool(renderers=[renderer], tooltips=[("Habitat", "@habitat"), ("Parts", "@parts")]))
p.axes.axis_label = "Illustrative local coordinates"
p.grids.grid_line_color = "#eeeeee"

show(p)
