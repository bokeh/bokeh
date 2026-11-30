''' A map plot using `Google search interest data` to follow the path of an
eclipse across the United States. This example demonstrates using a
``LinearColorMapper`` and a color bar.

.. bokeh-example-metadata::
    :title: Solar eclipse path
    :keywords: colorbar, label, map, geometry
    :apis: bokeh.plotting.figure.geometry, bokeh.models.GeometryDataSource, bokeh.models.mappers.LinearColorMapper, bokeh.models.ColorBar
    :sampledata: us_states
    :refs: :ref:`ug_basic_annotations_color_bars`
    :gallery: A plot of US states overlaid with a trajectory marking the path of the August 2017 solar eclipse.

.. _Google search interest data: https://www.reddit.com/r/dataisbeautiful/comments/6qnkg0/google_search_interest_follows_the_path_of_the/

'''
from os.path import dirname, join, realpath

import pandas as pd
import shapefile as shp

from bokeh.models import (
    BoxSelectTool,
    GeometryDataSource,
    HoverTool,
    Label,
    LassoSelectTool,
    TapTool,
)
from bokeh.plotting import figure, show
from bokeh.sampledata.us_states import records
from bokeh.transform import linear_cmap

ROOT = dirname(realpath(__file__))

states = pd.DataFrame(records()).set_index("code")
states.drop(["AK", "HI"], inplace=True)

trends = pd.read_csv(join(ROOT, "eclipse_data/trends.csv"))

df = states.merge(trends, left_on="name", right_on="Region")

totality_path = shp.Reader(join(ROOT, "eclipse_data/upath17")).shapes()[0]

p = figure(
    width=1000, height=600, background_fill_color="#333344",
    tools="pan,wheel_zoom,tap,box_select,lasso_select,reset", x_axis_location=None, y_axis_location=None,
)

p.grids.grid_line_color = None

p.title.text = "Google Search Trends and the Path of Solar Eclipse, 21 August 2017"
p.title.align = "center"
p.title.text_font_size = "21px"
p.title.text_color = "#333344"

source = GeometryDataSource(geometries=df["geometry"], data=dict(
    name=df["name"],
    trend=df["solar eclipse"],
))

us = p.geometry(
    source=source,
    fill_color=linear_cmap("trend", palette="TolYlOrBr5", low=0, high=100),
    line_color="#333344", line_width=1,
)

p.x_range.renderers = p.y_range.renderers = [us]

p.geometry(
    [totality_path.__geo_interface__],
    fill_color="black", fill_alpha=0.7, line_color=None,
)

p.add_tools(HoverTool(renderers=[us], tooltips=[("State", "@name"), ("Search interest", "@trend")]))
for tool in p.select(type=(TapTool, BoxSelectTool, LassoSelectTool)):
    tool.renderers = [us]

p.add_layout(Label(
    text="Solar eclipse path of totality",
    x=-76.3, y=31.4, angle=-36.5, angle_units="deg",
    text_baseline="middle", text_font_size="11px", text_color="silver",
))

p.add_layout(us.construct_color_bar(
    title='Popularity of "solar eclipse" search term',
    location="bottom_left", orientation="horizontal",
    title_text_font_size="16px", title_text_font_style="bold",
    title_text_color="lightgrey", major_label_text_color="lightgrey",
    background_fill_alpha=0.0,
))

p.add_layout(Label(
    text="Source: Google Trends, NASA Scientific Visualization Studio",
    x=0, y=0, x_units="screen", y_units="screen", x_offset=40, y_offset=20,
    text_font_size="11px", text_color="gray", level="overlay",
))

show(p)
