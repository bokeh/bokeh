{% from "releases/macros.rst" import heading %}
.. _{{ anchor_prefix }}release-{{ item.slug }}:

{{ heading(version, "~" if grouped else "-") }}
{% if summary %}
{{ summary }}
{% endif %}
{% if additional %}
Additional changes:
{% endif %}
{% for title, bullets in groups if bullets %}
{% if title %}
.. rubric:: {{ title }}
{% endif %}
{{ bullets|join("\n\n") }}
{% endfor %}
For the full list of changes, consult the `CHANGELOG`_.
{% if item.version.major >= 1 %}

`Documentation for Bokeh {{ version }} <https://docs.bokeh.org/en/{{ version }}/index.html>`__
{% endif %}
{% if sri_url %}

`SRI hashes (JSON) <{{ sri_url }}>`__
{% endif %}
