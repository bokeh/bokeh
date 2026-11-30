''' Use explicit interior rings to cut holes out of a polygon.

.. bokeh-example-metadata::
    :title: Polygon with holes
    :keywords: polygons, geometry, rings, holes
    :apis: bokeh.geometry, bokeh.plotting.figure.geometry
'''

from bokeh.geometry import polygon
from bokeh.plotting import figure, show

p = figure(width=400, height=400)
geometry = [
    polygon([
        # The first ring is the exterior boundary.
        [(1, 3), (2, 3), (2, 4), (1, 4)],
        # Subsequent rings are holes.
        [(1.2, 3.2), (1.6, 3.6), (1.6, 3.2)],
        [(1.8, 3.4), (1.8, 3.8), (1.6, 3.8)],
    ]),
]
p.geometry(geometry)

show(p)
