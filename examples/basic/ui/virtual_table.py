''' A lightweight table with 100,000 rows of different types of data.

Only rows in the table's viewport are rendered, so scrolling, sorting,
filtering and selecting stay fast regardless of the number of rows. Pick
a region to filter rows, click a column title to sort, use the checkboxes,
Space or Enter to select rows, and double click a cell (or press F2) to
edit it.

.. bokeh-example-metadata::
    :title: Virtual table
    :keywords: table, virtual, rows, selection, sorting, filtering, editing
    :apis: bokeh.models.ColumnDataSource, bokeh.models.CustomJS, bokeh.models.GroupFilter, bokeh.models.IndexedSubset,
        bokeh.models.Select, bokeh.models.VirtualColumn, bokeh.models.VirtualTable
'''

import numpy as np

from bokeh.io import show
from bokeh.models import (
    AllIndices,
    ColumnDataSource,
    CustomJS,
    GroupFilter,
    IndexedSubset,
    Select,
    VirtualColumn,
    VirtualTable,
)
from bokeh.models.dom import HTML

N = 100_000

rng = np.random.default_rng(seed=1)

regions = np.array(["North", "South", "East", "West", "Central"])
products = np.array(["Widget", "Gadget", "Gizmo", "Doohickey", "Thingamajig"])
dates = np.datetime64("2026-01-01") + rng.integers(0, 365, size=N).astype("timedelta64[D]")
price = rng.lognormal(mean=3, sigma=0.8, size=N).round(2)
quantity = rng.integers(1, 100, size=N)
change = rng.normal(scale=5, size=N).round(2)

source = ColumnDataSource(data=dict(
    order=[f"ORD-{i:06d}" for i in range(N)],
    date=dates,
    region=rng.choice(regions, size=N).tolist(),
    product=rng.choice(products, size=N).tolist(),
    quantity=quantity,
    price=price,
    total=(price*quantity).round(2),
    change=change,
    change_color=np.where(change < 0, "firebrick", "seagreen").tolist(),
    shipped=(rng.random(size=N) < 0.7).tolist(),
))

view = IndexedSubset()

table = VirtualTable(
    source=source,
    view=view,
    columns=[
        VirtualColumn(field="order", title="Order", width=110, editable=False),
        VirtualColumn(field="date", title="Date", width=100, format="%b %d, %Y", formatter="datetime", editable=False),
        VirtualColumn(field="region", title="Region"),
        VirtualColumn(field="product", title="Product"),
        VirtualColumn(field="quantity", title="Qty", width=60, align="right"),
        VirtualColumn(field="price", title="Price", width=80, align="right", format="$0,0.00"),
        VirtualColumn(field="total", title="Total", width=100, align="right", format="$0,0.00"),
        VirtualColumn(field="change", title="Change", width=90, align="right", format="%+.2f%%", formatter="printf", text_color="change_color"),
        VirtualColumn(field="shipped", title="Shipped", width=80, align="center"),
    ],
    selectable="checkbox",
    show_index=True,
    editable=True,
    width=900,
    height=500,
)

info = HTML(f"<b>0</b> of <b>{N:,}</b> rows selected")
source.selected.js_on_change("indices", CustomJS(
    args=dict(info=info, n=N),
    code="""
    const selected = cb_obj.indices.length
    info.html = `<b>${selected.toLocaleString()}</b> of <b>${n.toLocaleString()}</b> rows selected`
    """,
))

select = Select(title="Region", value="All", options=["All", *regions.tolist()])
select.js_on_change("value", CustomJS(
    args=dict(
        view=view,
        all_rows=AllIndices(),
        region=GroupFilter(field_name="region", group=str(regions[0])),
    ),
    code="""
    if (cb_obj.value == "All") {
      view.filter = all_rows
    } else {
      region.group = cb_obj.value
      view.filter = region
    }
    """,
))

show([select, info, table]) # TODO column([select, info, table]) when HTML is a UIElement/UIFragment
