Update selection callbacks for normalized indices
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

* Selection indices now use ascending order with duplicates removed. This
  applies to ``indices``, ``line_indices``, and the index lists in
  ``multiline_indices`` in Python and BokehJS. For example, assigning
  ``[8, 2, 8]`` yields ``[2, 8]``. Applications that use a selection
  callback to track click order should record that order separately.
