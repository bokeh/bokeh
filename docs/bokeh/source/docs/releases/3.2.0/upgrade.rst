Changes
~~~~~~~

- Removed support for ``BaseResources``, ``JSResources`` and ``CSSResources`` from resources, embedding and bundling APIs. Bokeh did not include separate CSS resources since version 2.0. If you still rely on embedding with separate JS and CSS resources, consider including CSS via custom extensions' ``__css__`` property or custom templates. See PR `#13041 <https://github.com/bokeh/bokeh/pull/13041>`__ for details.

- ``TickLabelOrientation`` enum was renamed to ``LabelOrientation``. See PR `#13044 <https://github.com/bokeh/bokeh/pull/13044>`__ for details.
