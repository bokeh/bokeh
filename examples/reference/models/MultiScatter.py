''' Draw several markers per feature with one style for each group.

.. bokeh-example-metadata::
    :title: MultiScatter markers
    :keywords: multiscatter, grouped points, feature indexing, reference
    :apis: bokeh.models.MultiScatter, bokeh.plotting.figure.multi_scatter
    :example-ref: bokeh.models.glyphs.multiscatter
'''

from bokeh.plotting import figure, show

plot = figure(width=300, height=300, min_border=0, toolbar_location=None)
plot.multi_scatter(
    xs=[[-1.5, -0.9, -0.4], [0.2, 0.8, 1.4], [1.2]],
    ys=[[1.0, 1.4, 0.8], [-0.8, -1.3, -0.7], [1.2]],
    size=[20, 24, 22], marker=["circle", "diamond", "square"],
    color=["#7c3aed", "#16a34a", "#ea580c"], line_color="white", line_width=2,
)

show(plot)
