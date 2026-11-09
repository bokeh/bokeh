Deprecations
~~~~~~~~~~~~

- ``ActionItem`` and ``CheckableItem`` are now combined into ``MenuItem``.
- Use ``FloatSpec()`` instead of ``NumberSpec(accept_datetime=False, accept_timedelta=False)``.

Changes
~~~~~~~

- Changed the type of ``TemplateView.action_views`` from ``ViewStorage<Action>``\ to ``ViewOf<Action>[]``.
