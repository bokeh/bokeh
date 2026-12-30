''' Use WebGL to draw and select points in a 10,000-point scatter plot.
Turn on the loupe to examine individual points along the edges of a selection.

.. bokeh-example-metadata::
    :title: Select from 10,000 points
    :keywords: webgl, scatter, selection, large data
    :apis: bokeh.plotting.figure.scatter, bokeh.models.LoupeTool
    :gallery: A scatter plot with 10,000 points and tools for selecting them.
'''

import numpy as np

from bokeh.plotting import figure, show

N = 10000

x = np.random.normal(0, np.pi, N)
y = np.sin(x) + np.random.normal(0, 0.2, N)

TOOLS = "pan,wheel_zoom,box_zoom,reset,save,box_select,loupe"

p = figure(tools=TOOLS, active_inspect=None, output_backend="webgl")
p.scatter(x, y, alpha=0.1, nonselection_alpha=0.001)

show(p)
