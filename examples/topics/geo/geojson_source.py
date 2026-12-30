''' Plot GeoJSON points over a tile basemap and inspect their properties on hover.

Set ``CARTO_API_KEY`` to display the label-free basemap.

.. bokeh-example-metadata::
    :title: Geojson source
    :keywords: geojson, geometry, color, map
    :apis: bokeh.models.GeometryDataSource, bokeh.plotting.figure.geometry, bokeh.models.XYPlot.add_tile
    :sampledata: sample_geojson
    :refs:  :ref:`ug_topics_geo`
'''

from os import getenv

import xyzservices.providers as xyz
from pyproj import Transformer

from bokeh.geometry import point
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

# Tile coordinates are Web Mercator meters, while GeoJSON points are longitude/latitude.
project = Transformer.from_crs("EPSG:4326", "EPSG:3857", always_xy=True).transform
source.geometries = [point(project(*geometry["coordinates"])) for geometry in source.geometries]

p = figure(
    title="NHS area team locations", x_axis_label="Longitude", y_axis_label="Latitude",
    width=640, height=540, x_axis_type="mercator", y_axis_type="mercator", match_aspect=True,
    tools="pan,wheel_zoom,tap,box_select,lasso_select,reset,save",
)
p.grid.visible = False

tile_provider = xyz.CartoDB.PositronNoLabels(
    url=xyz.CartoDB.PositronNoLabels.url + "?key=" + getenv("CARTO_API_KEY", "CARTO_API_KEY"),
)
p.add_tile(tile_provider, retina=True)
points = p.geometry(source=source, size=12, fill_color="#245995", line_color="white")
p.add_tools(HoverTool(renderers=[points], tooltips=[("Organisation", "@OrganisationName")]))
for tool in p.select(type=(TapTool, BoxSelectTool, LassoSelectTool)):
    tool.renderers = [points]

show(p)
