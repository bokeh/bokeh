''' A spectogram chart that uses a waterfall dataset.
This example shows the streaming efficiency of Bokeh with live audio.

.. note::
    This example needs the scipy package to run.



.. bokeh-example-metadata::
    :title: Spectrogram
    :keywords: spectrogram, bokeh server, app
    :apis: bokeh.models.ColumnDataSource, bokeh.models.Div, bokeh.models.SITickFormatter, bokeh.models.Slider, bokeh.plotting.polar_figure.polar_sector
'''
from math import ceil
from os.path import dirname, join

import numpy as np

from bokeh.io import curdoc
from bokeh.layouts import column, grid, row
from bokeh.models import ColumnDataSource, Div, PolarMapping, SITickFormatter, Slider
from bokeh.plotting import figure, polar_figure

from . import audio
from .audio import MAX_FREQ, NUM_BINS, TIMESLICE
from .waterfall import WaterfallRenderer

NUM_GRAMS = 800
GRAM_LENGTH = 512
TILE_WIDTH = 200
EQ_CLAMP = 20

PALETTE = ['#081d58', '#253494', '#225ea8', '#1d91c0', '#41b6c4', '#7fcdbb', '#c7e9b4', '#edf8b1', '#ffffd9']
PLOTARGS = dict(tools=None, outline_line_color='#595959')

filename = join(dirname(__file__), "description.html")
desc = Div(text=open(filename).read(),
           render_as_text=False, width=1000)

waterfall_renderer = WaterfallRenderer(palette=PALETTE, num_grams=NUM_GRAMS,
                                       gram_length=GRAM_LENGTH, tile_width=TILE_WIDTH)
waterfall_plot = figure(width=1000, height=300,
                        x_range=[0, NUM_GRAMS], y_range=[0, MAX_FREQ], **PLOTARGS)
waterfall_plot.grids.grid_line_color = None
waterfall_plot.background_fill_color = "#024768"
waterfall_plot.renderers.append(waterfall_renderer)
waterfall_plot.yaxis.formatter = SITickFormatter(unit="Hz", unit_style="except_zero")

signal_source = ColumnDataSource(data=dict(t=[], y=[]))
signal_plot = figure(width=600, height=200, title="Signal",
                     x_range=[0, TIMESLICE], y_range=[-0.8, 0.8], **PLOTARGS)
signal_plot.background_fill_color = "#eaeaea"
signal_plot.line(x="t", y="y", line_color="#024768", source=signal_source)

spectrum_source = ColumnDataSource(data=dict(f=[], y=[]))
spectrum_plot = figure(width=600, height=200, title="Power Spectrum",
                       y_range=[10**(-4), 10**3], x_range=[0, MAX_FREQ],
                       y_axis_type="log", **PLOTARGS)
spectrum_plot.background_fill_color = "#eaeaea"
spectrum_plot.line(x="f", y="y", line_color="#024768", source=spectrum_source)
spectrum_plot.xaxis.formatter = SITickFormatter(unit="Hz", unit_style="except_zero")

eq_angle = 2*np.pi/NUM_BINS
eq_range = np.arange(EQ_CLAMP, dtype=np.float64)
eq_data = dict(
    inner=np.tile(eq_range+2, NUM_BINS),
    outer=np.tile(eq_range+2.95, NUM_BINS),
    start=np.hstack([np.ones_like(eq_range)*eq_angle*(i+0.05) for i in range(NUM_BINS)]),
    end=np.hstack([np.ones_like(eq_range)*eq_angle*(i+0.95) for i in range(NUM_BINS)]),
    alpha=np.tile(np.zeros_like(eq_range), NUM_BINS),
)
eq_source = ColumnDataSource(data=eq_data)
eq = polar_figure(width=400, height=400,
                  radial_range=(0, EQ_CLAMP + 2), angular_range=(0, 2*np.pi),
                  coordinate_system=PolarMapping(angle_units="rad", padding=1), **PLOTARGS)
eq.axes.visible = False
eq.grids.visible = False
eq.background_fill_color = "#eaeaea"
eq.polar_sector(inner_radius="inner", outer_radius="outer", start_angle="start", end_angle="end",
                fill_color="#024768", fill_alpha="alpha", line_color=None, source=eq_source)

freq = Slider(start=1, end=MAX_FREQ, value=MAX_FREQ, step=1, title="Frequency")

gain = Slider(start=1, end=20, value=1, step=1, title="Gain")

def update():
    if audio.data['values'] is None:
        return

    signal, spectrum, bins = audio.data['values']

    # seems to be a problem with Array property, using List for now
    waterfall_renderer.latest = spectrum.tolist()
    waterfall_plot.y_range.end = freq.value

    # the if-elses below are small optimization: avoid computing and sending
    # all the x-values, if the length has not changed

    if len(signal) == len(signal_source.data['y']):
        signal_source.data['y'] = signal*gain.value
    else:
        t = np.linspace(0, TIMESLICE, len(signal))
        signal_source.data = dict(t=t, y=signal*gain.value)

    if len(spectrum) == len(spectrum_source.data['y']):
        spectrum_source.data['y'] = spectrum
    else:
        f = np.linspace(0, MAX_FREQ, len(spectrum))
        spectrum_source.data = dict(f=f, y=spectrum)
    spectrum_plot.x_range.end = freq.value

    alphas = []
    for x in bins:
        a = np.zeros_like(eq_range)
        N = ceil(x)
        a[:N] = (1 - eq_range[:N]*0.05)
        alphas.append(a)
    eq_source.data['alpha'] = np.hstack(alphas)
curdoc().add_periodic_callback(update, 80)

controls = row(gain, freq)

plots = grid(column(waterfall_plot, row(column(signal_plot, spectrum_plot), eq)))

curdoc().add_root(desc)
curdoc().add_root(controls)
curdoc().add_root(plots)
