Update DOM views and replace Text models
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

* Removed the ``bokeh.models.dom.Text`` model. Properties that accept plain
  strings, e.g. ``AbstractButton.label``, ``Dialog.title`` and
  ``Dialog.content``, render them as text directly, so pass a string instead
  of ``Text(content=...)``. Elsewhere, use ``HTML``. Note that, unlike
  ``Text``, ``HTML`` interprets its input as markup, so to preserve literal
  text, escape it first, e.g.
  ``HTML(html=html.escape(content), style={"display": "inline"})``. This
  renders the text in an additional wrapper element.

* In BokehJS, the DOM view hierarchy was simplified.
  This only affects code that implements custom views:

  - ``DOMElementView`` was removed. Derive from ``DOMComponentView`` (or
    ``DOMView``) instead.
  - ``DOMView.el`` is now typed as ``HTMLElement`` (previously ``ChildNode``),
    and ``self_target`` is defined on ``DOMView``, returning the shadow root
    when present and ``el`` otherwise.
  - ``DOMView.children_el`` was removed. Use ``self_target`` instead.
  - ``DOMView.aria_role`` was removed. Set the ``role`` attribute on the
    rendered element instead.
  - ``ClassList`` and ``classes()`` were removed from ``core/dom``, along with
    the ``class_list`` property of views. Use the native ``el.classList``
    instead, e.g. ``classList.contains()`` instead of ``class_list.has()``
    and ``el.removeAttribute("class")`` instead of ``class_list.clear()``.
