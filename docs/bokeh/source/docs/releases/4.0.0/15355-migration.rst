Inspect properties on custom models
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

``HasProps.properties()`` now returns an immutable mapping from property names
to ``Property`` instances. Existing code that iterates over the result still
gets property names. If you need to modify a mapping for your own use, copy
it first with ``dict(MyModel.properties())``.
