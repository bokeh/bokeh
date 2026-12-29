{% from "releases/macros.rst" import heading %}
{{ heading("Bokeh " ~ major ~ ".x releases", "=") }}

{{ sections|join("\n\n") }}
