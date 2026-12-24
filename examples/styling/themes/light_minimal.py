''' Apply Bokeh's Light Minimal theme to a line plot.

.. bokeh-example-metadata::
    :title: Light minimal theme
    :keywords: light, minimal
    :apis: bokeh.plotting.figure.line
    :gallery: Basic line plot with the light_minimal theme.
'''

from bokeh.plotting import curdoc, figure, show

x = [1, 2, 3, 4, 5]
y = [6, 7, 6, 4, 5]

curdoc().theme = 'minimal'
curdoc().config.color_scheme = 'light'

p = figure(title='minimal, light', width=300, height=300)
p.line(x, y)

show(p)
