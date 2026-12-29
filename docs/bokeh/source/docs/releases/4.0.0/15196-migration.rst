Update custom child-view overrides
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Custom BokehJS views must implement the protected ``_children_views()`` method
instead of overriding ``children_views()``. Return an array containing inherited
and owned child views. Optional child views may be ``null`` or ``undefined``.
The public ``children_views()`` method filters these absent values automatically.

Before:

.. code-block:: typescript

    override children_views() {
      return [...super.children_views(), this.child_view]
    }

After:

.. code-block:: typescript

    protected override _children_views() {
      return [...super._children_views(), this.child_view]
    }

Replace remaining calls to the removed ``children()`` generator with
``children_views()``. Iterate over the returned array directly.
