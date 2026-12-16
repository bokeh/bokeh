''' Label polar observations with text glyphs and data-coordinate annotations.

.. bokeh-example-metadata::
    :title: Labeled polar points
    :keywords: polar, text, labels, annotations, radius, angle
    :apis: bokeh.plotting.polar_figure.text, bokeh.models.Label, bokeh.models.LabelSet
    :refs: :ref:`ug_topics_polar`
    :gallery: Named observations on a polar grid, with a highlighted reference point and text at the center.

'''
from bokeh.models import ColumnDataSource, Label, LabelSet, PolarMapping
from bokeh.plotting import polar_figure, show

source = ColumnDataSource(data=dict(
    radius=[3.5, 6.0, 7.5, 5.0, 8.0],
    bearing=[20, 85, 155, 230, 300],
    station=["Alder", "Birch", "Cedar", "Dogwood", "Elm"],
))
p = polar_figure(
    title="Field stations", width=600, height=550, radial_range=(0, 10),
    coordinate_system=PolarMapping(zero_angle="north", direction="clock", padding=45),
    tools="pan,wheel_zoom,reset,save",
)
p.scatter(radius="radius", theta="bearing", source=source, size=11, color="#2878b5")
p.add_layout(LabelSet(
    x="radius", y="bearing", text="station", source=source,
    x_offset=9, y_offset=7, text_font_size="12px", text_color="#23415b",
))
p.scatter(radius=[9], theta=[120], size=13, marker="diamond", color="#d97830")
p.add_layout(Label(
    x=9, y=120, text="Reference", text_align="right", x_offset=-10, y_offset=-5,
    text_font_size="12px", text_color="#ad581d",
))
p.text(radius=[0], theta=[0], text=["Base"], text_align="center", text_baseline="middle",
       text_font_size="13px", text_font_style="bold", text_color="#23415b")
show(p)
