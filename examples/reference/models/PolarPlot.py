''' Build a polar plot from its models.

.. bokeh-example-metadata::
    :title: PolarPlot
    :keywords: polar, reference
    :apis: bokeh.models.PolarPlot, bokeh.models.PolarGrid, bokeh.models.RadialAxis, bokeh.models.AngularAxis
    :example-ref: bokeh.models.plots.polarplot
'''

from bokeh.io import show
from bokeh.models import (
    AngularAxis,
    ColumnDataSource,
    GlyphRenderer,
    PolarGrid,
    PolarPlot,
    PolarScatter,
    RadialAxis,
    Range1d,
)

source = ColumnDataSource(data=dict(radius=[2, 4, 6, 8], theta=[0, 90, 180, 270]))
radial_axis = RadialAxis()
angular_axis = AngularAxis(ticker=list(range(0, 360, 45)))
plot = PolarPlot(
    width=400,
    height=400,
    radial_range=Range1d(0, 10),
    angular_range=Range1d(0, 360),
    renderers=[
        PolarGrid(axis=radial_axis),
        radial_axis,
        PolarGrid(axis=angular_axis),
        angular_axis,
        GlyphRenderer(
            data_source=source,
            glyph=PolarScatter(radius="radius", theta="theta", size=15, fill_color="navy"),
        ),
    ],
)

show(plot)
