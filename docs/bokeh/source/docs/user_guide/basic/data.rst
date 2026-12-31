.. _ug_basic_data:

Data sources
============

The basis for any data visualization is the underlying data. This section
describes the various ways to provide data to Bokeh, from passing data values
directly to creating a |ColumnDataSource| (CDS) and filtering the data with a
|IndexedSubset|.

.. _ug_basic_data_python_lists:

Providing data with Python lists
--------------------------------

Use standard Python lists of data to pass values directly into a plotting
function.

In this example, the lists ``x_values`` and ``y_values`` pass data
to the :func:`~bokeh.plotting.figure.circle` function (see
:ref:`plotting function <ug_basic>` for more examples):

.. code-block:: python

    from bokeh.plotting import figure

    x_values = [1, 2, 3, 4, 5]
    y_values = [6, 7, 2, 3, 6]

    p = figure()
    p.scatter(x=x_values, y=y_values)

.. _ug_basic_data_numpy:

Providing NumPy data
--------------------

Similarly to using Python lists and arrays, you can also work with NumPy data
structures in Bokeh:

.. code-block:: python

    import numpy as np
    from bokeh.plotting import figure

    x = [1, 2, 3, 4, 5]
    random = np.random.standard_normal(5)
    cosine = np.cos(x)

    p = figure()
    p.scatter(x=x, y=random)
    p.line(x=x, y=cosine)

Masked arrays
~~~~~~~~~~~~~

Masked arrays with floating-point data types serialize with ``NaN`` for
masked entries. Masked arrays with integer, unsigned integer, or boolean
data types are not supported because ``NaN`` cannot be represented in those
data types. Convert these arrays to a floating-point data type or replace
masked entries before passing them to Bokeh.

.. _ug_basic_data_cds:

Providing data as a ColumnDataSource
------------------------------------

The |ColumnDataSource| (CDS) is the core of most Bokeh plots. It provides the
data to the glyphs of your plot.

When you pass sequences like Python lists or NumPy arrays to a Bokeh renderer,
Bokeh automatically creates a ColumnDataSource with this data for you. However,
creating a ColumnDataSource yourself gives you access to more advanced options.

For example: Creating your own |ColumnDataSource| allows you to share data
between multiple plots and widgets. If you use a single ColumnDataSource
together with multiple renderers, those renderers also share information about
data you select with a select tool from Bokeh's toolbar (see
:ref:`ug_basic_data_linked_selection`).

Think of a ColumnDataSource as a collection of sequences of data that each have
their own, unique column name.

Creating a ColumnDataSource
~~~~~~~~~~~~~~~~~~~~~~~~~~~

To create a basic |ColumnDataSource| object, you need a Python dictionary to
pass to the object's ``data`` parameter:

* Bokeh uses the dictionary's keys as column names.
* The dictionary's values are used as the data values for your ColumnDataSource.

The data you pass as part of your dict can be any non-string ordered sequences
of values, such as lists or arrays (including NumPy arrays and pandas Series):

.. code-block:: python

    data = {'x_values': [1, 2, 3, 4, 5],
            'y_values': [6, 7, 2, 3, 6]}

    source = ColumnDataSource(data=data)

.. note::
    All columns in a ColumnDataSource have the same length. Therefore, all sequences
    of values that you pass to a single ColumnDataSource must have the
    same length as well. If you try to pass sequences of different lengths, Bokeh
    will not be able to create your ColumnDataSource.

Plotting with a ColumnDataSource
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

To use a ColumnDataSource with a renderer function, you need to pass at least
these three arguments:

* ``x``: the name of the ColumnDataSource's column that contains the data for
  the x values of your plot
* ``y``: the name of the ColumnDataSource's column that contains the data for
  the y values of your plot
* ``source``: the name of the ColumnDataSource that contains the columns you
  just referenced for the ``x`` and ``y`` arguments.

For example:

.. code-block:: python

    from bokeh.plotting import figure
    from bokeh.models import ColumnDataSource

    # create a Python dict as the basis of your ColumnDataSource
    data = {'x_values': [1, 2, 3, 4, 5],
            'y_values': [6, 7, 2, 3, 6]}

    # create a ColumnDataSource by passing the dict
    source = ColumnDataSource(data=data)

    # create a plot using the ColumnDataSource's two columns
    p = figure()
    p.scatter(x='x_values', y='y_values', source=source)

Modifying a ColumnDataSource
~~~~~~~~~~~~~~~~~~~~~~~~~~~~

