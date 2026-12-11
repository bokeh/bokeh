import numpy as np

from bokeh.plotting import figure

plot = figure(width=300, height=300)
plot.hexbin(np.array([]), np.array([]), size=0.5)
output = plot
