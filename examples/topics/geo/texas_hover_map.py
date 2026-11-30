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
from bokeh.models import GeometryDataSource, LogColorMapper
from bokeh.palettes import Viridis6 as palette
from bokeh.plotting import figure, show
from bokeh.sampledata.unemployment import data as unemployment
from bokeh.sampledata.us_counties import records

palette = tuple(reversed(palette))

counties = records(state="TX")

county_names = [county['name'] for county in counties]
county_rates = [unemployment[(int(county["state_fips"]), int(county["county_fips"]))] for county in counties]
color_mapper = LogColorMapper(palette=palette)

source = GeometryDataSource(geometries=[county["geometry"] for county in counties], data=dict(
    name=county_names,
    rate=county_rates,
))

TOOLS = "pan,wheel_zoom,tap,box_select,lasso_select,reset,hover,save"

p = figure(
    title="Texas Unemployment, 2009", tools=TOOLS,
    x_axis_location=None, y_axis_location=None,
    tooltips=[
        ("Name", "@name"), ("Unemployment rate", "@rate%"), ("(Long, Lat)", "($x, $y)"),
    ])
p.grids.grid_line_color = None
p.hover.point_policy = "follow_mouse"

p.geometry(source=source,
           fill_color={'field': 'rate', 'transform': color_mapper},
           fill_alpha=0.7, line_color="white", line_width=0.5)

show(p)
