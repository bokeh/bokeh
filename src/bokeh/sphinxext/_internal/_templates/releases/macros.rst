{% macro heading(title, adornment) -%}
{{ title }}
{{ adornment * title|length }}
{%- endmacro %}
{% macro tree(entries, hidden=false) -%}
.. toctree::
   :maxdepth: 2{% if hidden %}
   :hidden:{% endif %}

{% for entry in entries %}   {{ entry }}
{% endfor %}
{%- endmacro %}
