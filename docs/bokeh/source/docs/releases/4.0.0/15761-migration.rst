Update property typing and custom properties
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Run your type checker against custom models and fix assignments it now
rejects, including assignments to ``Readonly`` properties and incompatible
property defaults. Upgrade pyright to 1.1.414 or newer if enumeration types
are inferred as ``Unknown``.

In model subclasses, prefix ``Override`` declarations with an underscore
to preserve the inherited property's static type.

Before:

.. code-block:: python

    class WidePlot(XYPlot):
        width = Override(default=600)

After:

.. code-block:: python

    class WidePlot(XYPlot):
        _width = Override(XYPlot.width, default=600)

The explicit property argument lets the type checker also verify the default.
The old spelling continues to work at runtime.

If you define generic property subclasses, carry both the read and assignment
types through the base class:

Before:

.. code-block:: python

    class MyProp[T](SingleParameterizedProperty[T]):
        ...

After:

.. code-block:: python

    class MyProp[GetType, SetType](SingleParameterizedProperty[GetType, SetType]):
        ...

Use ``Property[GetType, SetType]`` when assignments accept a broader type
than reads return. A single argument still suffices when both are identical.

Narrow axis ticker and formatter types before reading attributes specific
to a concrete implementation:

.. code-block:: python

    from bokeh.models import BasicTicker

    if isinstance(axis.ticker, BasicTicker):
        desired_ticks = axis.ticker.desired_num_ticks

Axis ``ticker`` and ``formatter`` properties are typed as ``Ticker`` and
``TickFormatter``, not as their concrete default implementations.
