''' Build delivery service areas with Shapely buffers and exclusion zones.

A river corridor splits the western service area into disconnected parts.
Protected sites leave interior holes. Hover for the usable area, or tap either
western part to select the whole feature. Coordinates are illustrative local
kilometers, not geographic longitude and latitude.

.. bokeh-example-metadata::
    :title: Shapely service areas
    :keywords: shapely, buffer, difference, polygons, holes, multipart, hover, selection
    :apis: bokeh.models.GeometryDataSource, bokeh.plotting.figure.geometry, bokeh.models.HoverTool
    :gallery: Three depot service areas with a hatched river corridor and protected-site holes.
'''

from shapely.geometry import LineString, Point
from shapely.ops import unary_union

from bokeh.models import (
    BoxSelectTool,
    GeometryDataSource,
    HoverTool,
    LassoSelectTool,
    TapTool,
)
from bokeh.plotting import figure, show

names = ["West depot", "North depot", "East depot"]
x = [3.0, 7.5, 11.0]
y = [4.0, 7.0, 3.8]
colors = ["#0072B2", "#009E73", "#D55E00"]
depots = [Point(px, py) for px, py in zip(x, y)]

river = LineString([(3.4, 0), (3.7, 4), (5.0, 7), (5.3, 10)]).buffer(0.22)
protected_sites = [Point(2.3, 4.8).buffer(0.55), Point(11.6, 4.6).buffer(0.65)]
exclusions = unary_union([river, *protected_sites])
service_areas = [depot.buffer(2.4).difference(exclusions) for depot in depots]

# Shapely objects are ingested directly through their __geo_interface__.
source = GeometryDataSource(geometries=service_areas, data=dict(
    depot=names,
    color=colors,
    area=[geometry.area for geometry in service_areas],
    parts=[len(geometry.geoms) if geometry.geom_type == "MultiPolygon" else 1 for geometry in service_areas],
))

selection_tools = [BoxSelectTool(), LassoSelectTool(), TapTool()]
p = figure(width=760, height=620, match_aspect=True,
           title="Delivery service areas · Shapely buffers minus exclusions",
           tools=["pan", "wheel_zoom", *selection_tools, "reset"], active_drag=selection_tools[0])

p.geometry([exclusions], fill_color="#dfe5e8", line_color="#8797a1", fill_alpha=0.8,
           hatch_pattern="/", hatch_color="#8797a1", hatch_alpha=0.4,
           legend_label="Excluded corridor and protected sites")

areas = p.geometry(source=source, fill_color="color", line_color="color", line_width=2,
                   fill_alpha=0.55, nonselection_fill_alpha=0.12, nonselection_line_alpha=0.25)

p.scatter(x, y, size=14, marker="star", fill_color="white", line_color=colors, line_width=2,
          legend_label="Depots")
p.text(x, [2.2, 8.7, 2.0], text=names, text_align="center", text_color=colors,
       text_font_size="11px", text_font_style="bold")

# Context layers show exclusions and depots. Only service areas are selectable.
for tool in selection_tools:
    tool.renderers = [areas]

p.add_tools(HoverTool(renderers=[areas], tooltips=[
    ("Service area", "@depot"), ("Usable area", "@area{0.00} km²"), ("Parts", "@parts"),
]))

p.xaxis.axis_label = "East (km)"
p.yaxis.axis_label = "North (km)"
p.grids.grid_line_color = "#eeeeee"
p.legend.location = "top_left"
p.legend.label_text_font_size = "10px"

show(p)
