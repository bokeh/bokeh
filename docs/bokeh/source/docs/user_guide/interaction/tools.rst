.. _ug_interaction_tools:

Plot tools
==========

Bokeh comes with a number of interactive tools that you can use to report
information, to change plot parameters such as zoom level or range extents,
or to add, edit, or delete glyphs. Tools can be grouped into four basic
categories:

Gestures
    These tools respond to single gestures, such as a pan movement.
    The types of gesture tools are:

    - :ref:`ug_interaction_tools_pandrag`

      - |box_select_icon| :ref:`BoxSelectTool <ug_interaction_tools_box_select_tool>`
      - |auto_box_zoom_icon| :ref:`BoxZoomTool <ug_interaction_tools_box_zoom_tool>`
      - |lasso_select_icon| :ref:`LassoSelectTool <ug_interaction_tools_lasso_select_tool>`
      - |pan_icon| :ref:`PanTool <ug_interaction_tools_pan_tool>`

    - :ref:`ug_interaction_tools_clicktap`

      - |poly_select_icon| :ref:`PolySelectTool <ug_interaction_tools_poly_select_tool>`
      - |tap_icon| :ref:`TapTool <ug_interaction_tools_tap_tool>`

    - :ref:`ug_interaction_tools_scrollpinch`

      - |wheel_zoom_icon| :ref:`WheelZoomTool <ug_interaction_tools_wheel_zoom_tool>`
      - |wheel_pan_icon| :ref:`WheelPanTool <ug_interaction_tools_wheel_pan_tool>`

    For each type of gesture, only one tool can be active at any given time.
    The active tool is highlighted on the toolbar next to the
    tool icon.

:ref:`ug_interaction_tools_actions`
    These are immediate or modal operations that are only activated when their
    button in the toolbar is pressed, such as the ``ResetTool`` or
    ``ExamineTool``.

    - |pan_left_icon| :ref:`ClickPanTool <ug_interaction_tools_click_pan_tool>`
    - |copy_icon| :ref:`CopyTool <ug_interaction_tools_copy_tool>`
    - |settings_icon| :ref:`ExamineTool <ug_interaction_tools_examine_tool>`
    - |fullscreen_icon| :ref:`FullscreenTool <ug_interaction_tools_fullscreen_tool>`
    - |help_icon| :ref:`HelpTool <ug_interaction_tools_help_tool>`
    - |undo_icon| :ref:`UndoTool <ug_interaction_tools_undo_tool>`
    - |redo_icon| :ref:`RedoTool <ug_interaction_tools_redo_tool>`
    - |reset_icon| :ref:`ResetTool <ug_interaction_tools_reset_tool>`
    - |save_icon| :ref:`SaveTool <ug_interaction_tools_save_tool>`
    - |zoom_in_icon| :ref:`ZoomInTool <ug_interaction_tools_zoom_in_tool>`
    - |zoom_out_icon| :ref:`ZoomOutTool <ug_interaction_tools_zoom_out_tool>`

:ref:`ug_interaction_tools_inspectors`
    These are passive tools that report information or annotate plots in some
    way, such as the ``HoverTool`` or ``CrosshairTool``.

    - |crosshair_icon| :ref:`CrosshairTool <ug_interaction_tools_crosshair_tool>`
    - |loupe_icon| :ref:`LoupeTool <ug_interaction_tools_loupe_tool>`
    - |hover_icon| :ref:`HoverTool <ug_interaction_tools_hover_tool>`

:ref:`ug_interaction_tools_edit`
    These are sophisticated multi-gesture tools that can add, delete, or modify
    glyphs on a plot. Since they may respond to several gestures at once, an
    edit tool when activated will potentially deactivate multiple single-gesture tools.

    - |box_edit_icon| :ref:`BoxEditTool <ug_interaction_tools_box_edit_tool>`
    - |freehand_draw_icon| :ref:`FreehandDrawTool <ug_interaction_tools_freehand_draw_tool>`
    - |point_draw_icon| :ref:`PointDrawTool <ug_interaction_tools_point_draw_tool>`
    - |poly_draw_icon| :ref:`PolyDrawTool <ug_interaction_tools_poly_draw_tool>`
    - |poly_edit_icon| :ref:`PolyEditTool <ug_interaction_tools_poly_edit_tool>`

This page describes each tool in two parts: **Interaction** explains how to
interact with the tool in a plot, and **Configuration** explains how to add and
configure the tool in your own plots. It also describes how the toolbar may be
configured.

.. _ug_interaction_tools_toolbar:

Positioning the toolbar
-----------------------

By default, Bokeh plots come with a toolbar to the right of the plot (grid
plots place a shared toolbar above the grid). You can change the location of
the toolbar or remove it.

You can specify the toolbar location by passing the ``toolbar_location``
parameter to the |figure| function. Valid values are:

* ``"above"``
* ``"below"``
* ``"left"``
* ``"right"``

If you would like to hide the toolbar entirely, pass ``None``. Note that this
only hides the toolbar. The plot's tools remain present, so you can still, for
example, pan and zoom with the mouse. To create a plot without any tools, see
:ref:`ug_interaction_tools_no_tools`.

The code below positions the toolbar below the plot. Try
running the code and changing the ``toolbar_location`` value.

.. bokeh-plot:: __REPO__/examples/interaction/tools/position_toolbar_clash.py
    :source-position: above

Note that the toolbar position clashes with the default axes. In this case,
setting the ``toolbar_sticky`` option to ``False`` will move the toolbar
outside of the area where the axis is drawn.

.. bokeh-plot:: __REPO__/examples/interaction/tools/position_toolbar.py
    :source-position: above

.. _ug_interaction_tools_specifying_tools:

Specifying tools
----------------

By default, |figure| adds the ``pan``, ``wheel_zoom``, ``auto_box_zoom``,
``save``, ``reset``, and ``help`` tools. The section for each tool below gives
its names.

At the lowest |bokeh.models| level, you can add tools to a ``Plot`` by
passing instances of ``Tool`` objects to the ``add_tools()`` method:

.. code-block:: python

    from bokeh.models import LassoSelectTool, WheelZoomTool, XYPlot

    plot = XYPlot()
    plot.add_tools(LassoSelectTool())

    wheel = WheelZoomTool()
    plot.add_tools(wheel)

This way of adding tools works with any Bokeh ``Plot`` or ``Plot`` subclass,
such as ``figure``.

You can specify tools by passing the ``tools`` parameter to the |figure|
function. The tools parameter accepts a list of tool objects, for example:

.. code-block:: python

    from bokeh.models import BoxZoomTool, ResetTool
    from bokeh.plotting import figure

    plot = figure(tools=[BoxZoomTool(), ResetTool()])

You can also add multiple tools with a comma-separated string
containing tool shortcut names:

.. code-block:: python

    from bokeh.plotting import figure

    plot = figure(tools="pan,wheel_zoom,box_zoom,reset")

This method does not allow setting properties of the tools.

Remove tools by passing a tool object to the ``remove_tools()`` method of a plot.

.. code-block:: python

    from bokeh.models import BoxSelectTool, WheelZoomTool
    from bokeh.plotting import figure

    tools = box, wheel = BoxSelectTool(dimensions="width"), WheelZoomTool()
    plot = figure(tools=tools)

    plot.remove_tools(box)

.. _ug_interaction_tools_no_tools:

