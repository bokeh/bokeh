''' Plot GeoJSON points over a bundled Natural Earth basemap and inspect their properties on hover.

.. bokeh-example-metadata::
    :title: Geojson source
    :keywords: geojson, geometry, color, map
    :apis: bokeh.models.GeometryDataSource, bokeh.plotting.figure.geometry, bokeh.plotting.show
    :sampledata: sample_geojson
    :refs:  :ref:`ug_topics_geo`
'''

from pathlib import Path

from bokeh.models import (
    BoxSelectTool,
    GeometryDataSource,
    HoverTool,
    LassoSelectTool,
    TapTool,
)
from bokeh.plotting import figure, show
from bokeh.sampledata.sample_geojson import geojson

source = GeometryDataSource(geojson)
land_path = Path(__file__).with_name("geojson_data") / "northwestern_europe_land.geojson"
land = GeometryDataSource(land_path.read_text(encoding="utf-8"))

p = figure(
    title="NHS area team locations", x_axis_label="Longitude", y_axis_label="Latitude",
    width=640, height=540, x_range=(-8.6, 2.8), y_range=(49.2, 56.4),
    background_fill_color="#e3eff5",
    tools="pan,wheel_zoom,tap,box_select,lasso_select,reset,save",
)
p.grid.visible = False

p.geometry(source=land, level="underlay", fill_color="#f5f2e8", line_color="#98acb7")
points = p.geometry(source=source, size=12, fill_color="#245995", line_color="white")
p.add_tools(HoverTool(renderers=[points], tooltips=[("Organisation", "@OrganisationName")]))
for tool in p.select(type=(TapTool, BoxSelectTool, LassoSelectTool)):
    tool.renderers = [points]

show(p)
