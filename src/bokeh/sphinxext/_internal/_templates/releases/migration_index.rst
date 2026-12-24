{% from "releases/macros.rst" import heading, tree %}
{{ heading("Migration guide", "=") }}

Choose the versions between your installed version and your target version.
Follow their guides from oldest to newest. Only versions with migration
instructions are listed.
{% if entries %}

.. list-table::
   :header-rows: 1
   :widths: 20 80

   * - Release family
     - Upgrade to
{% for major, series in groups.items()|sort(reverse=true) %}
   * - Bokeh {{ major }}.x
     - {% for version in series %}:doc:`{{ version }} <{{ version }}/index>`{% if not loop.last %}, {% endif %}{% endfor %}
{% endfor %}

{{ tree(entries, hidden=true) }}
{% endif %}
