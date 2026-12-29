Discourse Site
~~~~~~~~~~~~~~

The Google Groups mailing list has been retired. In its place, there is now a Discourse site for community discussions. All of the old content from the mailing list has been imported into the Discourse, and is searchable.

Callback Policy
~~~~~~~~~~~~~~~

Sliders add a value_throttled property that is updated (and triggers JS and Python callbacks) only according to the callback_policy:

.. code:: python

   slider.callback_policy = "mouseup"

   # both of these will respect the callback policy now
   slider.js_on_change('value_throttled', ...)
   slider.on_change('value_throttled', ...)

The callbacks above will only execute when the user releases the mouse after adjusting a slider.

Note that the value property can also still be used to trigger callbacks —they will execute unconditionally on every movement.

The old-style callback property still works for JS callbacks, but will be removed in Bokeh 2.0 in the near future. The general ``js_on_change`` and ``on_change`` methods should be used going forward.

Stacked Areas and Lines
~~~~~~~~~~~~~~~~~~~~~~~

New ``varea`` and ``harea`` methods add support for single directed areas (filled regions between two series that share a common index). Also added:

- ``varea_stack`` and ``harea_stack`` for stacking directed areas,
- ``vline_stack`` and ``hline_stack`` for stacking lines.

For example:

.. code:: python

   colnames = ['y0', 'y1', 'y2', 'y3', 'y4', 'y5', 'y6']

   p.varea_stack(colnames, x='index', color=colors, source=df,
               legend=[value(x) for x in colnames])

   p.vline_stack(colnames, x='index', color="black", source=df)

Legend Titles
~~~~~~~~~~~~~

Legends now support displaying a title:

.. code:: python

   p.legend.title = "Things"
