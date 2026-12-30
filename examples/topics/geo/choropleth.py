''' A map of US county unemployment rates in 2009 using polygon features and a color mapper.
Turn on the loupe to inspect small counties while keeping the map in view.

.. bokeh-example-metadata::
    :title: Choropleth
    :keywords: colormap, shapes, vector, polygon
    :apis: bokeh.plotting.figure.geometry, bokeh.transform.linear_cmap, bokeh.palettes.Viridis6, bokeh.models.LoupeTool
    :sampledata: us_counties, us_states, unemployment
    :refs: :ref:`ug_basic_areas_polygons`
'''

from math import nan

from bokeh.models import BoxSelectTool, HoverTool, LassoSelectTool, LoupeTool, TapTool
from bokeh.palettes import Viridis6
from bokeh.plotting import figure, show
from bokeh.sampledata.unemployment import by_fips as unemployment
from bokeh.sampledata.us_counties import records as county_records
from bokeh.sampledata.us_states import records as state_records
from bokeh.transform import linear_cmap

excluded_states = {"AK", "HI", "PR", "GU", "VI", "MP", "AS"}
counties = [
    dict(geometry=county["geometry"], name=county["detailed_name"], rate=unemployment.get(county["fips"], nan))
    for county in county_records() if county["state"] not in excluded_states
]
state_outlines = [state["geometry"] for state in state_records() if state["code"] not in excluded_states]

p = figure(title="US Unemployment 2009",
           x_axis_location=None, y_axis_location=None,
           width=1000, height=600, tools="pan,wheel_zoom,tap,box_select,lasso_select,reset,save")
p.grids.grid_line_color = None

areas = p.geometry(
    counties, fill_color=linear_cmap("rate", Viridis6, low=0, high=36, nan_color="black"),
    fill_alpha=0.7, line_color="white", line_width=0.5,
)
p.geometry(state_outlines, fill_alpha=0.0, line_color="#884444", line_width=2, line_alpha=0.3)
hover = HoverTool(renderers=[areas], tooltips=[("County", "@name"), ("Unemployment", "@rate{0.0}%")])
p.add_tools(hover, LoupeTool(location="bottom_left"))
p.toolbar.active_inspect = hover
for tool in p.select(type=(TapTool, BoxSelectTool, LassoSelectTool)):
    tool.renderers = [areas]

show(p)
