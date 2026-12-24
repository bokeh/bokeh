Update custom child-view enumeration
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#14697 <https://github.com/bokeh/bokeh/pull/14697>`__

Custom BokehJS views should replace overrides of the deprecated ``children()``
generator with ``children_views()``, which returns an array. Include inherited
children when adding the views owned by your extension. The inherited
``children()`` method delegates to ``children_views()`` for compatibility.

Before:

.. code-block:: typescript

    override *children() {
      yield* super.children()
      yield this.child_view
    }

After:

.. code-block:: typescript

    override children_views() {
      return [...super.children_views(), this.child_view]
    }

Restore linked layouts across tabs when needed
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#14823 <https://github.com/bokeh/bokeh/pull/14823>`__

Layouts in different ``Tabs`` panels are no longer linked by default. If your
application relies on aligned plot axes across tabs, set ``link_layouts=True``
on the ``Tabs`` model. Leave it false to avoid the cost of linking complex panels.

.. code-block:: python

    tabs = Tabs(tabs=panels, link_layouts=True)

Declare pandas explicitly when your application uses it
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#14686 <https://github.com/bokeh/bokeh/pull/14686>`__

Installing Bokeh no longer installs pandas as a required dependency. If your
application imports pandas or passes pandas objects to Bokeh, add ``pandas`` to
its own dependency specification. Bokeh continues to support pandas inputs when
pandas is installed. Applications that do not use pandas need no change.
