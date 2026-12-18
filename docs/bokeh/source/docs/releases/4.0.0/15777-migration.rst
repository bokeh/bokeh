Handle drag cancellation and dialog limits
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

If custom BokehJS code listens for ``"pan:end"`` on an editable
``BoxAnnotation``, ``Span``, ``Label``, or ``PolyAnnotation``, also handle
``"pan:cancel"``. Use cancellation to discard temporary drag state rather
than committing the edit. The annotation has already been restored when
that signal arrives.

Slider callbacks with committed delivery can receive the restored value
when Escape cancels a drag. Avoid treating every callback as a completed edit.

Replace numeric ``Dialog`` movement limits in BokehJS with ``Node`` instances,
or ``null`` to remove a limit. Dialogs have no coordinate system for numeric
limits. Check annotation limits on reversed ranges as well. For example,
``left_limit`` bounds the minimum data-space x value, which is the right
side of the screen on a reversed x-range.
