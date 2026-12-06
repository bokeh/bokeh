''' Select habitat surveys as groups and edit their individual sampling stations.

.. bokeh-example-metadata::
    :title: Select and edit point groups
    :keywords: multiscatter, column source, linked selection, member editing, draw
    :categories: interaction/tools, topics/geo
    :apis: bokeh.plotting.figure.multi_scatter, bokeh.models.ColumnDataSource, bokeh.models.PolyEditTool, bokeh.models.PolyDrawTool
    :refs: :ref:`ug_basic_scatters_grouped`
    :example-ref: ug_basic_scatters_grouped
    :gallery: A selected purple survey with white editing handles, alongside green and orange point groups.
'''

from bokeh.layouts import column
from bokeh.models import (
    BoxSelectTool,
    ColumnDataSource,
    DataTable,
    Div,
    HoverTool,
    PolyDrawTool,
    PolyEditTool,
    TableColumn,
)
from bokeh.plotting import figure, show

source = ColumnDataSource(data=dict(
    xs=[[1, 2, 3], [4, 5, 6, 7], [7]], ys=[[5, 6, 5], [2, 3, 2, 3], [6]],
    name=["North marsh", "South meadow", "Hill station"],
    habitat=["Reedbed", "Grassland", "Woodland"],
    color=["#7c3aed", "#15803d", "#c2410c"], marker=["circle", "diamond", "square"], size=[22, 26, 24],
))

p = figure(width=450, height=350, x_range=(0, 8), y_range=(0, 8),
           title="Survey stations",
           x_axis_label="Local easting (km)", y_axis_label="Local northing (km)",
           tools="pan,wheel_zoom,tap,box_select,reset", active_scroll="wheel_zoom")
p.grid.grid_line_alpha = 0.25
renderer = p.multi_scatter(source=source, size="size", marker="marker", color="color",
                         line_color="white", line_width=2, nonselection_alpha=0.2)
p.add_tools(HoverTool(renderers=[renderer], tooltips=[("Survey", "@name"), ("Habitat", "@habitat"), ("Feature row", "$index")]))
handles = p.scatter([], [], size=10, fill_color="white", line_color="black", line_width=2)
edit = PolyEditTool(renderers=[renderer], vertex_renderer=handles,
                   description="Poly Edit: hold and release a marker, then drag a white handle")
draw = PolyDrawTool(renderers=[renderer],
                   description="Poly Draw: press and hold to start or finish a group", default_overrides={
                       "name": "New survey", "habitat": "Unclassified", "color": "#0369a1", "marker": "triangle", "size": 24,
                   })
p.add_tools(edit, draw)
p.toolbar.active_multi = edit
p.select_one(BoxSelectTool).greedy = True

table = DataTable(source=source, columns=[TableColumn(field="name", title="Survey"),
                                        TableColumn(field="habitat", title="Habitat"),
                                        TableColumn(field="marker", title="Marker")],
                  width=450, height=170, index_position=None)
layout = column(Div(text="""
<h2>One survey, several stations</h2>
<p>Tap a station or table row to select its whole survey. Hover for survey metadata.</p>
<p><b>Edit members:</b> hold a station to show handles, then drag a handle.
Hold a handle to start inserting, tap to place members, and hold to place the last station and finish.
Select handles and press Backspace to delete them. Escape cancels an insertion.</p>
<p><b>Edit surveys:</b> choose Poly Draw. Hold to start, tap to add stations,
and hold to place the last station and finish. Drag a selected survey to move it, or press Backspace to delete it.</p>
""", width=450), p, table)
show(layout)