To modify the data of an existing ColumnDataSource, update the ``.data``
property of your ColumnDataSource object:

* To add a new column to an existing ColumnDataSource:

  .. code-block:: python

    new_sequence = [8, 1, 4, 7, 3]
    source.data["new_column"] = new_sequence

  .. note::
    The length of the column you are adding must match the length of the
    existing columns.

* To replace all data in an existing ColumnDataSource, assign the ``.data``
  property an entirely new dict:

  .. code-block:: python

    source.data = new_dict

  .. note::
    Replacing the entire contents of a ColumnDataSource is also the only way to
    update the lengths of its columns. When you update data in a way that
    changes the length of any column, you must update all columns at the same
    time by passing an new dict. It is not possible to update column lengths one
    column at a time.

.. _ug_basic_data_cds_pandas_data_frame:

Using dataframes
~~~~~~~~~~~~~~~~

The ``data`` parameter can also be a dataframe (pandas, Polars, PyArrow, or any other eager dataframe
supported by `Narwhals <https://narwhals-dev.github.io/narwhals/>`_) or a pandas ``GroupBy`` object:

.. code-block:: python

   source = ColumnDataSource(df)

If you use a ``DataFrame``, the resulting ColumnDataSource in Bokeh will
have columns that correspond to the columns of the ``DataFrame``. The naming of
the columns follows these rules:

* If the ``DataFrame`` has a named index column, the ColumnDataSource will also
  have a column with this name.
* If the index name is ``None`` (or if there is no index), the ColumnDataSource
  will have a generic name: either ``index`` (if that name is available) or ``level_0``.

.. _ug_basic_data_cds_pandas_multi_index:

Using a pandas MultiIndex
~~~~~~~~~~~~~~~~~~~~~~~~~
If you use a pandas ``MultiIndex`` as the basis for a Bokeh
``ColumnDataSource``, Bokeh flattens the columns and indices before creating
the ColumnDataSource. For the index, Bokeh creates an index of tuples and joins
the names of the ``MultiIndex`` with an underscore. The column names will also be
joined with an underscore. For example:

.. code-block:: python

    df = pd.DataFrame({('a', 'b'): {('A', 'B'): 1, ('A', 'C'): 2},
                       ('b', 'a'): {('A', 'C'): 7, ('A', 'B'): 8},
                       ('b', 'b'): {('A', 'D'): 9, ('A', 'B'): 10}})
    cds = ColumnDataSource(df)

This will result in a column named ``index`` with ``[(A, B), (A, C), (A, D)]``,
as well as columns named ``a_b``, ``b_a``, and ``b_b``.

This process only works with column names that are strings. If you are using
non-string column names, you need to manually flatten the ``DataFrame`` before
using it as the basis of a Bokeh ``ColumnDataSource``.

.. _ug_basic_data_cds_pandas_group_by:

Using pandas GroupBy
~~~~~~~~~~~~~~~~~~~~

.. code-block:: python

    group = df.groupby(('colA', 'ColB'))
    source = ColumnDataSource(group)

If you use a pandas ``GroupBy`` object, the columns of the ColumnDataSource
correspond to the result of calling ``group.describe()``. The ``describe``
method generates columns for statistical measures such as ``mean`` and ``count``
for all the non-grouped original columns.

The resulting ``DataFrame`` has ``MultiIndex`` columns with the original column
name and the computed measure. Bokeh flattens the data using the rules described
above.

For example: If a ``DataFrame`` has the columns ``'year'`` and ``'mpg'``,
passing ``df.groupby('year')`` to a ColumnDataSource will result in columns such
as ``'mpg_mean'``.

.. note::
    Adapting ``GroupBy`` objects requires pandas version 0.20.0 or above.

.. _ug_basic_data_cds_streaming:

Appending data to a ColumnDataSource
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

|ColumnDataSource| streaming is an efficient way to append new data to a
ColumnDataSource. When you use the
:func:`~bokeh.models.ColumnDataSource.stream` method, Bokeh only sends
new data to the browser instead of sending the entire dataset.

The :func:`~bokeh.models.ColumnDataSource.stream` method takes a
``new_data`` parameter. This parameter expects a dict that maps column names
to the sequences of data that you want appended to the respective columns.
You may start with an empty ColumnDataSource to initialize the columns by
the data itself.

The method takes an additional, optional argument ``rollover``. This is the
maximum length of data to keep. When there is more data than defined by your
maximum value, Bokeh will discard data from the beginning of the column. The
default value for ``rollover`` is ``None``. This default value allows data to
grow unbounded.