Plots without tools
~~~~~~~~~~~~~~~~~~~

To create a static plot that doesn't respond to any gestures, pass
``tools=None`` to the |figure| function:

.. code-block:: python

    from bokeh.plotting import figure

    plot = figure(tools=None)

This creates a plot without any tools and also hides the toolbar. It is a
shorthand for ``figure(tools=[], toolbar_location=None)``. If you pass
``toolbar_location`` explicitly, your value is used instead.

Passing ``tools=[]`` alone also creates a plot without any tools, but keeps the
toolbar, which then shows only the Bokeh logo.

.. _ug_interaction_tools_customize_tools_icon:

Customizing tools label, tooltip and icon
-----------------------------------------

You can change the name of a :ref:`bokeh.models.tools` by passing it to the
``label`` keyword. The label is displayed in the user interface, e.g. in a
plot's context menu, in place of the tool's default name (e.g. "Pan" for
``PanTool``).

.. code-block:: python

    plot.add_tools(PanTool(label="Drag"), CustomAction(label="My action"))

You can change the :ref:`bokeh.models.tools` tooltip by passing it to
the ``description`` keyword using the ``add_tools()`` method of a plot or any
of its instances like |figure|.

.. code-block:: python

    plot.add_tools(BoxSelectTool(description="My tool"))

If ``description`` is not set, then the tooltip is generated from the tool's
label, or from its default name if no label is set. For example, the tooltip
of ``PanTool(label="Drag", dimensions="width")`` is "Drag (x-axis)".

It's also possible to change a tool icon using the ``icon`` keyword.

You can pass:

1. A well-known icon name

   .. code-block:: python

       plot.add_tools(BoxSelectTool(icon="box_zoom"))

2. A CSS selector

   .. code-block:: python

       plot.add_tools(BoxSelectTool(icon=".my-icon-class"))

3. An image path

   .. code-block:: python

       plot.add_tools(BoxSelectTool(icon="path/to/icon"))

.. _ug_interaction_tools_setting_active_tools:

Setting the active tools
------------------------

Bokeh toolbars can have at most one active tool from each kind of gesture
(drag, scroll, tap).

However, it is possible to exert control over which tool is active. At the
lowest |bokeh.models| level, you can do this by using the ``active_drag``,
``active_inspect``, ``active_scroll``, and ``active_tap`` properties of
``Toolbar``. These properties can take the following values:

* ``None`` --- there is no active tool of this kind
* ``"auto"`` --- Bokeh chooses a tool of this kind to be active (possibly none)
* a ``Tool`` instance --- Bokeh sets the given tool to be the active tool

Additionally, the ``active_inspect`` tool may accept:

* A sequence of ``Tool`` instances to be set as the active tools

As an example:

.. code-block:: python

    # configure so that no drag tools are active
    plot.toolbar.active_drag = None

    # configure so that Bokeh chooses what (if any) scroll tool is active
    plot.toolbar.active_scroll = "auto"

    # configure so that a specific PolySelect tap tool is active
    plot.toolbar.active_tap = poly_select

    # configure so that a sequence of specific inspect tools are active
    # note: this only works for inspect tools
    plot.toolbar.active_inspect = [hover_tool, crosshair_tool]

The default value for all of these properties is ``"auto"``.

You can specify active tools by passing these properties as keyword
arguments to the |figure| function. It is also possible to pass any one of
the string names:

.. code-block:: python

    # configures the lasso tool to be active
    plot = figure(tools="pan,lasso_select,box_select", active_drag="lasso_select")

.. _ug_interaction_tools_autohide:

Toggling ToolBar autohide
-------------------------

To make your toolbar hide automatically, set the toolbar's
:class:`~bokeh.models.tools.Toolbar.autohide` property to True. When you set
``autohide`` to True, the toolbar is visible only when the mouse is inside the
plot area and is otherwise hidden.

.. bokeh-plot:: __REPO__/examples/interaction/tools/toolbar_autohide.py
    :source-position: above

.. _ug_interaction_tools_overlays:

Styling tool overlays
---------------------

Some Bokeh tools also have configurable visual attributes.

For instance, the various region selection tools and the box zoom tool all have
an ``overlay``. To style their line and fill properties, pass values to the
respective attributes:

.. bokeh-plot:: __REPO__/examples/interaction/tools/tool_overlays.py
    :source-position: above

For more information, see the reference guide's entries for
:class:`BoxSelectTool.overlay <bokeh.models.tools.BoxSelectTool.overlay>`,
:class:`BoxZoomTool.overlay <bokeh.models.tools.BoxZoomTool.overlay>`,
:class:`LassoSelectTool.overlay <bokeh.models.tools.LassoSelectTool.overlay>`,
:class:`PolySelectTool.overlay <bokeh.models.tools.PolySelectTool.overlay>`, and
:class:`RangeTool.overlay <bokeh.models.tools.RangeTool.overlay>`.

.. _ug_interaction_tools_selections:

Working with selections
-----------------------

The selection tools (``BoxSelectTool``, ``LassoSelectTool``, ``PolySelectTool``,
and ``TapTool``) share the same keyboard modifiers. Hold Shift to add to the
current selection, Ctrl to intersect with it, or Shift+Ctrl to subtract from
it. Press the Escape key to clear the selection. The selected data points are
highlighted, and the other data points are dimmed.

The selection tools update the |Selection| object of a glyph's data source.
After a selection is made, the indices of the selected points are available
from its properties. For example:

.. code-block:: python

    source.selected.indices

will hold the selected indices in the common case of a "scatter" type glyph.

.. _ug_interaction_tools_pandrag:

Pan/Drag tools
--------------

You can use these tools by panning (on touch devices) or left-dragging (on
mouse devices). Only one pan/drag tool may be active at a time. Where
applicable, Pan/Drag tools will respect any max and min values set on ranges.

.. _ug_interaction_tools_box_select_tool:

BoxSelectTool
~~~~~~~~~~~~~

* name: ``'box_select'``, ``'xbox_select'``, ``'ybox_select'``
* icon: |box_select_icon|

**Interaction:** Click and drag to draw a box around the area to select. The
data points within the box are selected. The ``xbox_select`` and
``ybox_select`` variations restrict the box to the x or y direction. See
:ref:`ug_interaction_tools_selections` for the keyboard modifiers.

Configuration
'''''''''''''

The box selection tool allows you to define a rectangular selection
by left-dragging a mouse, or dragging a finger across the plot area.
You can configure the box select tool to select across only one dimension by
setting the ``dimensions`` property to ``width`` or ``height`` instead of the
default ``both``. Additionally, there are tool names ``'xbox_select'`` and
``'ybox_select'``, respectively. See :ref:`ug_interaction_tools_selections`
for how to access the selected points.

.. _ug_interaction_tools_box_zoom_tool:

BoxZoomTool
~~~~~~~~~~~

* name: ``'auto_box_zoom'``, ``'box_zoom'``, ``'xbox_zoom'``, ``'ybox_zoom'``
* icon: |auto_box_zoom_icon| (``auto``), |box_zoom_icon| (``both``)

