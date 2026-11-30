''' This example shows an unemployment map by county of the United States of America in 2009.
It demonstrates drawing shapes using polygonal data, as well as using color scales to indicate different integer ranges

.. bokeh-example-metadata::
    :title: Choropleth
    :keywords: colormap, shapes, vector, polygon
    :apis: bokeh.plotting.figure.geometry, bokeh.palettes.Viridis6, bokeh.plotting.show
    :sampledata: us_counties, us_states, unemployment
    :refs: :ref:`ug_basic_areas_polygons`
'''

from bokeh.models import (
    BoxSelectTool,
    GeometryDataSource,
    HoverTool,
    LassoSelectTool,
    TapTool,
)
from bokeh.palettes import Viridis6
from bokeh.plotting import figure, show
from bokeh.sampledata.unemployment import data as unemployment
from bokeh.sampledata.us_counties import records as county_records
from bokeh.sampledata.us_states import records as state_records

states = [state for state in state_records() if state["code"] not in ("HI", "AK")]

EXCLUDED = ("AK", "HI", "PR", "GU", "VI", "MP", "AS")

counties = [county for county in county_records() if county["state"] not in EXCLUDED]

county_rates = [unemployment.get((int(county["state_fips"]), int(county["county_fips"]))) for county in counties]
county_colors = [Viridis6[int(rate/6)] if rate is not None else "black" for rate in county_rates]

p = figure(title="US Unemployment 2009",
           x_axis_location=None, y_axis_location=None,
           width=1000, height=600, tools="pan,wheel_zoom,tap,box_select,lasso_select,reset,save")
p.grids.grid_line_color = None

source = GeometryDataSource(geometries=[county["geometry"] for county in counties], data=dict(
    name=[county["detailed_name"] for county in counties],
    rate=county_rates,
    color=county_colors,
))
areas = p.geometry(source=source, fill_color="color", fill_alpha=0.7,
                   line_color="white", line_width=0.5)
p.geometry([state["geometry"] for state in states], fill_alpha=0.0,
           line_color="#884444", line_width=2, line_alpha=0.3)
p.add_tools(HoverTool(renderers=[areas], tooltips=[("County", "@name"), ("Unemployment", "@rate{0.0}%")]))
for tool in p.select(type=(TapTool, BoxSelectTool, LassoSelectTool)):
    tool.renderers = [areas]

show(p)
