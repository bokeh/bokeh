''' Draw disconnected parts and interior holes as one polygon feature.

.. bokeh-example-metadata::
    :title: Polygon with separate parts
    :keywords: polygons, multipolygon, geometry, rings, holes, disjoint
    :apis: bokeh.geometry, bokeh.plotting.figure.geometry
'''

from bokeh.geometry import multi_polygon
from bokeh.plotting import figure, show

p = figure(width=400, height=400)
geometry = [
    multi_polygon([
        [
            # The first ring is the exterior boundary.
            [(1, 4), (1, 3), (2, 3), (2, 4)],
            # Subsequent rings are holes.
            [(1.2, 3.2), (1.6, 3.2), (1.6, 3.6)],
            [(1.8, 3.4), (1.8, 3.8), (1.6, 3.8)],
        ],
        [
            # Each separate part starts with its own exterior ring.
            [(3, 1), (4, 1), (3, 3)],
        ],
    ]),
]
p.geometry(geometry)

show(p)
