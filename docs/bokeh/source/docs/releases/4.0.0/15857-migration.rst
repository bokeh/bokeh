Handle invalid multi-index patches
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

If you catch ``IndexError`` from an out-of-bounds multi-index patch,
catch ``ValueError`` instead. A rejected ``ColumnDataSource.patch()`` leaves
all columns unchanged. Remove recovery code that assumes earlier columns
were already patched, and correct the indices before retrying.