.. code-block:: python

    source = ColumnDataSource(data=dict(foo=[], bar=[]))

    # has new, identical-length updates for all columns in source
    new_data = {
        'foo' : [10, 20],
        'bar' : [100, 200],
    }

    source.stream(new_data)

For an example that uses streaming, see :bokeh-tree:`examples/server/app/ohlc`.

.. _ug_basic_data_cds_patching:

Replacing data in a ColumnDataSource
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

|ColumnDataSource| patching is an efficient way to update slices of a data
source. By using the :func:`~bokeh.models.ColumnDataSource.patch`
method, Bokeh only sends new data to the browser instead of the entire
dataset.

The :func:`~bokeh.models.ColumnDataSource.patch` requires a dict which
maps column names to list of tuples that represent a patch change to apply.

Examples of tuples that you can use with
:func:`~bokeh.models.ColumnDataSource.patch`:

.. code-block:: python

    (index, new_value)  # replace a single column value

    # or

    (slice, new_values) # replace several column values

For a full example, see :bokeh-tree:`examples/server/app/patch_app.py`.

.. _ug_basic_data_transforming:

Transforming data
-----------------

So far, you have added data to a ``ColumnDataSource`` to control Bokeh plots.
However, you can also perform some data operations directly in the browser.

Dynamically calculating color maps in the browser, for example, can reduce the
amount of Python code. If the necessary calculations for color mapping happen
directly in the browser, you will also need to send less data.

This section provides an overview of the different transform objects that are
available.

.. _ug_basic_data_color_mapping:

Client-side color mapping
~~~~~~~~~~~~~~~~~~~~~~~~~

With color mapping, you can encode values from a sequence of data into
specific colors.

Bokeh provides three functions to perform color mapping directly in the
browser:

* The :func:`~bokeh.transform.linear_cmap` function for linear color mapping
* The :func:`~bokeh.transform.log_cmap` function for logarithmic color mapping
* The :func:`~bokeh.transform.eqhist_cmap` function for equalized histogram color mapping

All three functions operate similarly and accept the following arguments:

* The name of a ``ColumnDataSource`` column containing the data to map colors to
* A palette (which can be one of :ref:`Bokeh's pre-defined palettes
  <ug_styling_visual_palettes>` or a custom list of colors)
* ``min`` and ``max`` values for the color mapping range.

The color mapping functions map the numeric values from the data source across
the palette's colors from the  ``min`` to the ``max`` values.

For example, using the ``linear_cmap()`` function with a range of ``[0,99]``
and the colors ``['red', 'green', 'blue']`` would result in the following
value to color mapping::

          x < 0  : 'red'     # values < low are clamped
     0 >= x < 33 : 'red'
    33 >= x < 66 : 'green'
    66 >= x < 99 : 'blue'
    99 >= x      : 'blue'    # values > high are clamped

For example:

.. code-block:: python

    fill_color=linear_cmap('counts', 'Viridis256', min=0, max=10)

Use the color map with a plot object's :ref:`color property <ug_styling_colors>`,
such as ``fill_color``, for example.

.. bokeh-plot:: __REPO__/examples/basic/data/linear_cmap.py
    :source-position: above

The dataspec that the mapper function returns includes a :class:`bokeh.transform`.
You can access this data to use the result of the mapper function in a different
context. To create a ``ColorBar``, for example:

.. bokeh-plot:: __REPO__/examples/basic/data/linear_cmap_colorbar.py
    :source-position: above

Mapping marker types
~~~~~~~~~~~~~~~~~~~~

When you use categorical data, you can use different markers for each of the
categories in your data. Use the :func:`~bokeh.transform.factor_mark`
function to assign different markers to different categories automatically:

.. bokeh-plot:: __REPO__/examples/basic/data/transform_markers.py
    :source-position: above

This example also uses |factor_cmap| to color map those same categories.

.. note::
    The :func:`~bokeh.transform.factor_mark` transform is usually only useful
    with the ``scatter`` glyph method because parameterization by marker type
    only makes sense with scatter plots.

Including JavaScript code with CustomJSTransform
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

In addition to the built-in transformation functions above, you can use your own
JavaScript code. Use the :func:`~bokeh.models.transforms.CustomJSTransform`
function to add custom JavaScript code that is executed in the browser.

The example below uses the :func:`~bokeh.models.transforms.CustomJSTransform`
function with the argument ``v_func``. ``v_func`` is short for "vectorized
function". The JavaScript code you supply to ``v_func`` needs to expect an array
of inputs in the variable ``xs``, and return a JavaScript array with the
transformed values:

.. code-block:: python

    v_func = """
        const first = xs[0]
        const norm = new Float64Array(xs.length)
        for (let i = 0; i < xs.length; i++) {
            norm[i] = xs[i] / first
        }
        return norm
    """
    normalize = CustomJSTransform(v_func=v_func)

    plot.line(x='aapl_date', y=transform('aapl_close', normalize), line_width=2,
              color='#cf3c4d', alpha=0.6,legend="Apple", source=aapl_source)

The code in this example converts raw price data into a sequence of normalized
returns that are relative to the first data point:

.. bokeh-plot:: __REPO__/examples/basic/data/transform_customjs.py
    :source-position: none

.. _ug_basic_data_filtering:

Filtering data
--------------

Bokeh uses a concept called "view" to select subsets of data. Views are
represented by Bokeh's |IndexedSubset| class. When you use a view, you can use one or
more filters to select specific data points without changing the underlying
data. You can also share those views between different plots.

To plot with a filtered subset of data, pass an |IndexedSubset| to the ``view``
argument of any renderer method on a Bokeh plot.

An |IndexedSubset| has one property, ``filter``:

* ``filter`` is an instance of |Filter| model, listed and described below.

In this example, you create an |IndexedSubset| called ``view``. ``view`` uses the
ColumnDataSource ``source`` and an intersection of two filters, ``filter1``
and ``filter2``. ``view`` is then passed to a :func:`~bokeh.plotting.figure.scatter`
renderer function:

.. code-block:: python

    from bokeh.plotting import figure
    from bokeh.models import ColumnDataSource, IndexedSubset

    filter1 = ... # IndexFilter(), BooleanFilter(), etc.
    filter2 = ...

    source = ColumnDataSource(some_data)
    view = IndexedSubset(filter=filter1 & filter2)

    p = figure()
    p.scatter(x="x", y="y", source=source, view=view)

.. _ug_basic_data_filtering_index:

IndexFilter
~~~~~~~~~~~

The |IndexFilter| is the simplest filter type. It has an ``indices`` property,
which is a list of integers that are the indices of the data you want to include
in your plot.

.. bokeh-plot:: __REPO__/examples/basic/data/filter_index.py
    :source-position: above


BooleanFilter
~~~~~~~~~~~~~

A |BooleanFilter| selects rows from a data source using a list of ``True`` or
``False`` values in its ``booleans`` property.

.. bokeh-plot:: __REPO__/examples/basic/data/filter_boolean.py
    :source-position: above

GroupFilter
~~~~~~~~~~~

The |GroupFilter| is a filter for categorical data. With this filter, you can
select rows from a dataset that are members of a specific category.

The |GroupFilter| has two properties:

* ``field_name``: the name of the field in the |ColumnDataSource| to apply the
  filter to
* ``group``: the name of the category to select for

In the example below, the data set ``data`` contains a categorical variable
called ``species``. All data belongs to one of the three species categories
``Adelie``, ``Chinstrap``, or ``Gentoo``. The second plot in this example
uses a |GroupFilter| to only display data points that are a member of the
category ``Adelie``:

.. bokeh-plot:: __REPO__/examples/basic/data/filter_group.py
    :source-position: above

CustomJSFilter
~~~~~~~~~~~~~~

You can also use your own JavaScript or TypeScript code to create customized
filters. To include your custom filter code, use Bokeh's |CustomJSFilter| class.
Pass your code as a string to the parameter ``code`` of the CustomJSFilter.

Your JavaScript or TypeScript code needs to return either a list of indices or a
list of booleans representing the filtered subset. You can access the
|ColumnDataSource| you are using with |IndexedSubset| from within your JavaScript or
TypeScript code. Bokeh makes the ColumnDataSource available through the variable
``source``:

.. code-block:: python

    custom_filter = CustomJSFilter(code='''
    const indices = [];

    // iterate through rows of data source and see if each satisfies some constraint
    for (let i = 0; i < source.get_length(); i++){
        if (source.data['some_column'][i] == 'some_value'){
            indices.push(true);
        } else {
            indices.push(false);
        }
    }
    return indices;
    ''')

.. _ug_basic_data_ajax_data_source:

AjaxDataSource
--------------

Updating and streaming data works very well with
:ref:`Bokeh server applications<ug_server>`. However, it is also possible
to use similar functionality in standalone documents. The
:class:`~bokeh.models.sources.AjaxDataSource` provides this capability without
requiring a Bokeh server.

