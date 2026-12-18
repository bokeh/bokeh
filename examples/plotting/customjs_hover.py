''' Format latitude and longitude in map tooltips with CustomJSHover.

.. bokeh-example-metadata::
    :title: Customjs hover
    :keywords: hover tool, CustomJSHover
    :apis: bokeh.models.CustomJSHover, bokeh.models.HoverTool
    :refs: :ref:`ug_interaction_tools_formatting_tooltip_fields`

'''
from os import getenv

from xyzservices import providers

from bokeh.models import CustomJSHover, HoverTool
from bokeh.plotting import figure, show

# range bounds supplied in web mercator coordinates
p = figure(
    x_range=(-2000000, 6000000), y_range=(-1000000, 7000000),
    x_axis_type="mercator", y_axis_type="mercator",
)

positron = providers["CartoDB"]["Positron"]
tile_provider = positron(
    url=positron["url"] + "?key=" + getenv("CARTO_API_KEY", "CARTO_API_KEY"),
)
p.add_tile(tile_provider)
p.scatter(x=[0, 2000000, 4000000], y=[4000000, 2000000, 0], size=30)

formatter = CustomJSHover(code="""
    function decimal_degrees(coord) {
        return coord.toFixed(2)
    }

    function degrees_minutes_seconds(coord, axis) {
        const dir = axis == "lon" ? (coord < 0 ? "W" : "E") : (coord < 0 ? "S" : "N")
        const degrees_ = Math.abs(coord)
        const degrees  = Math.trunc(degrees_)
        const minutes_ = (degrees_ - degrees)*60
        const minutes  = Math.trunc(minutes_)
        const seconds_ = (minutes_ - minutes)*60
        const seconds  = Math.trunc(seconds_)
        return `${dir} ${degrees}\\u00b0 ${minutes}\\u2032 ${seconds}\\u2033`
    }

    const {x, y} = special_vars
    const [lon, lat] = Bokeh.geo.from_mercator(x, y)

    const [axis, type] = format.split("_")
    const coord = axis == "lon" ? lon : lat

    switch (type) {
        case "dd":  return decimal_degrees(coord)
        case "dms": return degrees_minutes_seconds(coord, axis)
        default:    return "???"
    }
""")

p.add_tools(HoverTool(
    tooltips=[
        ("lat", "$y{lat_dd} = $y{lat_dms}"),
        ("lon", "$x{lon_dd} = $x{lon_dms}"),
    ],
    formatters={
        "$y": formatter,
        "$x": formatter,
    },
))

show(p)
