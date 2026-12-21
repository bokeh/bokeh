from pathlib import Path

from bokeh.embed import embed
from bokeh.plotting import figure

observed = figure(width=360, height=240)
observed.scatter([1, 2, 3], [1, 4, 2], size=12)
predicted = figure(width=360, height=240, x_range=observed.x_range, y_range=observed.y_range)
predicted.line([1, 2, 3], [2, 3, 2], line_width=3)

template = """
{% block contents %}
<h2>Observations</h2>
{{ roots.observed.html }}
<h2>Forecast</h2>
{{ roots.predicted.html }}
{% endblock %}
"""

result = embed({"observed": observed, "predicted": predicted}, theme="light_minimal")
page = result.page(resources="inline", title="Comparison", template=template)
Path("embed_page_template.html").write_text(page, encoding="utf-8")