Interaction
'''''''''''

Click and drag to draw a box around the area to zoom in. The plot zooms in to
the area defined by the box. In the default ``auto_box_zoom`` mode, a mostly
horizontal drag zooms only the x direction, a mostly vertical drag zooms only
the y direction, and any other drag zooms both. The ``box_zoom`` variation
always zooms both directions, and ``xbox_zoom`` and ``ybox_zoom`` zoom only
the x or y direction.

Configuration
'''''''''''''

The box zoom tool allows you to define a rectangular region to zoom the
plot bounds to by left-dragging a mouse, or dragging a finger across the
plot area.

The ``dimensions`` property controls which directions are zoomed. It accepts
``width``, ``height``, ``both``, or ``auto``. With ``auto`` (the default, and
the ``'auto_box_zoom'`` tool name used by |figure|'s default tools), the
direction is inferred from the shape of the drag. The tool names
``'box_zoom'``, ``'xbox_zoom'``, and ``'ybox_zoom'`` correspond to ``both``,
``width``, and ``height``, respectively.

.. _ug_interaction_tools_lasso_select_tool:

LassoSelectTool
~~~~~~~~~~~~~~~

* name: ``'lasso_select'``
* icon: |lasso_select_icon|

**Interaction:** Click and drag to draw a lasso around the area to select. The
data points within the lasso are selected. See
:ref:`ug_interaction_tools_selections` for the keyboard modifiers.

**Configuration:** The lasso selection tool allows you to define an arbitrary
region for selection by left-dragging a mouse, or dragging a finger across the
plot area. See :ref:`ug_interaction_tools_selections` for how to access the
selected points.

.. _ug_interaction_tools_pan_tool:

PanTool
~~~~~~~

* name: ``'pan'``, ``'xpan'``, ``'ypan'``,
* icon: |pan_icon|

**Interaction:** Click and drag to pan the plot. The plot moves in the
direction of the drag. The ``xpan`` and ``ypan`` variations restrict panning to
the x or y direction.

Configuration
'''''''''''''

The pan tool allows you to pan the plot by left-dragging a mouse or dragging a
finger across the plot region.

You can configure the pan tool to act only on either the x-axis or
the y-axis by setting the ``dimensions`` property to a list containing ``width``
or ``height``. Additionally, there are tool names ``'xpan'`` and ``'ypan'``,
respectively.

.. _ug_interaction_tools_clicktap:

Click/Tap tools
---------------

Use these tools by tapping (on touch devices) or left-clicking (on
mouse devices). Only one click/tap tool may be active at a time.

.. _ug_interaction_tools_poly_select_tool:

PolySelectTool
~~~~~~~~~~~~~~

* name: ``'poly_select'``
* icon: |poly_select_icon|

**Interaction:** Click (or tap on a touch device) to add each vertex of a
polygon around the area to select. Press Enter (or long-press) to finish the
polygon and select the data points within it. Press the Escape key once to
discard an unfinished polygon, and again to clear the selection. See
:ref:`ug_interaction_tools_selections` for the keyboard modifiers.

**Configuration:** The polygon selection tool allows you to define an arbitrary
polygonal region for selection by left-clicking a mouse, or tapping a finger at
different locations. See :ref:`ug_interaction_tools_selections` for how to
access the selected points.

.. _ug_interaction_tools_tap_tool:

TapTool
~~~~~~~

* name: ``'tap'``, ``'doubletap'``, ``'click'``
* icon: |tap_icon|

Interaction
'''''''''''

Click (or tap on a touch device) on a data point to select it. The
``doubletap`` variation requires a double click (or double tap) instead. Any
actions defined by the plot creator, such as opening a URL, are triggered.

The ``click`` variation inspects data points instead of selecting them. It
triggers the actions defined by the plot creator, but the selection doesn't
change.

See :ref:`ug_interaction_tools_selections` for the keyboard modifiers.

Configuration
'''''''''''''

The tap selection tool allows you to select single points by clicking
the left mouse button, or tapping with a finger. See
:ref:`ug_interaction_tools_selections` for how to access the selected points.

Set the ``gesture`` property to ``"doubletap"`` to trigger the tool with a
double tap instead, or use the ``'doubletap'`` tool name. Set the ``behavior``
property to ``"inspect"`` to inspect data points without changing the
selection, or use the ``'click'`` tool name.

Set a glyph's ``hit_dilation`` to expand point hits by that many screen pixels
without drawing a wider glyph. The default is ``3`` for supported stroked
paths such as ``Arc``, ``Line``, ``MultiLine``, ``Segment``, ``Bezier``, ``Step``,
``HSpan``, and ``VSpan``. The default is ``0`` for markers and circles. For
stroked paths, a pointer hits within ``line_width/2 + hit_dilation`` pixels
of the path centerline. For circles, the hit radius is the screen radius plus
``hit_dilation``. Marker hit squares expand by ``hit_dilation`` on each side.
Setting ``hit_dilation=0`` uses the stroke's half-width alone. Path markings
expand with their path's point hits. ``Geometry`` does not expose a
``hit_dilation`` property for its mixed feature types.

For example:

.. code-block:: python

    from bokeh.plotting import figure, show

    plot = figure(tools="hover,tap")
    plot.scatter(x=[0, 1], y=[0, 1], marker="circle", size=8)
    plot.segment(x0=[0], y0=[0], x1=[1], y1=[1],
                 line_width=1, hit_dilation=6)
    show(plot)

In this example, segment hits extend 6 pixels beyond the stroke while circle
marker hits stay at their usual size. Dilation does not change rendering or
region selection.

.. _ug_interaction_tools_scrollpinch:

Scroll/Pinch tools
------------------

Use these tools by pinching (on touch devices) or scrolling (on
mouse devices). Only one scroll/pinch tool may be active at a time.

.. _ug_interaction_tools_wheel_zoom_tool:

WheelZoomTool
~~~~~~~~~~~~~

* name: ``'wheel_zoom'``, ``'xwheel_zoom'``, ``'ywheel_zoom'``
* icon: |wheel_zoom_icon|

**Interaction:** Scroll with the mouse wheel (or pinch on a touch device) to
zoom in and out of the plot, centered on the mouse cursor position. The
``xwheel_zoom`` and ``ywheel_zoom`` variations restrict zooming to the x or y
direction. If the plot creator requires a modifier key, the plot shows a
message such as "use Ctrl + scroll to zoom".

Configuration
'''''''''''''

You can use the wheel zoom tool to zoom the plot in and out, centering on the current
mouse location. It will respect any min and max values and ranges, preventing
zooming in and out beyond these values.

You can configure the wheel zoom tool to act only on either
the x-axis or the y-axis by setting the ``dimensions`` property to
a list containing ``width`` or ``height``. Additionally, there are tool names
``'xwheel_zoom'`` and ``'ywheel_zoom'``, respectively.

Set the ``modifiers`` property, for example to ``"ctrl"``, to zoom only while
the given modifier keys are pressed.

.. _ug_interaction_tools_wheel_pan_tool:

WheelPanTool
~~~~~~~~~~~~

* name: ``'xwheel_pan'``, ``'ywheel_pan'``
* icon: |wheel_pan_icon|

**Interaction:** Scroll with the mouse wheel to pan the plot horizontally
(``xwheel_pan``) or vertically (``ywheel_pan``). The tool's tooltip in the
toolbar indicates the pan direction.

**Configuration:** The wheel pan tool translates the plot window along a
specified dimension without changing the window's aspect ratio. It will respect
any min and max values and ranges, preventing panning beyond these values.

.. _ug_interaction_tools_actions:

Actions
-------

