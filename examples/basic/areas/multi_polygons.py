''' Draw separate parts and holes with the MultiPolygons nested x/y API.

.. bokeh-example-metadata::
    :title: MultiPolygons with nested coordinates
    :keywords: multi_polygons, xs, ys, holes, disjoint, coordinates
    :apis: bokeh.plotting.figure.multi_polygons
'''

from bokeh.plotting import figure, show

p = figure(width=400, height=400)
# One feature contains two parts. The first part has two interior rings.
p.multi_polygons(
    xs=[[
        [[1, 1, 2, 2], [1.2, 1.6, 1.6], [1.8, 1.8, 1.6]],
        [[3, 4, 3]],
    ]],
    ys=[[
        [[4, 3, 3, 4], [3.2, 3.2, 3.6], [3.4, 3.8, 3.8]],
        [[1, 1, 3]],
    ]],
)

show(p)
