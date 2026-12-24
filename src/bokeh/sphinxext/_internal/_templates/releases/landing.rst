{% from "releases/macros.rst" import tree %}
{{ sections|join("\n\n") }}
{% if aliases %}

.. raw:: html

   <div hidden>
{% for item in aliases %}
   <a id="release-{{ item.slug }}" data-release-redirect href="releases/{{ item.version.major }}/index.html#release-{{ item.slug }}">{{ item.version }}</a>
{% endfor %}
   </div>
{% endif %}

{{ tree(entries, hidden=true) }}