Actions are operations that are activated only when their button in the toolbar
is tapped or clicked. They are typically modal or immediate-acting.

.. _ug_interaction_tools_click_pan_tool:

ClickPanTool
~~~~~~~~~~~~

* name: ``'pan_left'``, ``'pan_right'``, ``'pan_up'``, ``'pan_down'``
* icon: |pan_left_icon| (``pan_left``)

**Interaction:** Click to move the view by a fixed step in the direction shown
on the tool's icon.

**Configuration:** The click pan tool pans the plot by a fixed amount each time
its button is clicked. Set the ``direction`` property to ``"left"``,
``"right"``, ``"up"``, or ``"down"``, or use the tool names ``'pan_left'``,
``'pan_right'``, ``'pan_up'``, and ``'pan_down'``. The ``factor`` property sets
the step as a percentage of the range (10% by default).

.. _ug_interaction_tools_copy_tool:

CopyTool
~~~~~~~~

* name: ``'copy'``
* icon: |copy_icon|

**Interaction:** Click to copy an image of the plot to the clipboard. You can
then paste the image into other applications. This requires a browser that
supports copying images to the clipboard.

**Configuration:** The copy tool copies an image of the plot to the clipboard.
It depends on the browser, and may not work in some browsers or may require the
web page to be granted additional permissions.

.. _ug_interaction_tools_examine_tool:

ExamineTool
~~~~~~~~~~~

* name: ``'examine'``
* icon: |settings_icon|

**Interaction:** Click to open a dialog with all the objects that are part of
the plot and their property values. Type in the text fields to filter the
objects and properties.

Configuration
'''''''''''''

The examine tool displays a modal dialog that affords a view of all the current
property values for every object that is part of the plot.

.. note::
    In the future, the ``ExamineTool`` will be activated via a context menu and
    be available for all objects, not only plots.

.. _ug_interaction_tools_fullscreen_tool:

FullscreenTool
~~~~~~~~~~~~~~

* name: ``'fullscreen'``
* icon: |fullscreen_icon|

**Interaction:** Click to expand the plot to fill the screen. Click the tool
again (or press the Escape key) to exit fullscreen mode.

**Configuration:** The fullscreen tool toggles the element that owns the
toolbar, usually the plot, in and out of fullscreen mode. The tool has no
tool-specific properties.

.. _ug_interaction_tools_help_tool:

HelpTool
~~~~~~~~

* name: ``'help'``
* icon: |help_icon|

**Interaction:** Click to open this page, or another page chosen by the plot
creator, in a new browser tab.

**Configuration:** The help tool opens a help page when clicked. Set the
``redirect`` property to the URL of the page to open, and the ``description``
property to change the tool's tooltip.

.. _ug_interaction_tools_undo_tool:

UndoTool
~~~~~~~~

* name: ``'undo'``
* icon: |undo_icon|

**Interaction:** Click to undo the last action, such as a zoom or a selection.
The tool is disabled when there is nothing to undo.

**Configuration:** The undo tool restores the previous state of the plot.

.. _ug_interaction_tools_redo_tool:

RedoTool
~~~~~~~~

* name: ``'redo'``
* icon: |redo_icon|

**Interaction:** Click to reapply the last action that you undid with the undo
tool. The tool is disabled when there is nothing to redo.

**Configuration:** The redo tool reverses the last action performed by the undo
tool.

.. _ug_interaction_tools_reset_tool:

ResetTool
~~~~~~~~~

* name: ``'reset'``
* icon: |reset_icon|

**Interaction:** Click to return the plot to its initial view. Any zoom, pan,
and selection is removed, and the undo history is cleared.

**Configuration:** The reset tool restores the plot ranges to their original
values, clears any selections, and clears the undo history. Set the plot's
``reset_policy`` to ``"event_only"`` to only emit a ``Reset`` event instead.

.. _ug_interaction_tools_save_tool:

SaveTool
~~~~~~~~

* name: ``'save'``
* icon: |save_icon|

**Interaction:** Click to save the plot as an image (usually PNG). If the plot
creator hasn't set a file name, you're asked to enter one. The tool's menu also
has options to copy the image to the clipboard or open it in a new browser tab.

Configuration
'''''''''''''

The save tool allows you to save an image of the plot. By default, you will be
prompted for a filename. Alternatively, you can create an instance of the tool
yourself and provide a filename:

.. code-block:: python

    SaveTool(filename='custom_filename') # extension not needed

Either way, the file will then be downloaded directly or a modal dialog will open
depending on your browser.

.. _ug_interaction_tools_zoom_in_tool:

ZoomInTool
~~~~~~~~~~

* name: ``'zoom_in'``, ``'xzoom_in'``, ``'yzoom_in'``
* icon: |zoom_in_icon|

**Interaction:** Click to zoom in by one step, centered on the center of the
plot. The ``xzoom_in`` and ``yzoom_in`` variations zoom in only in the x or y
direction.

Configuration
'''''''''''''

The zoom-in tool increases the zoom of the plot by ``factor`` (10% by default).
It will respect any min and max values and ranges, preventing zooming in and out
beyond these.

You can configure the zoom-in tool to act only on either
the x-axis or the y-axis by setting the ``dimensions`` property to
a list containing ``width`` or ``height``. Additionally, there are tool names
``'xzoom_in'`` and ``'yzoom_in'``, respectively.

.. _ug_interaction_tools_zoom_out_tool:

ZoomOutTool
~~~~~~~~~~~

* name: ``'zoom_out'``, ``'xzoom_out'``, ``'yzoom_out'``
* icon: |zoom_out_icon|

**Interaction:** Click to zoom out by one step, centered on the center of the
plot. The ``xzoom_out`` and ``yzoom_out`` variations zoom out only in the x or
y direction.

Configuration
'''''''''''''

The zoom-out tool decreases the zoom level of the plot by ``factor`` (10% by
default). It will respect any min and max values and ranges, preventing zooming
in and out beyond these values.

You can configure the zoom-out tool to act only on either
the x-axis or the y-axis by setting the ``dimensions`` property to
a list containing ``width`` or ``height``. Additionally, there are tool names
``'xzoom_out'`` and ``'yzoom_out'``, respectively.

.. _ug_interaction_tools_inspectors:

Inspectors
----------

Inspectors are passive tools that annotate or report information about
the plot based on the current cursor position. Multiple inspectors may be
active at any given time. Inspectors are active by default. Click an
inspector's button in the toolbar to turn it off or back on. Use the toolbar's
``active_inspect`` property to control which inspectors are initially active
(see :ref:`ug_interaction_tools_setting_active_tools`).

.. _ug_interaction_tools_crosshair_tool:

CrosshairTool
~~~~~~~~~~~~~

* name: ``'crosshair'``, ``'xcrosshair'``, ``'ycrosshair'``
* icon: |crosshair_icon|

**Interaction:** Move the mouse over the plot to show horizontal and vertical
lines that follow the mouse cursor. Use them to read the x and y coordinates of
the cursor. The ``xcrosshair`` and ``ycrosshair`` variations show only one of
the two lines.

**Configuration:** The crosshair tool draws a crosshair annotation over the
plot, centered on the current mouse position. You can configure the crosshair
tool dimensions by setting the ``dimensions`` property to ``width``,
``height``, or ``both``. Additionally, there are tool names ``'xcrosshair'``
and ``'ycrosshair'``, respectively.

