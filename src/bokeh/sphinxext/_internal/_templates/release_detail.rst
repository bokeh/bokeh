.. include:: releases/{{ version }}.rst

For full details and help with updating, consult the `CHANGELOG`_ and
`Migration Guides`_.

{% if version.split('.')[0]|int >= 1 %}
Documentation for this specific version is located at
`docs.bokeh.org/en/{{ version }}/ <https://docs.bokeh.org/en/{{ version }}/index.html>`_
{% endif %}

{% if has_sri %}
The SRI hashes for version {{ version }} are in
:bokeh-tree:`src/bokeh/_sri/{{ version }}.json`.
{% endif %}
