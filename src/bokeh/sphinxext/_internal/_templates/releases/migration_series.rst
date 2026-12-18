{% from "releases/macros.rst" import heading %}
{{ heading("Upgrade to Bokeh " ~ series, "=") }}
{% for entry in releases %}

.. _migration-{{ entry.item.slug }}:

{{ heading(entry.item.version|string, "-") }}
{% if entry.upgrade %}

{{ entry.upgrade }}
{% endif %}
{% for key, recipe, references in entry.recipes %}

.. _migration-{{ entry.item.slug }}-{{ key }}:

{% set lines = recipe.splitlines() %}
{{ lines[:2]|join("\n") }}
{% if references %}

References: {% for url, number in references.items() %}`#{{ number }} <{{ url }}>`__{% if not loop.last %}, {% endif %}{% endfor %}
{% endif %}
{{ lines[2:]|join("\n") }}
{% endfor %}
{% endfor %}