.. _ug_interaction_tools_loupe_tool:

LoupeTool
~~~~~~~~~

* name: ``'loupe'``
* icon: |loupe_icon|

Interaction
'''''''''''

Move the pointer over the plot to magnify the area under it, without changing
the plot ranges. The ring at the center of the lens marks the point under the
pointer. The lens disappears when the pointer leaves the frame or you turn off
the tool.

By default, the lens follows the pointer. Near an edge or corner, the lens
shifts inward and shades the area outside the frame. In the plot's context
menu, open **Loupe** to choose **Follow pointer** or one of nine fixed
positions. You can also press and hold the Loupe button in the toolbar to
choose a position. The dot in each icon shows where the lens will appear.

Hover tooltips and crosshair lines follow the original pointer position.
The lens covers plot overlays, including crosshair lines and selection
outlines, wherever they overlap it. To keep a selection outline visible
near the pointer, move the lens to a fixed position such as the top right.

Configuration
'''''''''''''

Use ``tools="loupe"`` to add the tool. The ``size`` property sets the lens
diameter in CSS pixels (default 160) and ``magnification`` sets the scale
factor (default 3). The lens shrinks to fit small frames. Move the pointer
along the curves to see the individual points.

.. bokeh-plot:: __REPO__/examples/interaction/tools/loupe_basic.py
    :source-position: above

By default, ``location="auto"`` makes the lens follow the pointer. To keep the
lens in one place while inspecting different points, set ``location`` to one
of the :data:`~bokeh.core.enums.Anchor` names, such as ``"top_right"``,
``"left"``, or ``"center"``.

The loupe magnifies the rendered plot, including marker sizes and line
widths. Overlapping marks stay overlapped. With Canvas or WebGL, edges
can look blurry at high magnification. Use ``output_backend="svg"``
to keep vector glyphs sharp.

The lens uses the theme background behind transparent areas of the plot.
It cannot show content drawn separately behind the plot, such as the
Google Maps background in a :class:`~bokeh.models.GMapPlot`.

In the :ref:`galaxy example <example_loupe_interaction/tools>`, look for
a tiny blue companion beside each golden star.
Hover over either star to see the name of the pair. Change **Lens position**
from **Top right** to **Follow pointer** to compare the two modes.

.. bokeh-plot:: __REPO__/examples/interaction/tools/loupe.py
    :source-position: none

.. _ug_interaction_tools_hover_tool:

HoverTool
~~~~~~~~~

* name: ``'hover'``
* icon: |hover_icon|

**Interaction:** Move the mouse over data points to show a tooltip. The tooltip
shows information about the data point under the mouse cursor, such as its
coordinates and any additional information defined by the plot creator.

Configuration
'''''''''''''

The hover tool is a passive inspector tool. It defaults to be on at all times,
but readers can toggle it by clicking its button in the toolbar.

.. _ug_interaction_tools_basic_tooltips:

Basic Tooltips
""""""""""""""

By default, the hover tool generates a "tabular" tooltip where each row
contains a label and its associated value. The labels and values are supplied
as a list of *(label, value)* tuples. For instance, the tooltip below on the
left was created with the accompanying ``tooltips`` definition on the right.

.. this kind of sucks but gets the job done (aligns hover basic image vertically)

.. raw:: html

    <style>
        div.valign-center > table > tbody { vertical-align: middle !important; }
    </style>

.. container:: valign_center

    +--------------------+-----------------------------------------------------------+
    |                    |::                                                         |
    |                    |                                                           |
    |                    |    hover.tooltips = [                                     |
    |                    |        ("index", "$index"),                               |
    |                    |        ("(x,y)", "($x, $y)"),                             |
    |   |hover_basic|    |        ("radius", "@radius"),                             |
    |                    |        ("fill color", "$color[hex, swatch]:fill_color"),  |
    |                    |        ("fill color", "$color[hex]:fill_color"),          |
    |                    |        ("fill color", "$color:fill_color"),               |
    |                    |        ("fill color", "$swatch:fill_color"),              |
    |                    |        ("foo", "@foo"),                                   |
    |                    |        ("bar", "@bar"),                                   |
    |                    |    ]                                                      |
    +--------------------+-----------------------------------------------------------+

Field names that begin with ``$`` are "special fields". These often correspond
to values that are part of the plot, such as the coordinates of the mouse
in data or screen space. These special fields are listed here:

``$index``
    index of selected point in the data source
``$glyph_view``
    a reference to the glyph view for the glyph that was hit
``$name``
    value of the ``name`` property of the hovered glyph renderer
``$x``
    x-coordinate under the cursor in data space
``$y``
    y-coordinate under the cursor in data space
``$sx``
    x-coordinate under the cursor in screen (canvas) space
``$sy``
    y-coordinate under the cursor in screen (canvas) space
``$snap_x``
    x-coordinate where the tooltip is anchored in data space
``$snap_y``
    y-coordinate where the tooltip is anchored in data space
``$snap_sx``
    x-coordinate where the tooltip is anchored in screen (canvas) space
``$snap_sy``
    y-coordinate where the tooltip is anchored in screen (canvas) space
``$color``
    colors from a data source, with the syntax: ``$color[options]:field_name``.
    The available options are: ``hex`` (to display the color as a hex value),
    ``swatch`` (color data from data source displayed as a small color box).
``$swatch``
    color data from data source displayed as a small color box.

Additionally, certain glyphs may report additional data that is specific to
that glyph

``$indices``
    indices of all the selected points in the data source
``$segment_index``
    segment index of a selected sub-line (multi-line glyphs only)
``$image_index``
    pixel index into an image array (image glyphs only)

Field names that begin with ``@`` are associated with columns in a
``ColumnDataSource``. For instance, the field name ``"@price"`` will display
values from the ``"price"`` column whenever a hover is triggered. If the hover
is for the 17th glyph instance, then the hover tooltip will display the 17th price value.

For a multidimensional NumPy array column, the value is the complete row along
the first axis. For example, hovering over the second point with a column
``np.array([[0, 1, 2], [0, 2, 3]])`` displays ``0,2,3`` with the default formatter.
Column values in DOM templates and ``OpenURL`` placeholders follow the same rule.

Large arrays in tooltips show a preview of up to 10 entries or 200 characters,
with ellipses marking omitted values and a label giving the outer array length.
Nested arrays retain their brackets. Filters and custom formatters still receive
the complete value. Explicit formats, including ``{safe}``, retain their normal
output.

Note that if a column name contains spaces, it must be surrounded by
curly braces. For example, configuring ``@{adjusted close}`` will display values
from a column named ``"adjusted close"``.

Sometimes, especially with stacked charts, it is desirable to allow the
name of the column to be specified indirectly. In this case, use the field name
``@$name`` to look up the ``name`` field on the hovered glyph renderer, and use
that value as the column name. For instance, if you hover with the name
``"US East"``, then ``@$name`` is equivalent to ``@{US East}``.

Here is a complete example of how to configure and use the hover tool by setting
the ``tooltips`` argument to ``figure``:

.. bokeh-plot:: __REPO__/examples/interaction/tools/hover_tooltips.py
    :source-position: above

Hit-Testing behavior
""""""""""""""""""""

The hover tool displays tooltips associated with individual glyphs. You can configure
these tooltips to activate in different ways with a ``mode`` property:

:``"mouse"``:
    only when the mouse is directly over a glyph

:``"vline"``:
    whenever a vertical line from the mouse position intersects a glyph

:``"hline"``:
    whenever a horizontal line from the mouse position intersects a glyph

The default configuration is ``mode = "mouse"``. See this in the
:ref:`ug_interaction_tools_basic_tooltips` example above. The example below in
:ref:`ug_interaction_tools_formatting_tooltip_fields` demonstrates ``mode = "vline"``.

.. _ug_interaction_tools_formatting_tooltip_fields:

Formatting tooltip fields
"""""""""""""""""""""""""

By default, values for fields (``@foo``, for example) are displayed in a basic numeric
format. To control the formatting of values, you can modify fields by appending
a specified format to the end in curly braces. Some examples are below.

.. code-block:: python

    "@foo{0,0.000}"    # formats 10000.1234 as: 10,000.123

    "@foo{(.00)}"      # formats -10000.1234 as: (10000.123)

    "@foo{($ 0.00 a)}" # formats 1230974 as: $ 1.23 m

The examples above all use the default formatting scheme. There are
other formatting schemes you can specify:

:``"numeral"``:
    Provides a wide variety of formats for numbers, currency, bytes, times,
    and percentages. The full set of formats can be found in the
    |NumeralTickFormatter| reference documentation.

:``"datetime"``:
    Provides formats for date and time values. The full set of formats is
    listed in the |DatetimeTickFormatter| reference documentation.

:``"printf"``:
    Provides formats similar to C-style "printf" type specifiers. See the
    |PrintfTickFormatter| reference documentation for complete details.

You can add these by configuring the ``formatters`` property of a hover
tool. This property maps tooltip variables to format schemes. For example, to
use the ``"datetime"`` scheme for formatting a column ``"@{close date}"``,
set the value:

.. code-block:: python

    hover_tool.formatters = { "@{close date}": "datetime"}

You can also supply formatters for "special variables" such as ``"$x"``:

.. code-block:: python

    hover_tool.formatters = { "$x": "datetime"}

If a formatter is not specified for a column name, the default ``"numeral"``
formatter is assumed.

Note that format specifications are also compatible with column names that
have spaces. For example, ``@{adjusted close}{($ 0.00 a)}`` applies a format
to a column named "adjusted close".

The example code below configures a ``HoverTool`` with different formatters
for different fields:

.. code-block:: python

    HoverTool(
        tooltips=[
            ( 'date',   '@date{%F}'            ),
            ( 'close',  '$@{adj close}{%0.2f}' ), # use @{ } for field names with spaces
            ( 'volume', '@volume{0.00 a}'      ),
        ],

        formatters={
            '@date'        : 'datetime', # use 'datetime' formatter for '@date' field
            '@{adj close}' : 'printf',   # use 'printf' formatter for '@{adj close}' field
                                         # use default 'numeral' formatter for other fields
        },

        # display a tooltip whenever the cursor is vertically in line with a glyph
        mode='vline',
    )

You can see the output generated from this configuration by hovering the mouse
over the plot below:

.. bokeh-plot:: __REPO__/examples/interaction/tools/hover_tooltip_formatting.py
    :source-position: none

The |CustomJSHover| model allows you to use JavaScript to specify a custom
formatter that can display derived quantities in the tooltip.

.. note::

    When combining the selection of columns using the @-notation in combination with f-strings,
    it is necessary to write three curly braces instead of one to get the wanted behavior.

    .. bokeh-plot::

        from bokeh.models import ColumnDataSource, HoverTool
        from bokeh.plotting import figure, show

        source = ColumnDataSource({"a=1": [1, 2, 3], "index": [1, 2, 3]})
        names = ["a=1"]

        p = figure(width=300, height=300)
        for name in names:
            line = p.line("index", name, source=source)
            p.add_tools(
                HoverTool(
                    tooltips=[("value", f"@{{{name}}}")],
                    renderers=[line],
                    mode="vline"
                )
            )
        show(p)

Filtering, sorting and limits
"""""""""""""""""""""""""""""

By default ``HoverTool`` displays a tooltip entry for every data point hit, in
a certain order of relevance (by index and/or spatial distance from the hit
point). This may be either unsuited for the given application or overwhelming
to the end user of the visualization, if working with large data or in regions
of high data density. For that reason ``HoverTool`` allows to filter, sort and
limit the number of entries that will be presented to the user. These operations
should be familiar to any users of SQL (``where``, ``order_by`` and ``limit``
clauses respectively) or similar tools.

Filtering can be accomplished by providing via ``filters`` property a ``CustomJS``
function or a sequence of ``CustomJS`` functions per field. Such function are
given access to all relevant information regarding the currently processed data
point, and must return a boolean value. Returning a value of any other type will
be ignored and is equivalent to returning ``true``. An example of a simple filter
function is as follows:

.. code::

    filter = """
        export default (args, tool, {value: x, row, index, field, data_source, vars}) => {
            return x >= 0
        }
    """
    HoverTool(filters={"@x": CustomJS(args={}, code=filter)})

where:

* ``value`` contains the value of the currently processed data point
* ``row`` contains values for all fields at the current index, including complete
  rows from multidimensional columns
* ``index`` is the current linear index, image index or ``null``
* ``field`` is the currently processed field name
* ``data_source`` is the currently processed data source
* ``vars`` is a collection of special variables

Sorting can be accomplished via ``sort_by`` property, by either providing
a single field name or a sequence of field names. When using a sequence,
the sort order can optionally be provided as either a string enum ``"ascending"``
or ``"descending"``, or an integer enum ``1``, ``-1`` respectively.

.. code::

    HoverTool(sort_by=["@x", ("@y", "descending")])

Finally a limit can be applied via ``limit`` property, by providing a
non-negative integer that establishes a hard cap on the number of entries
shown at one time.

.. code::

    HoverTool(limit=3)

Of course all three properties can be used simultaneously. Currently there is
no support for any kind of feedback to the end user regarding how many entries
were discarded or how many entries were actually hit. Neither is there
support for aggregating data.

.. _ug_interaction_tools_image_hover:

Image hover
"""""""""""

You can use the hover tool to inspect image glyphs which may contain
layers of data in the corresponding ``ColumnDataSource``:

.. bokeh-plot:: __REPO__/examples/interaction/tools/hover_tooltips_image.py
    :source-position: above

In this example, three image patterns are defined, ``ramp``,
``steps``, and ``bitmask``. The hover tooltip shows the index of the
image, the name of the pattern, the ``x`` and ``y`` position of the
cursor, as well as the corresponding value and value squared.

.. _custom_hover_tooltip:

Custom tooltip
""""""""""""""

You can supply a custom HTML template for a tooltip. To do
this, pass an HTML string with the Bokeh tooltip field name symbols wherever
substitutions are desired. All of the information above regarding formats
still applies. Note that you can also use the ``{safe}`` format after the
column name to disable the escaping of HTML in the data source. See the example
below:

.. bokeh-plot:: __REPO__/examples/interaction/tools/hover_custom_tooltip.py
    :source-position: above

.. seealso::
    See :ref:`ug_interaction_tooltips` for more general information on
    using tooltips with Bokeh.

.. _ug_interaction_tools_edit:

Edit tools
----------

The edit tools provide functionality for drawing and editing glyphs
client-side by adding, modifying, and deleting ``ColumnDataSource``
data.

All the edit tools share a small number of key bindings:

Shift
  Modifier key to add to selection or start drawing

Backspace
  Deletes the selected glyphs

Escape
  Clears the selection

.. note::
   On MacBooks and some other keyboards, the Backspace key is labeled
   "delete".

The animations in the **Interaction** sections below show the supported actions for
each tool. Mouse actions are highlighted with a circle around the cursor, and
key strokes are shown as the pressed keys.

.. _ug_interaction_tools_box_edit_tool:

BoxEditTool
~~~~~~~~~~~

* name: ``'box_edit'``
* icon: |box_edit_icon|

Interaction
'''''''''''

