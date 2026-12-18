Decode compressed embedded buffers
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#14485 <https://github.com/bokeh/bokeh/pull/14485>`__

Custom integrations that decode Bokeh's embedded base64 buffers must now
Gzip-decompress the decoded bytes before interpreting array data. This applies
to string-valued ``bytes`` representations in serialized documents, not the
separate binary buffers used by the server transport. Bokeh's own deserializer
handles the compression automatically.

Before:

.. code-block:: python

    raw = base64.b64decode(encoded)

After:

.. code-block:: python

    raw = gzip.decompress(base64.b64decode(encoded))

Import ``gzip`` alongside ``base64`` in custom decoders. Integrations that read
multiple Bokeh document versions must choose the decoding path for the producing
version. Keep Python and BokehJS resource versions matched when embedding plots.
