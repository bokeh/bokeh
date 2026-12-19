''' Select ranges of days in a standalone calendar.

.. bokeh-example-metadata::
    :title: Calendar
    :keywords: calendar, date, range
    :apis: bokeh.models.Calendar, bokeh.models.CustomJS, bokeh.events.DayClick
    :gallery: A calendar for choosing multiple ranges of days.
'''

from bokeh.events import DayClick
from bokeh.io import show
from bokeh.models import Calendar, CustomJS

calendar = Calendar(
    mode="ranges",
    selection=[("2019-09-02", "2019-09-06"), ("2019-09-16", "2019-09-20")],
    min_date="2019-08-01",
    max_date="2019-10-30",
)
calendar.js_on_change("selection", CustomJS(code="""
    console.log("calendar: selection=" + JSON.stringify(this.selection), this.toString())
"""))
calendar.js_on_event(DayClick, CustomJS(code="""
    console.log("calendar: clicked " + cb_obj.date)
"""))

show(calendar)