.. raw:: html

    <img src="https://docs.bokeh.org/static/box_edit_keyboard_optimized.gif"
     width='400px' alt="Animation showing box draw, select, and delete actions">

Add box
  Hold Shift, then click and drag anywhere on the plot, or long-press
  once to start drawing. Move the mouse and long-press again to
  finish drawing.

Move box
  Click and drag an existing box. The box is dropped once you let
  go of the mouse button.

Delete box
  Tap a box to select it, then press the Backspace key while the mouse is
  within the plot area.

Move selection
  Select box(es) with Shift+tap (or another selection tool), then drag
  anywhere on the plot. Selecting and then dragging on a specific box
  moves all selected boxes.

Delete selection
  Select box(es) with Shift+tap (or another selection tool), then press
  Backspace while the mouse is within the plot area.

Configuration
'''''''''''''

The BoxEditTool() allows you to draw, drag, and delete ``Rect`` glyphs
on one or more renderers by editing the underlying ``ColumnDataSource``
data. Like other drawing tools, you must pass the renderers to be edited
as a list:

.. code-block:: python

    r1 = p.rect('x', 'y', 'width', 'height', source=source)
    r2 = p.rect('x', 'y', 'width', 'height', source=source2)
    tool = BoxEditTool(renderers=[r1, r2])

