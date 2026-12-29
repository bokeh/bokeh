Update custom view-manager access
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#13351 <https://github.com/bokeh/bokeh/pull/13351>`__

BokehJS ``ViewManager.roots`` now returns an array rather than a mutable set.
Custom extensions must use the manager's ``add()`` and ``delete()`` methods to
change its roots. Mutating the returned array does not update the manager.
Replace ``manager.roots.size`` with ``manager.roots.length`` when counting roots.
Existing ``for ... of`` loops over roots continue to work.

Before:

.. code-block:: typescript

    manager.roots.add(view)
    manager.roots.delete(view)

After:

.. code-block:: typescript

    manager.add(view)
    manager.delete(view)

Review custom tooltip positioning and arrow styles
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#13355 <https://github.com/bokeh/bokeh/pull/13355>`__

Custom extensions that position ``Tooltip`` elements must account for their
change from absolute to fixed positioning. Use viewport coordinates when setting
fixed-position offsets rather than coordinates relative to a containing plot.
The built-in tooltip view handles this positioning automatically.

Custom styles that draw arrows using ``.bk-tooltip-content::before`` must target
the separate ``.bk-arrow`` element instead. Review arrow visibility rules too:
the tooltip host now uses ``.bk-show-arrow``. These selectors belong inside the
tooltip's shadow root, for example in its ``stylesheets`` property.
