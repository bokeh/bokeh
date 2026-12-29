Update extension compilation and TypeScript dependencies
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Install Node.js 22 or newer wherever extensions are compiled, including
CI and environments using inline ``__implementation__`` models.

For packaged extensions that need type checking, add ``typescript`` to the
extension's own ``package.json`` and install its dependencies before running
``bokeh build``. Bokeh no longer supplies the compiler. Choose a TypeScript
version compatible with your extension. ``bokeh init`` uses TypeScript 7.

For TypeScript 6 or later, update ``tsconfig.json``:

Before:

.. code-block:: json

    {"compilerOptions": {"moduleResolution": "node"}}

After:

.. code-block:: json

    {"compilerOptions": {"moduleResolution": "bundler"}}

Inline models and extensions without a TypeScript dependency are stripped
of types without type checking. Run a separate type check if you relied on
compilation to catch type errors, and remove decorators from those models.

If ``bokeh build`` reports an import cycle in your extension, break the cycle.
To deliberately disable that check, set ``"detect_cycles": "none"`` in
``bokeh.ext.json``. Use ``"all"`` only if you also want to check cycles in
dependencies.