The tool automatically modifies the columns of the data source
corresponding to the ``x``, ``y``, ``width``, and ``height`` values of
the glyph. Any additional columns in the data source will be padded with
their respective default values when adding a new point. Any newly added
points will be inserted in the ``ColumnDataSource`` of the first supplied
renderer.

.. _ug_interaction_tools_default_values:

Interaction tools default values
""""""""""""""""""""""""""""""""

Columns' default values are computed based on (in order):

1. Tool's ``default_overrides``, which are user provided.
2. Data source's ``default_values``, which are user provided.
3. Data source's inferred default values, which are computed by the data
   source based on column's ``dtype`` or contents.
4. Tool's ``empty_value``, which is user provided and is the measure of
   last resort when a sensible value can't be determined in the previous
   steps.

It is often useful to limit the number of elements that can be
drawn. For example, when specifying a certain number of regions of interest.
Using the ``num_objects`` property, you can ensure that once the limit
has been reached, the oldest box will be popped off the queue to make
space for the newest box being added.

.. bokeh-plot:: __REPO__/examples/interaction/tools/box_edit.py
    :source-position: none

.. _ug_interaction_tools_freehand_draw_tool:

FreehandDrawTool
~~~~~~~~~~~~~~~~

* name: ``'freehand_draw'``
* icon: |freehand_draw_icon|

Interaction
'''''''''''

.. raw:: html

    <img src="https://docs.bokeh.org/static/freehand_draw_keyboard_optimized.gif"
     width='400px' alt="Animation showing freehand drawing and delete actions">

Draw patch/multi-line
  Click and drag to start drawing, and release the mouse button to
  finish drawing.

Delete patch/multi-line
  Tap a line or patch to select it, then press the Backspace key while the
  mouse is within the plot area.

Delete selection
  Select patches/lines with Shift+tap (or another selection tool), then
  press Backspace while the mouse is within the plot area.

Configuration
'''''''''''''

The ``FreehandDrawTool()`` allows freehand drawing of lines and polygons
using the ``Patches`` and ``MultiLine`` glyphs, by editing the
underlying ``ColumnDataSource`` data. Like other drawing tools,
you must pass the renderers to be edited as a list:

.. code-block:: python

    r = p.multi_line('xs', 'ys' source=source)
    tool = FreehandDrawTool(renderers=[r])

The tool automatically modifies the columns on the data source
corresponding to the ``xs`` and ``ys`` values of the glyph. Any
additional columns in the data source will be padded in accordance
to :ref:`ug_interaction_tools_default_values` procedure when adding
a new point.  Any newly added points will be inserted in the
``ColumnDataSource`` of the first supplied renderer.

It is also often useful to limit the number of elements that can be
drawn. For example, when specifying a specific number of regions of interest.
Using the ``num_objects`` property, you can ensure that once the limit
has been reached, the oldest patch/multi-line will be popped off the
queue to make space for the new patch/multi-line being added.

.. _ug_interaction_tools_point_draw_tool:

PointDrawTool
~~~~~~~~~~~~~

* name: ``'point_draw'``
* icon: |point_draw_icon|

Interaction
'''''''''''

.. raw:: html

    <img src="https://docs.bokeh.org/static/point_draw_keyboard_optimized.gif"
     width='400px' alt="Animation showing point draw, drag, select, and delete actions">

Add point
  Tap anywhere on the plot.

Move point
  Tap and drag an existing point. The point is dropped once
  you let go of the mouse button.

Delete point
  Tap a point to select it, then press the Backspace key while the mouse is
  within the plot area.

Move selection
  Select point(s) with Shift+tap (or another selection tool), then drag
  anywhere on the plot. Selecting and then dragging a specific point
  moves all selected points.

Delete selection
  Select point(s) with Shift+tap (or another selection tool), then
  press Backspace while the mouse is within the plot area.

Configuration
'''''''''''''

The ``PointDrawTool()`` allows you to add, drag, and delete point-like
glyphs (of ``XYGlyph`` type) on one or more renderers by editing the
underlying ``ColumnDataSource`` data. Like other drawing tools,
you must pass the renderers to be edited as a list:

.. code-block:: python

    c1 = p.scatter('x', 'y', 'size', source=source)
    r1 = p.rect('x', 'y', 0.1, 0.1, source=source2)
    tool = PointDrawTool(renderers=[c1, r1])

The tool automatically modifies the columns on the data source
corresponding to the ``x`` and ``y`` values of the glyph. Any
additional columns in the data source will be padded in accordance
to :ref:`ug_interaction_tools_default_values` procedure when adding
a new point. Any newly added points will be inserted in the
``ColumnDataSource`` of the first supplied renderer.

It is also often useful to limit the number of elements that can be
drawn. Using the ``num_objects`` property, you can ensure that once the
limit has been reached, the oldest point will be popped off the queue
to make space for the new point being added.

.. bokeh-plot:: __REPO__/examples/interaction/tools/point_draw.py
    :source-position: none

.. _ug_interaction_tools_poly_draw_tool:

PolyDrawTool
~~~~~~~~~~~~

* name: ``'poly_draw'``
* icon: |poly_draw_icon|

