''' Explore Cascade volcanoes grouped by state using GeoJSON feature properties.

.. bokeh-example-metadata::
    :title: Cascade volcanoes by state
    :sampledata: us_states
    :apis: bokeh.geometry.point, bokeh.plotting.figure.geometry, bokeh.transform.factor_mark, bokeh.transform.factor_cmap
    :keywords: geojson, geometry, legend
'''

from bokeh.geometry import point
from bokeh.models import BoxSelectTool, HoverTool, LassoSelectTool, TapTool, Title
from bokeh.plotting import figure, show
from bokeh.sampledata.us_states import records
from bokeh.transform import factor_cmap, factor_mark

# Locations and elevations from the USGS Volcano Hazards Program.
# https://volcanoes.usgs.gov/vsc/api/volcanoApi/volcanoesUS
volcanoes = [
    ("Mount Baker", -121.813, 48.777, "Washington", 3286),
    ("Glacier Peak", -121.113, 48.112, "Washington", 3213),
    ("Mount Rainier", -121.760, 46.853, "Washington", 4392),
    ("Mount St. Helens", -122.180, 46.200, "Washington", 2539),
    ("Mount Adams", -121.490, 46.206, "Washington", 3742),
    ("Mount Hood", -121.695, 45.374, "Oregon", 3426),
    ("Mount Jefferson", -121.800, 44.674, "Oregon", 3199),
    ("Three Sisters", -121.768, 44.103, "Oregon", 3157),
    ("Crater Lake", -122.120, 42.930, "Oregon", 2487),
    ("Mount Shasta", -122.193, 41.409, "California", 4317),
    ("Lassen Peak", -121.508, 40.492, "California", 3187),
]
features = [
    dict(type="Feature", geometry=point([longitude, latitude]),
         properties=dict(name=name, state=state, elevation=elevation))
    for name, longitude, latitude, state, elevation in volcanoes
]

p = figure(
    width=640, height=650, x_range=(-126, -117), y_range=(39.5, 50),
    tools="pan,wheel_zoom,tap,box_select,lasso_select,reset,save",
    background_fill_color="#e3eff4", outline_line_color=None,
)
p.axes.visible = False
p.grids.visible = False
p.add_layout(Title(text="Hover over a volcano for its elevation", text_font_style="normal"), "above")
p.add_layout(Title(text="Cascade volcanoes by state", text_font_size="18pt"), "above")
p.geometry(
    [state["geometry"] for state in records() if state["code"] in ("WA", "OR", "CA", "NV", "ID")],
    fill_color="#f4f1e7", line_color="#a0aeb1",
)
state_names = ["Washington", "Oregon", "California"]
points = p.geometry(
    features, size=17,
    legend_field="state", line_color="#ffffff",
    marker=factor_mark("state", ["triangle", "circle", "square"], state_names),
    fill_color=factor_cmap("state", ["#b24427", "#295ea4", "#187962"], state_names),
)

names, longitudes, latitudes, *_ = zip(*volcanoes, strict=True)
west_label = "Mount St. Helens"
p.text(
    longitudes, latitudes, text=names, text_baseline="middle",
    x_offset=[-12 if name == west_label else 12 for name in names],
    text_align=["right" if name == west_label else "left" for name in names],
    text_font_size="10pt", text_color="#26394b",
)
p.add_tools(HoverTool(renderers=[points], tooltips=[
    ("Volcano", "@name"), ("State", "@state"), ("Elevation", "@elevation{0,0} m"),
]))
for tool in p.select(type=(TapTool, BoxSelectTool, LassoSelectTool)):
    tool.renderers = [points]
p.legend.title = "State"
p.legend.location = "top_right"

show(p)
