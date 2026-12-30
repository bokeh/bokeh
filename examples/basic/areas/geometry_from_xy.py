''' Draw a polygon from literal coordinate sequences with GeometryDataSource.from_xy().

.. bokeh-example-metadata::
    :title: Polygon from x/y coordinates
    :keywords: polygons, geometry, coordinates, from_xy
    :apis: bokeh.plotting.figure.geometry, bokeh.models.GeometryDataSource.from_xy
'''

from bokeh.models import GeometryDataSource
from bokeh.plotting import figure, show

p = figure(width=400, height=400)
source = GeometryDataSource.from_xy([1, 1, 2, 2], [3, 4, 4, 3])
p.geometry(source=source)

show(p)
