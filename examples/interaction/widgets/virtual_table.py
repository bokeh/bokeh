''' Display data source columns in a lightweight, virtualized table.

.. bokeh-example-metadata::
    :title: Virtual table
    :keywords: data, table, virtual
    :apis: bokeh.models.ColumnDataSource, bokeh.models.VirtualColumn, bokeh.models.VirtualTable
    :gallery: A table displaying 1,000 rows of dates and numbers, with selection and sorting.
'''

from datetime import datetime, timedelta
from random import randint, seed

from bokeh.io import show
from bokeh.models import ColumnDataSource, VirtualColumn, VirtualTable

seed(1)

N = 1000

data = dict(
    dates=[datetime(2014, 3, 1) + timedelta(days=i) for i in range(N)],
    downloads=[randint(0, 10_000) for _ in range(N)],
)
source = ColumnDataSource(data)

columns = [
    VirtualColumn(field="dates", title="Date", formatter="datetime", format="%Y-%m-%d"),
    VirtualColumn(field="downloads", title="Downloads", align="right", format="0,0"),
]
table = VirtualTable(source=source, columns=columns, selectable="checkbox", width=400, height=280)

show(table)
