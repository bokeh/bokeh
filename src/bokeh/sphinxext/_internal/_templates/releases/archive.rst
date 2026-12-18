{% from "releases/macros.rst" import heading %}
{{ heading("All Bokeh releases", "=") }}

{{ releases|join("\n\n") }}
