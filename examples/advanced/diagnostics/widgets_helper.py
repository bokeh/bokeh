""" Helper module for diagnostics_demo.py: models created here are attributed to this file. """
from bokeh.models import Div, Slider


def make_controls(n: int) -> list[Slider]:
    controls = []
    for i in range(n):
        # One source line, many models: every iteration has the same location,
        # so the two errors below can't be told apart except by their values.
        controls.append(Slider(title=f"param {i}", start=0, end=10, value=5, step=-(i + 1)))
    return controls


def make_header(text: str) -> Div:
    return Div(text=text, width=-100)