To set up an ``AjaxDataSource``, you need to configure it with a URL to a REST
endpoint and a polling interval.

In the browser, the data source requests data from the endpoint at the specified
interval. It then uses the data from the endpoint to update the data locally.

Updating data locally can happen in two ways: either by replacing the existing
local data entirely or by appending the new data to the existing data (up to a
configurable ``max_size``). Replacing local data is the default setting. Pass
either ``"replace"`` or ``"append"`` as the AjaxDataSource's ``mode`` argument to
control this behavior.

The endpoint that you are using with your ``AjaxDataSource`` should return a
JSON dict that matches the standard |ColumnDataSource| format, i.e. a JSON dict
that maps names to arrays of values:

.. code-block:: python

    {
        'x' : [1, 2, 3, ...],
        'y' : [9, 3, 2, ...]
    }

Alternatively, if the REST API returns a different format, a ``CustomJS``
callback can be provided to convert the REST response into Bokeh format, via
the ``adapter`` property of this data source.

Otherwise, using an ``AjaxDataSource`` is identical to using a standard
``ColumnDataSource``:

.. code-block:: python

    # setup AjaxDataSource with URL and polling interval
    source = AjaxDataSource(data_url='http://some.api.com/data',
                            polling_interval=100)

    # use the AjaxDataSource just like a ColumnDataSource
    p.circle('x', 'y', source=source)

This is a preview of what a stream of live data in Bokeh can look like using
``AjaxDataSource``:

.. image:: /_images/ajax_streaming.gif
    :alt: Animated image showing a timeseries scatter plot updating periodically via the ajax streaming data source.

For the full example, see :bokeh-tree:`examples/basic/data/ajax_source.py` in Bokeh's
GitHub repository.

.. _ug_basic_data_gather:

Gathering from shared coordinates
---------------------------------

Use :func:`~bokeh.transform.gather` to read values from one indexed data source
using integer row indices stored in another. For example, patches can share a
vertex table with a scatter renderer:

.. code-block:: python

    from bokeh.models import ColumnDataSource
    from bokeh.transform import gather

    vertices = ColumnDataSource(dict(x=[0, 1, 1, 0, 0.5], y=[0, 0, 1, 1, 0.5]))
    cells = ColumnDataSource(dict(vertex_indices=[[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]))
    p.patches(
        xs=gather(vertices, "x", indices="vertex_indices"),
        ys=gather(vertices, "y", indices="vertex_indices"),
        source=cells,
    )
    p.scatter(x="x", y="y", source=vertices)

Pass the required ``indices`` argument to name the index field on the renderer's
primary source. A flat index column gathers scalar values. Ragged rows or a
two-dimensional integer NumPy array gather rows for ``Patches`` or ``MultiLine``.
Resolved indices must be integers between zero and the number of value rows
minus one. Custom indexed sources can resolve stored IDs through the BokehJS
``get_index_field()`` hook described below.
For shaped value columns, each index selects a logical row on the first axis
and preserves its inner shape.

Coordinate fields on ``MultiLine`` and ``Patches`` can also use two-dimensional
arrays directly. Filtering and data replacement treat the first axis as rows
with both Canvas and WebGL rendering.

Indices must remain valid while either source updates. When adding vertices,
update the vertex table before connectivity. When removing vertices, update
connectivity first. Invalid indices raise an error in the browser.

Coordinates are stored and sent once, then gathered in the browser. In this
``ColumnDataSource`` example, replacing, streaming, or patching either source
updates the glyph in standalone JavaScript callbacks and server applications.
Selection and filtering apply to rows of each renderer's primary source.
Selecting a cell does not select its vertices automatically.

To append a cell that uses existing vertices, stream its indices as a nested list:

.. code-block:: python

    cells.stream(dict(vertex_indices=[[0, 1, 2]]))

To change an existing cell, patch its row:

.. code-block:: python

    cells.patch(dict(vertex_indices=[(0, [0, 1, 3])]))

For the nested lists in this example, a JavaScript callback can replace
one row in place and call ``cells.change.emit()`` to refresh the gathered
values in the browser.

.. code-block:: javascript

    cells.get("vertex_indices")[0] = [0, 1, 3]
    cells.change.emit()

Use ``patch()``, ``stream()``, or assign new data to send changes to a Bokeh
server. An explicit ``change.emit()`` only notifies local listeners.

Python ``ColumnDataSource.stream()`` does not accept two-dimensional NumPy
columns. For a shaped connectivity array, replace ``cells.data`` instead:

.. code-block:: python

    import numpy as np

    cells.data = dict(vertex_indices=np.array([
        [0, 1, 4],
        [1, 2, 4],
    ], dtype=np.int32))

.. _ug_basic_data_mesh_source:

Mesh data sources
-----------------

Use :class:`~bokeh.models.MeshDataSource` when several cells share vertices.
The ``vertices`` source stores coordinates and other vertex attributes.
The ``cells`` source stores the list of vertices for each cell (its
connectivity) and any per-cell attributes. Bokeh sends each vertex to the
browser once, even when many cells share it.

By default, cells reference vertices by zero-based row index. Supply vertices
as coordinate pairs or triples and cells as sequences of integer indices.
Use an integer dtype for NumPy indices in Python. BokehJS accepts integer-valued
numbers. A flat sequence of indices defines one cell. Triangles, quadrilaterals,
and larger polygons can share a mesh. Cells may overlap. Hovering over an
overlap can return a separate result for each cell under the pointer.

For coordinate arrays, ``x_field``, ``y_field``, and ``z_field`` name the
generated columns and must be distinct. For mappings, dataframes, and sources
with columns, the constructor checks that the named x and y columns exist.
The z column is optional. Use ``connectivity_field`` to name the cell column
containing vertex references.

For positional references, you can pass a |ColumnDataSource| with no columns
and populate it before document validation. A web source such as
:class:`~bokeh.models.AjaxDataSource` can load its columns in the browser.
If you set ``vertex_id_field``, declare the ID and coordinate columns up front,
for example with ``data=dict(id=[], x=[], y=[])``. Use
``invalid_references="omit"`` to leave cells empty until their vertices arrive.
Once a web source has columns, both policies report missing required fields
when the mesh reads them.

To :ref:`draw the mesh <ug_basic_areas_meshes>`, use ``p.geometry(source=mesh)``.
BokehJS builds the virtual ``geometry`` field from the shared coordinates
and connectivity. The mesh also reserves ``xs``, ``ys``, and ``zs`` for virtual
fields. The ``zs`` field is available when the vertices have a z column.
If a stored cell column or record key uses a reserved name, document validation
reports a ``SHADOWED_MESH_FIELDS`` warning. Rename the field to use it directly on
the mesh, or read the original values through ``mesh.cells``. Selections
refer to cell rows and share the ``cells`` source's selection by default.

Using node IDs
~~~~~~~~~~~~~~

Pass any dataframe supported by |ColumnDataSource| to either child source.
If your cells refer to node IDs, set ``vertex_id_field`` to the column of
unique IDs in the vertex table. IDs can be strings or JavaScript-safe
integers. Reordering the vertex rows leaves the connectivity unchanged.
For large meshes with the same number of vertices per cell, use a
one-dimensional NumPy integer array for the IDs and a two-dimensional
NumPy integer array for connectivity. Python checks these arrays in bulk
at construction and during document validation.

In this example, each element has a hydraulic conductivity and each node
has an elevation and a concentration. Hover over a cell to see its
conductivity or over a node to see its measurements.

.. bokeh-plot:: __REPO__/examples/topics/mesh/dataframe_mesh.py
    :source-position: above

To :ref:`gather vertex values <ug_basic_data_gather>` for each cell in this
example, use ``gather(mesh.vertices, "elevation", indices=mesh.connectivity_field)``
with ``source=mesh``. The mesh resolves IDs only when the target of
``gather()`` is its own vertex source.

Updating a mesh
~~~~~~~~~~~~~~~

Patch, stream, or replace data on the child sources. In the dataframe example,
``mesh.vertices.patch({"X": [(0, 1.25)]})`` moves node 999 and repaints
all four cells. When streaming vertices with ``rollover``, use stable IDs
to keep cells attached to surviving vertices as their row positions change.

The server sends child-source changes in separate patches, including held
updates. With the default ``invalid_references="error"`` policy, invalid
intermediate references fail a render pass. For coordinated ID changes, add
new vertices first, update cell references, then remove old vertices. See
:bokeh-tree:`examples/server/app/mesh_updates.py` for a server example.

When replacing both tables with a smaller mesh, clear the cell rows first,
keeping the column names. Then replace the vertex data and finally the
cell data. This keeps old cells from referencing vertices you removed.

For independently arriving updates, set ``invalid_references="omit"`` to
leave cells with unresolved IDs or out-of-bounds indices empty. If vertex
columns temporarily differ in length, only rows present in all columns are
available. Cell row indices, attributes, selection and raw connectivity remain
intact. Cells render again when their references become valid. Duplicate IDs
and malformed reference types are errors under either policy.

.. _ug_basic_data_mesh_queries:

Query a mesh in JavaScript
~~~~~~~~~~~~~~~~~~~~~~~~~~

Pass the mesh to a :ref:`CustomJS callback <ug_interaction_js_callbacks_customjs>`
with ``args=dict(mesh=mesh)``. The following BokehJS methods work on the
whole mesh, including cells hidden by a renderer's filter.

* ``mesh.vertex_indices(i)`` returns the vertex row indices of cell ``i`` in
  connectivity order. Leave out ``i`` to get one array per cell. An omitted
  cell has an empty array. Editing these arrays leaves the mesh unchanged.
* ``mesh.edges()`` yields each distinct edge once as a pair of vertex row
  indices ``[a, b]``. It closes each polygon and keeps the direction in
  which it first encounters a shared edge. Use ``[...mesh.edges()]`` to
  collect the pairs in an array.
* ``mesh.edge_cells(a, b)`` returns the cell row indices that share the
  edge between vertex rows ``a`` and ``b``, in either direction. Each cell
  appears once, in source order. The result is an empty array if no cell
  has that edge. For example, a quadrilateral contributes its four sides
  and excludes both diagonals.
* ``mesh.edge_intersections(x0, y0, x1, y1)`` returns crossings in order
  from the start to the end of a line segment in data coordinates.
  Each result gives the vertex row indices ``a`` and ``b``, the crossing
  coordinates ``x`` and ``y``, the fraction ``t`` along the segment and the
  fraction ``u`` along the edge from ``a`` to ``b``.

The first cell in the dataframe example references node IDs
``[101, 205, 999]``. Calling ``mesh.vertex_indices(0)`` returns ``[2, 4, 0]``.
The edge between nodes 205 and 999 belongs to the first two cells, so
``mesh.edge_cells(4, 0)`` and ``mesh.edge_cells(0, 4)`` both return ``[0, 1]``.

To sample ``elevation`` along a horizontal section from x = 0 to x = 2,
use ``u`` to interpolate between the two endpoint values. Add this callback
before ``show(p)`` in the dataframe example, then tap the plot. The browser
console shows the x-coordinate and elevation at each crossing, along with
the conductivity of each adjacent cell.

.. code-block:: python

    from bokeh.models import CustomJS

    p.js_on_event("tap", CustomJS(args=dict(mesh=mesh), code="""
        const z = mesh.vertices.get("elevation")
        const k = mesh.cells.get("conductivity")
        const y = cb_obj.y
        for (const {a, b, x, u} of mesh.edge_intersections(0, y, 2, y)) {
            const cells = mesh.edge_cells(a, b)
            console.log(x, (1-u)*z[a] + u*z[b], cells.map(i => k[i]))
        }
    """))

``edge_cells()`` and ``edge_intersections()`` each build an index on first
use and reuse it until the mesh changes. ``edge_intersections()`` checks
only the distinct edges of cells whose bounding boxes touch the segment.
It includes endpoint touches, so a section through a vertex can return
several crossings at that point. Collinear edges and zero-length segments
give no crossings.

.. _ug_basic_data_linked_selection:

Linked selection
----------------

You can share selections between two plots if both of the plots use the same
|ColumnDataSource|:

.. bokeh-plot:: __REPO__/examples/interaction/linking/linked_brushing.py
    :source-position: above

.. _ug_basic_data_linked_selection_with_filtering:

Linked selection with filtered data
-----------------------------------

Using a |ColumnDataSource|, you can also have two plots that are based on the
same data but each use a different subset of that data. Both plots still share
selections and hovered inspections through the |ColumnDataSource| they are based
on.

The following example demonstrates this behavior:

* The second plot is a subset of the data of the first plot. The second plot
  uses an |IndexedSubset| to include only y values that are either greater than 250 or
  less than 100.
* If you make a selection with the ``BoxSelect`` tool in either plot, the
  selection is automatically reflected in the other plot as well.
* If you hover on a point in one plot, the corresponding point in the other plot
  is automatically highlighted as well, if it exists.

.. bokeh-plot:: __REPO__/examples/basic/data/linked_brushing_subsets.py
    :source-position: above

Other data types
----------------

You can also use Bokeh to render network graph data and geographical data. For
more information about how to set up the data for these types of plots, see
:ref:`ug_topics_graph` and :ref:`ug_topics_geo`.

.. _ug_basic_data_record_source:

Row dictionaries
~~~~~~~~~~~~~~~~

Use :class:`~bokeh.models.sources.RecordDataSource` when your data is already
organized as rows. Give it an ordered sequence of dictionaries with string
keys and Bokeh-serializable values. Pass the source to a glyph method and use
the dictionary keys as field names.

Use this source for small and moderate datasets. Bokeh serializes each row
dictionary separately. For large numeric datasets, |ColumnDataSource| can
transport whole arrays in binary form.

.. bokeh-plot:: __REPO__/examples/basic/data/record_source_in_memory.py
    :source-position: above

Field names are literal top-level keys. A field is available if any row
contains its key. BokehJS reads missing values as ``undefined`` and preserves
explicit nulls and nested values. An empty source can be plotted and filled
later. Use an |IndexedSubset| to filter a renderer. A |GroupFilter| matches
no rows when the group field is absent from every row. Selections are
shared between renderers that use the same source and refer to positions
in the full sequence.

Assign a new sequence to ``source.records`` to replace rows. Create a new
dictionary for each row whose values change. Bokeh compares the assigned
sequence with the current one, so editing a dictionary in place can go
undetected even if you assign a new list afterward. Use a |ColumnDataSource|
for streaming, patching, data tables, and edit tools.

The file readers use Python's standard library, so you can go from a file
to a plot even in an environment without a dataframe library.

Use :meth:`~bokeh.models.RecordDataSource.from_csv` to load a CSV
with a header row. Specify converters for numeric fields and any other
fields that need conversion. The remaining fields stay strings.

.. code-block:: python

    from datetime import datetime

    from bokeh.models import RecordDataSource
    from bokeh.plotting import figure, show
    from bokeh.sampledata.airport_weather import csv_path

    source = RecordDataSource.from_csv(
        csv_path,
        converters={"date": datetime.fromisoformat, "actual_max_temp": int},
    )
    plot = figure(x_axis_type="datetime")
    plot.scatter("date", "actual_max_temp", source=source)
    show(plot)

Pass ``delimiter="\t"`` for tab-separated files. See the
:bokeh-tree:`examples/basic/data/record_source_csv.py` example for a
complete plot that shows temperature departures and replaces the plotted
records when you select an airport.

Use :meth:`~bokeh.models.RecordDataSource.from_jsonl` to load a
file with one JSON object per line. Numbers, booleans, and other JSON
values retain their types.

.. code-block:: python

    from bokeh.models import RecordDataSource
    from bokeh.plotting import figure, show

    source = RecordDataSource.from_jsonl("record_dive_observations.jsonl")
    plot = figure()
    plot.scatter("depth", "cover", source=source)
    show(plot)

Both readers also accept gzip-compressed files with a ``.gz`` suffix,
such as ``airport_weather.csv.gz`` and ``record_dive_observations.jsonl.gz``.

In a BokehJS app, pass JSON Lines text to ``RecordDataSource.from_jsonl(text)``.
You can read the text from a browser ``File`` or a successful fetch response
with ``await file.text()`` or ``await response.text()``.
After editing records in place in BokehJS, call ``source.change.emit()``
to refresh plots and invalidate cached field values and expressions.

The JSON Lines example
(:bokeh-tree:`examples/basic/data/record_source_jsonl.py`) also filters rows
by review status.

.. |IndexedSubset| replace:: :class:`~bokeh.models.sources.IndexedSubset`
.. |Filter| replace:: :class:`~bokeh.models.filters.Filter`
.. |IndexFilter| replace:: :class:`~bokeh.models.filters.IndexFilter`
.. |BooleanFilter| replace:: :class:`~bokeh.models.filters.BooleanFilter`
.. |GroupFilter| replace:: :class:`~bokeh.models.filters.GroupFilter`
.. |CustomJSFilter| replace:: :class:`~bokeh.models.filters.CustomJSFilter`
.. |DataTable| replace:: :class:`~bokeh.models.widgets.tables.DataTable`

Custom indexed sources
~~~~~~~~~~~~~~~~~~~~~~

Custom sources based on :class:`~bokeh.models.sources.IndexedDataSource`
can expose logical records stored in formats other than columns. Glyphs,
filters, expressions, hover tools, and selection work with these records.
For implementation details, see :ref:`ug_advanced_extensions_indexed_sources`.

``ColumnDataSource`` remains the standard source for columns, patching,
streaming, tables, and edit tools.
