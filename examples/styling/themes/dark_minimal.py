''' Apply Bokeh's Dark Minimal theme to a line plot.

.. bokeh-example-metadata::
    :title: Dark minimal theme
    :keywords: dark, minimal
    :apis: bokeh.plotting.figure.line
    :gallery: Basic line plot with the dark_minimal theme.
'''

from bokeh.plotting import curdoc, figure, show

x = [1, 2, 3, 4, 5]
y = [6, 7, 6, 4, 5]

curdoc().theme = 'minimal'
curdoc().config.color_scheme = 'dark'

p = figure(title='minimal, dark', width=300, height=300)
p.line(x, y)

show(p)
