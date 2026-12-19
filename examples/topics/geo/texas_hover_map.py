''' A color-mapped map plot based on unemployment rate data. This example
demonstrates using a ``LogColorMapper`` and hover tool.

.. bokeh-example-metadata::
    :title: Texas hover map
    :keywords: colormap, map, geometry
    :categories: topics/geo, interaction/tools
    :apis: bokeh.plotting.figure.geometry, bokeh.models.mappers.LogColorMapper
    :sampledata: unemployment, us_counties
    :refs: :ref:`ug_interaction_tools_hover_tool`
    :gallery: A color-mapped map plot based on Texas unemployment rate per county, colormapped using the Viridis palette.

'''
from bokeh.core.properties import field
from bokeh.models import LogColorMapper
from bokeh.palettes import Viridis6
from bokeh.plotting import figure, show
from bokeh.sampledata.unemployment import by_fips as unemployment
from bokeh.sampledata.us_counties import records

counties = [
    dict(geometry=county["geometry"], name=county["name"], rate=unemployment[county["fips"]])
    for county in records(state="TX")
]
color_mapper = LogColorMapper(palette=Viridis6[::-1])

TOOLS = "pan,wheel_zoom,tap,box_select,lasso_select,reset,hover,save"

p = figure(
    title="Texas Unemployment, 2009", tools=TOOLS,
    x_axis_location=None, y_axis_location=None,
    tooltips=[
        ("Name", "@name"), ("Unemployment rate", "@rate%"), ("(Long, Lat)", "($x, $y)"),
    ])
p.grids.grid_line_color = None
p.hover.point_policy = "follow_mouse"

p.geometry(counties, fill_color=field("rate", color_mapper),
           fill_alpha=0.7, line_color="white", line_width=0.5)

show(p)
