.. _ug_advanced_diagnostics:

Diagnostics
===========

When Bokeh rejects a property value, doesn't recognize a property name, or
finds a problem while validating a document, it reports a diagnostic that
points at the line of your code that caused it. Bokeh records where each model
was created and where each of its properties was set, so a diagnostic can show
the offending code instead of only a model's name and ID.

Reading diagnostics
-------------------

Consider the following script, which has two mistakes: ``line_widht`` is
misspelled, and a slider's ``step`` must be positive:

.. code-block:: python
    :linenos:

    from bokeh.io import show
    from bokeh.layouts import column
    from bokeh.models import ColumnDataSource, Slider
    from bokeh.plotting import figure

    source = ColumnDataSource(data=dict(x=[1, 2, 3], y=[4, 5, 6]))

    p = figure(title="Measurements", width=600, height=300)
    p.scatter("x", "y", source=source, size=10)
    p.line("x", "y", source=source, line_widht=2)

    slider = Slider(start=0, end=10, value=5, step=-1, title="Size")

    show(column(p, slider))

Bokeh reports the misspelled property like this:

.. code-block:: text

    error[unknown-property]: Line has no property 'line_widht'
      --> app.py:10:33-44
       |
     9 | p.scatter("x", "y", source=source, size=10)
    10 | p.line("x", "y", source=source, line_widht=2)
       |                                 ^^^^^^^^^^^^
       |
       = help: did you mean 'line_width', 'line_dash' or 'line_join'?

A diagnostic consists of:

* A header with the severity (``error`` or ``warning``), a code in brackets,
  and a short message.
* The location of the offending code, as ``file:line:start-end``, where
  ``start`` and ``end`` are the first and last highlighted characters (counted
  from 1). Code that spans several lines is shown as
  ``file:line:start-end_line:end``.
* The source line, with the offending code underlined, and a line of context
  above and below. When the problem is a keyword argument, only that argument
  is underlined, even if the call spans several lines.
* Notes, marked with ``=``. For an invalid value, these show the expected
  type and the value that was given, e.g.:

  .. code-block:: text

         = expected: either None or a value of type Positive(Float)
         = got: -1

In a terminal, diagnostics are colored and the source code is syntax
highlighted. Colors are turned off when the output isn't a terminal, or when
the ``NO_COLOR`` environment variable is set, and can be forced with
``FORCE_COLOR``.

Error modes
-----------

By default, Bokeh raises an exception at the first invalid property value or
unknown property, which stops your script. The diagnostic is attached to the
exception as a note, so it's printed below the traceback:

.. code-block:: text

    Traceback (most recent call last):
      ...
    bokeh.core.property.exceptions.UnknownPropertyError: unexpected attribute 'line_widht' to Line, similar attributes are line_width, line_dash or line_join
    error[unknown-property]: Line has no property 'line_widht'
      --> app.py:10:33-44
       |
     9 | p.scatter("x", "y", source=source, size=10)
    10 | p.line("x", "y", source=source, line_widht=2)
       |                                 ^^^^^^^^^^^^
       |
       = help: did you mean 'line_width', 'line_dash' or 'line_join'?

Fixing one problem at a time this way can be slow. If you set the
``BOKEH_ERROR_MODE`` environment variable to ``collect``, Bokeh reports all
problems at once instead:

.. code-block:: sh

    BOKEH_ERROR_MODE=collect python app.py

In collect mode, an invalid assignment doesn't raise an exception. It is
skipped instead, so the property keeps its previous value or its default, and
your script continues. When the document is validated, e.g. in ``show()`` or
``save()``, Bokeh prints all diagnostics collected so far, together with any
validation errors and warnings, and then raises a single
:class:`~bokeh.core.diagnostics.DiagnosticsError` if there were any errors.

You can also enable collect mode for a block of code with
:func:`~bokeh.core.diagnostics.collecting`, which gives you the list of
diagnostics:

.. code-block:: python

    from bokeh.core.diagnostics import collecting, render

    with collecting() as diagnostics:
        slider = Slider(start=0, end=10, value=5, step=-1)

    for diagnostic in diagnostics:
        print(render(diagnostic))

.. _ug_advanced_diagnostics_check:

Checking a script
-----------------

The ``bokeh check`` command runs a script in collect mode and reports all
problems when the script finishes:

.. code-block:: sh

    bokeh check app.py

.. code-block:: text

    error[unknown-property]: Line has no property 'line_widht'
      --> app.py:10:33-44
       |
     9 | p.scatter("x", "y", source=source, size=10)
    10 | p.line("x", "y", source=source, line_widht=2)
       |                                 ^^^^^^^^^^^^
       |
       = help: did you mean 'line_width', 'line_dash' or 'line_join'?

    error[invalid-property-value]: invalid value for Slider.step
      --> app.py:12:43-49
       |
    12 | slider = Slider(start=0, end=10, value=5, step=-1, title="Size")
       |                                           ^^^^^^^
       |
       = expected: either None or a value of type Positive(Float)
       = got: -1

    Found 2 errors.

``show()`` doesn't open a browser while the script is being checked. Any
arguments after the script's name are passed to the script. The command exits
with status 1 if there were any errors or the script failed, so you can use it
in continuous integration, for example to check your examples.

If the script fails, e.g. because a later step depends on a rejected value,
``bokeh check`` prints the diagnostics collected up to that point, followed by
the traceback.

Validation issues
-----------------

When a document is validated, Bokeh checks its models for problems that
individual property values can't reveal, e.g. a glyph that refers to a column
that its data source doesn't have, or an empty layout. See
:ref:`bokeh.core.validation` for the list of checks.

Validation errors and warnings point at the line where the affected model was
created. In the default error mode, they are logged, with the location
appended:

.. code-block:: text

    WARNING:bokeh.core.validation.check:W-1002 (EMPTY_LAYOUT): Layout has no children: Row(id='p1039', ...) (created at app.py:8:16-20)

In collect mode and with ``bokeh check``, they are reported as diagnostics:

.. code-block:: text

    warning[W-1002 EMPTY_LAYOUT]: Layout has no children
     --> app.py:8:16-20
      |
    8 | save(column(p, row()), "app.html")
      |                ^^^^^ Row created here
      |
      = Row(id='p1039', ...)

Warnings don't make ``bokeh check`` fail, and can be silenced with
:func:`~bokeh.core.validation.check.silence`.

Settings
--------

================================  ===========  ==========================================
Environment variable              Default      Description
================================  ===========  ==========================================
``BOKEH_ERROR_MODE``              ``raise``    ``raise`` to stop at the first invalid
                                               property, ``collect`` to report all
                                               problems at once
``BOKEH_SOURCE_CONTEXT``          ``1``        The number of source lines shown above
                                               and below the offending code
================================  ===========  ==========================================

These can also be set in code, e.g. ``settings.error_mode.set_value("collect")``.
See :ref:`bokeh.settings` for details.

Limitations
-----------

* Models created by the same line of code, e.g. in a loop, share a location.
  Their diagnostics can only be told apart by their notes.
* When a property is set through ``**kwargs``, e.g. ``figure(**options)``,
  Bokeh can't tell which keyword caused the problem, so the whole call is
  underlined.
* Validation issues point at the line where the affected model was created,
  not at the property that caused the problem.
* If a script fails before the document is validated, validation issues
  aren't reported.