Interaction
'''''''''''

.. raw:: html

    <img src="https://docs.bokeh.org/static/poly_draw_keyboard_optimized.gif"
     width='400px' alt="Animation showing polygon draw, select, and delete actions">

Add patch/multi-line
  Long-press to add the first vertex, then tap to add each
  subsequent vertex. To finish drawing, long-press to insert
  the final vertex, or press the Escape key.

Move patch/multi-line
  Tap and drag an existing patch/multi-line. It is dropped
  once you let go of the mouse button.

Delete patch/multi-line
  Tap a patch/multi-line to select it, then press the Backspace key while
  the mouse is within the plot area.

Configuration
'''''''''''''

The ``PolyDrawTool()`` allows you to draw, select, and delete
``Patches`` and ``MultiLine`` glyphs on one or more renderers by
editing the underlying ``ColumnDataSource`` data. Like other drawing tools,
you must pass the renderers to be edited as a list.

The tool automatically modifies the columns on the data source
corresponding to the ``xs`` and ``ys`` values of the glyph. Any
additional columns in the data source will be padded in accordance
to :ref:`ug_interaction_tools_default_values` procedure when adding
a new point. Any newly added patch or multi-line will be inserted in
the ``ColumnDataSource`` of the first supplied renderer.

It is also often useful to limit the number of elements that can be
drawn. For example, when specifying a specific number of regions of interest.
Using the ``num_objects`` property, you can ensure that once the limit
has been reached the oldest patch/multi-line will be popped off the
queue to make space for the new patch/multi-line being added.

If a ``vertex_renderer`` with a point-like glyph is supplied, the
PolyDrawTool will use it to display the vertices of the
multi-lines/patches on all supplied renderers. This also enables the
ability to snap to existing vertices while drawing.

.. bokeh-plot:: __REPO__/examples/interaction/tools/poly_draw.py
    :source-position: none

.. _ug_interaction_tools_poly_edit_tool:

PolyEditTool
~~~~~~~~~~~~

* name: ``'poly_edit'``
* icon: |poly_edit_icon|

Interaction
'''''''''''

.. raw:: html

    <img src="https://docs.bokeh.org/static/poly_edit_keyboard_optimized.gif"
     width='400px' alt="Animation showing polygon and vertex drag, select, and delete actions">

Show vertices
  Long-press an existing patch or multi-line.

Add vertex
  Long-press an existing vertex to select it. The tool draws the
  next point. To add it, tap in a new location. To finish editing
  and add a point, long-press. Otherwise, press the Escape key to cancel.

Move vertex
  Drag an existing vertex and let go of the mouse button to release
  it.

Delete vertex
  After selecting one or more vertices, press Backspace while the mouse
  cursor is within the plot area.

Configuration
'''''''''''''

The PolyEditTool() allows you to edit the vertices of one or more
``Patches`` or ``MultiLine`` glyphs. You can define the glyphs to be
edited with the ``renderers`` property. You can define the renderer
for the vertices with the ``vertex_renderer``. It must
render a point-like Glyph (of ``XYGlyph`` type).

The tool automatically modifies the columns on the data source
corresponding to the ``xs`` and ``ys`` values of the glyph. Any
additional columns in the data source will be padded in accordance
to :ref:`ug_interaction_tools_default_values` procedure when adding
a new point.

.. bokeh-plot:: __REPO__/examples/interaction/tools/poly_edit.py
    :source-position: none

.. _ug_interaction_tools_lod:

Controlling level of detail
---------------------------

Although the HTML canvas can comfortably display tens or even hundreds of
thousands of glyphs, doing so can have adverse effects on interactive
performance. In order to accommodate large data sizes, Bokeh plots offer
"Level of Detail" (LOD) capability in the client.

.. note::
    Another option when dealing with very large data volumes is to use the
    Bokeh Server to perform downsampling on data before it is sent to the
    browser. Such an approach is unavoidable past a certain data size. See
    :ref:`ug_server` for more information.

To maintain performance while handling large data sizes, the plot only draws
a small fraction of data points during interactive operations (panning
or zooming, for example). There are four properties on |Plot| objects that
control LOD behavior:

.. bokeh-prop:: Plot.lod_factor
    :module: bokeh.models.plots

.. bokeh-prop:: Plot.lod_interval
    :module: bokeh.models.plots

.. bokeh-prop:: Plot.lod_threshold
    :module: bokeh.models.plots

.. bokeh-prop:: Plot.lod_timeout
    :module: bokeh.models.plots


.. |HoverTool| replace:: :class:`~bokeh.models.tools.HoverTool`
.. |CustomJSHover| replace:: :class:`~bokeh.models.tools.CustomJSHover`

.. |NumeralTickFormatter| replace:: :class:`~bokeh.models.formatters.NumeralTickFormatter`
.. |DatetimeTickFormatter| replace:: :class:`~bokeh.models.formatters.DatetimeTickFormatter`
.. |PrintfTickFormatter| replace:: :class:`~bokeh.models.formatters.PrintfTickFormatter`

.. |Selection| replace:: :class:`~bokeh.models.selections.Selection`

.. |hover_basic| image:: /_images/icons/hover.svg

.. |auto_box_zoom_icon| image:: /_images/icons/auto-box-zoom.svg
    :height: 19px
.. |box_edit_icon| image:: /_images/icons/box-edit.svg
    :height: 19px
.. |box_select_icon| image:: /_images/icons/box-select.svg
    :height: 19px
.. |box_zoom_icon| image:: /_images/icons/box-zoom.svg
    :height: 19px
.. |copy_icon| image:: /_images/icons/copy.svg
    :height: 19px
.. |crosshair_icon| image:: /_images/icons/crosshair.svg
    :height: 19px
.. |freehand_draw_icon| image:: /_images/icons/freehand-draw.svg
    :height: 19px
.. |fullscreen_icon| image:: /_images/icons/fullscreen.svg
    :height: 19px
.. |help_icon| image:: /_images/icons/help.svg
    :height: 19px
.. |hover_icon| image:: /_images/icons/hover.svg
    :height: 19px
.. |lasso_select_icon| image:: /_images/icons/lasso-select.svg
    :height: 19px
.. |loupe_icon| image:: /_images/icons/loupe.svg
    :height: 19px
.. |pan_icon| image:: /_images/icons/pan.svg
    :height: 19px
.. |pan_left_icon| image:: /_images/icons/pan_left.svg
    :height: 19px
.. |point_draw_icon| image:: /_images/icons/point-draw.svg
    :height: 19px
.. |poly_draw_icon| image:: /_images/icons/poly-draw.svg
    :height: 19px
.. |poly_edit_icon| image:: /_images/icons/poly-edit.svg
    :height: 19px
.. |poly_select_icon| image:: /_images/icons/polygon-select.svg
    :height: 19px
.. |redo_icon| image:: /_images/icons/redo.svg
    :height: 19px
.. |reset_icon| image:: /_images/icons/reset.svg
    :height: 19px
.. |save_icon| image:: /_images/icons/save.svg
    :height: 19px
.. |settings_icon| image:: /_images/icons/settings.svg
    :height: 19px
.. |tap_icon| image:: /_images/icons/tap.svg
    :height: 19px
.. |undo_icon| image:: /_images/icons/undo.svg
    :height: 19px
.. |wheel_pan_icon| image:: /_images/icons/wheel-pan.svg
    :height: 19px
.. |wheel_zoom_icon| image:: /_images/icons/wheel-zoom.svg
    :height: 19px
.. |zoom_in_icon| image:: /_images/icons/zoom-in.svg
    :height: 19px
.. |zoom_out_icon| image:: /_images/icons/zoom-out.svg
    :height: 19px
