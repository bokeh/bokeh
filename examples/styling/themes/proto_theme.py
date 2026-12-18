"""Generate the PROTO THEME review pages in the repository's outputs directory.

Run from a locked Pixi shell with ``python examples/styling/themes/proto_theme.py``.

.. bokeh-example-metadata::
    :no-render:
"""

from __future__ import annotations

from pathlib import Path

from bokeh.embed import embed
from bokeh.embed._output import render_resource
from bokeh.models import ColorBar, ColumnDataSource, HoverTool, LinearColorMapper
from bokeh.palettes import Palette, RdBu5, Viridis5
from bokeh.plotting import figure
from bokeh.themes import Theme

ROOT = Path(__file__).resolve().parents[3]
OUTPUTS = ROOT / "outputs"

def _theme_definition(*, contrast: bool = False) -> dict:
    theme = {
        "attrs": {
            "DocumentConfig": {"color_scheme": "system"},
        },
        "variants": {
            "light": {
                "attrs": {
                    "Plot": {
                        "background_fill_color": "#ffffff",
                        "border_fill_color": "#ffffff",
                        "outline_line_color": "#b7c9d4" if not contrast else "#001927",
                    },
                    "Grid": {"grid_line_color": "#dce7ed" if not contrast else "#849eac"},
                    "Axis": {"major_label_text_color": "#375363" if not contrast else "#001927"},
                    "Title": {"text_color": "#173846" if not contrast else "#001927"},
                    "BaseColorBar": {
                        "major_label_text_color": "#375363" if not contrast else "#001927",
                        "title_text_color": "#173846" if not contrast else "#001927",
                    },
                },
            },
            "dark": {
                "attrs": {
                    "Plot": {
                        "background_fill_color": "#142633" if not contrast else "#000000",
                        "border_fill_color": "#142633" if not contrast else "#000000",
                        "outline_line_color": "#7895a4" if not contrast else "#ffffff",
                    },
                    "Grid": {"grid_line_color": "#486171" if not contrast else "#d4e9f4"},
                    "Axis": {"major_label_text_color": "#d8e7ee" if not contrast else "#ffffff"},
                    "Title": {"text_color": "#f3f8fa" if not contrast else "#ffffff"},
                    "BaseColorBar": {
                        "major_label_text_color": "#d8e7ee" if not contrast else "#ffffff",
                        "title_text_color": "#f3f8fa" if not contrast else "#ffffff",
                    },
                },
            },
        },
    }
    return theme


def make_theme() -> Theme:
    theme = _theme_definition()
    theme["variants"].update({
        f"{scheme}-high": {"extends": scheme, **layer}
        for scheme, layer in _theme_definition(contrast=True)["variants"].items()
    })
    return Theme(json=theme)


