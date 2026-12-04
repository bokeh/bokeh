''' Apply the dark appearance of Bokeh's Plum theme to a line plot.

.. bokeh-example-metadata::
    :title: Plum theme
    :keywords: plum, dark
    :apis: bokeh.plotting.figure.line
    :gallery: Basic line plot with the dark appearance of the Plum theme.
'''

from bokeh.plotting import curdoc, figure, show

x = [1, 2, 3, 4, 5]
y = [6, 7, 6, 4, 5]

curdoc().theme = 'plum'
curdoc().config.color_scheme = 'dark'

p = figure(title='Plum (dark)', width=300, height=300)
p.line(x, y)

show(p)
