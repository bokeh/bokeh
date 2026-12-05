''' Select habitat surveys as groups and edit their individual sampling stations.

.. bokeh-example-metadata::
    :title: Select and edit point groups
    :keywords: multiscatter, column source, linked selection, member editing, draw, canvas, webgl
    :categories: interaction/tools, topics/geo
    :apis: bokeh.plotting.figure.multi_scatter, bokeh.models.ColumnDataSource, bokeh.models.PolyEditTool, bokeh.models.PolyDrawTool
    :refs: :ref:`ug_basic_scatters_grouped`
    :example-ref: ug_basic_scatters_grouped
    :gallery: A selected purple survey with white editing handles, alongside green and orange point groups.
'''

from bokeh.io import curdoc
from bokeh.layouts import column, row
from bokeh.models import (
    ColumnDataSource,
    CustomJS,
    DataTable,
    Div,
    HoverTool,
    PolyDrawTool,
    PolyEditTool,
    TableColumn,
)
from bokeh.plotting import figure

source = ColumnDataSource(data=dict(
    xs=[[1, 2, 3], [4, 5, 6, 7], [7]], ys=[[5, 6, 5], [2, 3, 2, 3], [6]],
    name=["North marsh", "South meadow", "Hill station"],
    habitat=["Reedbed", "Grassland", "Woodland"],
    color=["#7c3aed", "#15803d", "#c2410c"], marker=["circle", "diamond", "square"], size=[22, 26, 24],
))

plots = []
for backend in ("canvas", "webgl"):
    p = figure(width=450, height=350, x_range=(0, 8), y_range=(0, 8),
               title=f"Survey stations · {backend}", output_backend=backend,
               x_axis_label="Local easting (km)", y_axis_label="Local northing (km)",
               tools="pan,wheel_zoom,tap,box_select,reset", active_scroll="wheel_zoom")
    p.grid.grid_line_alpha = 0.25
    renderer = p.multi_scatter(source=source, size="size", marker="marker", color="color",
                             line_color="white", line_width=2, nonselection_alpha=0.2)
    p.add_tools(HoverTool(renderers=[renderer], tooltips=[("Survey", "@name"), ("Habitat", "@habitat"), ("Feature row", "$index")]))
    handles = p.scatter([], [], size=14, fill_color="white", line_color="black", line_width=2)
    edit = PolyEditTool(renderers=[renderer], vertex_renderer=handles,
                        description="Poly Edit: hold and release a marker, then drag a white handle")
    draw = PolyDrawTool(renderers=[renderer],
                        description="Poly Draw: press and hold to start or finish a group", default_overrides={
        "name": "New survey", "habitat": "Unclassified", "color": "#0369a1", "marker": "triangle", "size": 24,
    })
    p.add_tools(edit, draw)
    p.toolbar.active_multi = edit
    plots.append(p)

attributes = ColumnDataSource(data=dict(source.data), selected=source.selected)
source.js_on_change("data", CustomJS(args=dict(source=source, attributes=attributes), code="""
    attributes.data = {...source.data}
"""))
table = DataTable(source=attributes, columns=[TableColumn(field="name", title="Survey (one feature per row)"),
                                             TableColumn(field="habitat", title="Habitat"),
                                             TableColumn(field="marker", title="Marker")],
                  width=900, height=170, index_position=None)
layout = column(Div(text="""
<h2>One survey, several stations</h2>
<p>Each color and marker shape identifies one survey. Hover for its name and habitat.
Tap any station or table row to select the whole survey in both plots.</p>
<p><b>Member editing starts active.</b> Hold a station for half a second and release.
Then drag a white handle. Hold a handle to begin adding members, tap to place them,
and hold again to finish. Select handles and press Backspace to remove them.</p>
<p><b>Whole surveys:</b> choose Poly Draw in a toolbar. Hold to start a survey,
tap to add stations, and hold to finish. Drag a selected survey to move it,
or press Backspace to delete it. Escape cancels a provisional station.</p>
""", width=900), row(*plots), table)
curdoc().add_root(layout)
