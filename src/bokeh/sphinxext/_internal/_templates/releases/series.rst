{% from "releases/macros.rst" import heading %}
.. _{{ anchor_prefix }}series-{{ slug }}:

{{ heading("Bokeh " ~ series, "-") }}

{% if guide_url %}
[`Migration guide <{{ guide_url }}>`__]
{% endif %}

{{ releases|join("\n\n") }}
