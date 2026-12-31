from pathlib import Path

from bokeh.embed import embed
from bokeh.plotting import figure

plot = figure(title="Readings")
plot.line([1, 2, 3], [1, 4, 2])
result = embed({"chart": plot})
page = result.page(resources="inline", title="Readings")
Path("embed_page.html").write_text(page, encoding="utf-8")