def make_plots() -> dict[str, object]:
    months = list(range(1, 13))
    observed = [73, 76, 75, 81, 83, 86, 88, 92, 90, 96, 100, 104]
    forecast = [72, 75, 78, 79, 84, 87, 89, 91, 94, 97, 101, 107]
    trend_source = ColumnDataSource(data=dict(month=months, observed=observed, forecast=forecast))

    trend = figure(title="Monthly throughput", width=570, height=310,
                   x_axis_label="Month", y_axis_label="Thousands of units",
                   tools="pan,wheel_zoom,box_zoom,reset,save")
    trend.line("month", "observed", source=trend_source, line_width=3,
               legend_label="Observed", name="observed-trend", theme_role="observed")
    trend.line("month", "forecast", source=trend_source, line_width=3,
               line_dash="dashed", legend_label="Forecast", name="forecast-trend", theme_role="forecast")
    trend.line([1, 12], [95, 95], line_width=2, line_dash="dotdash",
               line_color="#bc4260", legend_label="Explicit target")
    trend.legend.location = "top_left"
    trend.add_tools(HoverTool(tooltips=[("Month", "@month"), ("Observed", "@observed"),
                                        ("Forecast", "@forecast")], mode="vline"))

    bars = figure(title="Last six months", width=570, height=310,
                  x_axis_label="Month", y_axis_label="Thousands of units",
                  tools="pan,wheel_zoom,reset,save")
    recent = months[-6:]
    bar_source = ColumnDataSource(data=dict(
        month=recent,
        observed_x=[month - 0.2 for month in recent],
        forecast_x=[month + 0.2 for month in recent],
        observed=observed[-6:], forecast=forecast[-6:],
    ))
    bars.vbar("observed_x", 0.35, "observed", source=bar_source,
              legend_label="Observed", name="observed-bars", theme_role="observed")
    bars.vbar("forecast_x", 0.35, "forecast", source=bar_source,
              legend_label="Forecast", name="forecast-bars", theme_role="forecast")
    bars.legend.location = "top_left"
    bars.add_tools(HoverTool(tooltips=[("Month", "@month"), ("Observed", "@observed"),
                                       ("Forecast", "@forecast")]))

    cells = [(x, y) for y in range(1, 5) for x in range(1, 9)]
    load_source = ColumnDataSource(data=dict(
        x=[x for x, _ in cells], y=[y for _, y in cells],
        value=[round((x * 0.73 + y * 0.51) % 5, 2) for x, y in cells],
    ))
    risk_source = ColumnDataSource(data=dict(
        x=[x for x, _ in cells], y=[y for _, y in cells],
        value=[round((x * 0.31 + y * 1.13) % 5, 2) for x, y in cells],
    ))

    def heatmap(title: str, source: ColumnDataSource, name: str, palette: Palette) -> object:
        mapper = LinearColorMapper(name=name, palette=palette, low=0, high=5)
        plot = figure(title=title, width=570, height=300,
                      x_range=(0.5, 8.5), y_range=(0.5, 4.5),
                      x_axis_label="Station", y_axis_label="Shift",
                      tools="pan,wheel_zoom,reset,save")
        plot.rect("x", "y", 0.96, 0.96, source=source,
                  fill_color={"field": "value", "transform": mapper}, line_color=None)
        plot.add_layout(ColorBar(color_mapper=mapper, title=name.replace("-palette", "").title(),
                                 width=12, label_standoff=5), "right")
        plot.add_tools(HoverTool(tooltips=[("Station", "@x"), ("Shift", "@y"),
                                           ("Score", "@value{0.00}")]))
        return plot

    return {
        "trend": trend,
        "bars": bars,
        "load": heatmap("Equipment load", load_source, "load-palette", Viridis5),
        "risk": heatmap("Service risk", risk_source, "risk-palette", RdBu5),
    }


def generate() -> None:
    OUTPUTS.mkdir(exist_ok=True)
    roots = make_plots()
    theme = make_theme()
    host_variables = {
        "surface": "--theme-surface", "text": "--theme-text", "muted-text": "--theme-muted",
        "border": "--theme-border", "grid": "--theme-grid", "accent": "--theme-observed",
        "series-observed": "--theme-observed", "series-forecast": "--theme-forecast",
    }
    fragment = embed(roots, theme=theme, host_theme={"variables": host_variables}).fragment(resources="inline")
    resources = "\n".join(render_resource(asset) for asset in fragment.resources.assets)
    template = Path(__file__).with_suffix(".html").read_text()
    values = {
        "__RESOURCES__": resources,
        "__TREND__": fragment.divs["trend"],
        "__BARS__": fragment.divs["bars"],
        "__LOAD__": fragment.divs["load"],
        "__RISK__": fragment.divs["risk"],
        "__EMBED_SCRIPT__": fragment.script,
    }
    for initial_contrast, filename in [(False, "proto-theme.html"), (True, "proto-theme-contrast.html")]:
        page = template
        for placeholder, value in values.items():
            page = page.replace(placeholder, value)
        page = page.replace("__INITIAL_CONTRAST__", "on" if initial_contrast else "off")
        page = page.replace("__CONTRAST_CHECKED__", "checked" if initial_contrast else "")
        (OUTPUTS / filename).write_text(page)
        print(OUTPUTS / filename)


if __name__ == "__main__":
    generate()
