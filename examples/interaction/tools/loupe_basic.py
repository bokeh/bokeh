''' Magnify two closely spaced sets of points without changing the plot ranges.

.. bokeh-example-metadata::
    :title: Basic loupe
    :keywords: loupe, magnification, scatter
    :apis: bokeh.models.LoupeTool, bokeh.plotting.figure.scatter
    :refs: :ref:`ug_interaction_tools_loupe_tool`
'''

import numpy as np

from bokeh.plotting import figure, show

x = np.linspace(0, 10, 200)
p = figure(width=600, height=300, tools="loupe")
p.scatter(x, np.sin(x), size=3)
p.scatter(x, np.sin(x) + 0.06, size=3, color="orange")
show(p)
