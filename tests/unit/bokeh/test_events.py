#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------
import pytest

from bokeh.core.serialization import Deserializer
from bokeh.document import Document
from bokeh.document.events import DocumentChangedEvent, MessageSentEvent
from bokeh.models import (
    Button,
    Calendar,
    Div,
    FileInput,
    Legend,
    LegendItem,
    LinearAxis,
    NumericInput,
    TextInput,
    XYPlot,
)
from bokeh.models.widgets.inputs import ClearInput

# Module under test
from bokeh import events # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

concrete_events = {v for v in globals().values() if isinstance(v, type) and issubclass(v, events.Event) and v.event_name is not None}
point_events = {v for v in globals().values() if isinstance(v, type) and issubclass(v, events.PointEvent)}

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class EventCallback:
    def __init__(self, attributes=[]) -> None:
        self.event_name = None
        self.attributes = attributes
        self.payload = {}

    def __call__(self, event):
        self.event_name = event.event_name
        self.payload = {attr:getattr(event, attr) for attr in self.attributes}

def test_event_metaclass() -> None:
    # All events currently in the namespace should be in the EVENT_CLASSES set
    assert len(concrete_events - set(events._CONCRETE_EVENT_CLASSES.values())) == 0

def test_common_decode_json() -> None:
    for event_name, event_cls in events._CONCRETE_EVENT_CLASSES.items():
        if event_name is None:
            continue # Skip abstract base class

        legend_item = LegendItem()

        if issubclass(event_cls, events.ButtonClick):
            model = Button()
        elif issubclass(event_cls, events.AxisClick):
            model = LinearAxis()
        elif issubclass(event_cls, events.LegendItemClick):
            model = Legend(items=[legend_item])
        elif issubclass(event_cls, events.ValueSubmit):
            model = TextInput()
        elif issubclass(event_cls, events.DayClick):
            model = Calendar()
        elif issubclass(event_cls, events.FileInputChange):
            model = FileInput()
        elif issubclass(event_cls, ClearInput):
            model = FileInput()
        else:
            model = XYPlot()

        entries = []
        if issubclass(event_cls, events.ModelEvent):
            entries.append(["model", model.ref])
        if issubclass(event_cls, events.LegendItemClick):
            entries.append(["item", legend_item.ref])
        if issubclass(event_cls, events.ValueSubmit):
            entries.append(["value", ""])
        if issubclass(event_cls, events.DayClick):
            entries.append(["date", "2024-03-15"])
        if issubclass(event_cls, events.FileInputChange):
            entries.append(["value", ""])
            entries.append(["filename", ""])
            entries.append(["mime_type", ""])
        if issubclass(event_cls, events.AxisClick):
            entries.append(["value", 0])
        if issubclass(event_cls, events.MenuItemClick):
            entries.append(["item", ""])
        if issubclass(event_cls, events.RangesUpdate):
            entries.append(["x0", 0.0])
            entries.append(["x1", 1.0])
            entries.append(["y0", 0.0])
            entries.append(["y1", 1.0])
        if issubclass(event_cls, events.SelectionGeometry):
            entries.append(["geometry", {}])
        if issubclass(event_cls, events.PointEvent):
            entries.append(["sx", 3])
            entries.append(["sy", -2])
            entries.append(["x", 10])
            entries.append(["y", 100])
            entries.append(["modifiers", dict(shift=False, ctrl=False, alt=False)])
        if issubclass(event_cls, events.MouseWheel):
            entries.append(["delta", 1.0])
        if issubclass(event_cls, events.Pan):
            entries.append(["delta_x", 1.0])
            entries.append(["delta_y", 1.0])
        if issubclass(event_cls, events.Pinch):
            entries.append(["scale", 1.0])
        if issubclass(event_cls, events.Rotate):
            entries.append(["rotation", 1.0])

        decoder = Deserializer(references=[model, legend_item])
        event = decoder.decode(dict(
            type="event",
            name=event_cls.event_name,
            values=dict(type="map", entries=entries),
        ))

        assert isinstance(event, events.Event)
        if isinstance(event, events.ModelEvent):
            assert event.model == model

def test_pointevent_subclass_decode_json() -> None:
    for event_cls in point_events:
        if event_cls.event_name is None:
            continue # Skip abstract base class

        model = XYPlot()

        decoder = Deserializer(references=[model])
        event = decoder.decode(dict(
            type="event",
            name=event_cls.event_name,
            values=dict(
                type="map",
                entries=[
                    ["model", dict(id=model.id)],
                    ["sx", 3],
                    ["sy", -2],
                    ["x", 10],
                    ["y", 100],
                ],
            ),
        ))

        assert event.model == model
        assert event.sx == 3
        assert event.sy == -2
        assert event.x == 10
        assert event.y == 100

def test_panevent_decode_json() -> None:
    model = XYPlot()

    decoder = Deserializer(references=[model])
    event = decoder.decode(dict(
        type="event",
        name=events.Pan.event_name,
        values=dict(
            type="map",
            entries=[
                ["model", dict(id=model.id)],
                ["delta_x", 0.1],
                ["delta_y", 0.3],
                ["sx", 3],
                ["sy", -2],
                ["x", 10],
                ["y", 100],
                ["modifiers", dict(shift=False, ctrl=False, alt=False)],
            ],
        ),
    ))

    assert event.model == model
    assert event.delta_x == 0.1
    assert event.delta_y == 0.3
    assert event.sx == 3
    assert event.sy == -2
    assert event.x == 10
    assert event.y == 100

def test_mousewheelevent_decode_json() -> None:
    """
    model = XYPlot()

    decoder = Deserializer(references=[model])
    event = decoder.decode(dict(
        type="event",
        name=events..event_name,
        values=dict(
            type="map",
            entries=[
                ["model", dict(id=model.id)],
            ],
        ),
    ))
    """

    model = XYPlot()

    decoder = Deserializer(references=[model])
    event = decoder.decode(dict(
        type="event",
        name=events.MouseWheel.event_name,
        values=dict(
            type="map",
            entries=[
                ["model", dict(id=model.id)],
                ["delta", -0.1],
                ["sx", 3],
                ["sy", -2],
                ["x", 10],
                ["y", 100],
                ["modifiers", dict(shift=False, ctrl=False, alt=False)],
            ],
        ),
    ))

    assert event.model == model
    assert event.delta == -0.1
    assert event.sx == 3
    assert event.sy == -2
    assert event.x == 10
    assert event.y == 100

def test_pinchevent_decode_json() -> None:
    model = XYPlot()

    decoder = Deserializer(references=[model])
    event = decoder.decode(dict(
        type="event",
        name=events.Pinch.event_name,
        values=dict(
            type="map",
            entries=[
                ["model", dict(id=model.id)],
                ["scale", 42],
                ["sx", 3],
                ["sy", -2],
                ["x", 10],
                ["y", 100],
                ["modifiers", dict(shift=False, ctrl=False, alt=False)],
            ],
        ),
    ))

    assert event.model == model
    assert event.scale == 42
    assert event.sx == 3
    assert event.sy == -2
    assert event.x == 10
    assert event.y == 100

def test_event_constructor_button() -> None:
    model = Button()
    event = events.ModelEvent(model)
    assert event.model == model

def test_event_constructor_div() -> None:
    model = Div()
    event = events.ModelEvent(model)
    assert event.model == model

def test_event_constructor_plot() -> None:
    model = XYPlot()
    event = events.ModelEvent(model)
    assert event.model == model

def test_buttonclick_constructor_button() -> None:
    model = Button()
    event = events.ButtonClick(model)
    assert event.model == model

def test_buttonclick_constructor_div() -> None:
    with pytest.raises(ValueError):
        events.ButtonClick(Div())

def test_buttonclick_constructor_plot() -> None:
    with pytest.raises(ValueError):
        events.ButtonClick(XYPlot())

@pytest.mark.parametrize("model", [TextInput, NumericInput])
def test_valuesubmit_constructor_input_widget(model: type[TextInput | NumericInput]) -> None:
    widget = model()
    event = events.ValueSubmit(widget, "1")
    assert event.model == widget
    assert event.value == "1"

def test_valuesubmit_constructor_button() -> None:
    with pytest.raises(ValueError):
        events.ValueSubmit(Button(), "1") # type: ignore[arg-type]

def test_dayclick_constructor_calendar() -> None:
    calendar = Calendar()
    event = events.DayClick(calendar, "2024-03-15")
    assert event.model == calendar
    assert event.date == "2024-03-15"

def test_dayclick_constructor_button() -> None:
    with pytest.raises(ValueError):
        events.DayClick(Button(), "2024-03-15") # type: ignore[arg-type]

def test_lodstart_constructor_button() -> None:
    with pytest.raises(ValueError):
        events.LODStart(Button())

def test_lodstart_constructor_div() -> None:
    with pytest.raises(ValueError):
        events.LODStart(Div())

def test_lodstart_constructor_plot() -> None:
    model = XYPlot()
    event = events.LODStart(model)
    assert event.model == model

def test_lodend_constructor_button() -> None:
    with pytest.raises(ValueError):
        events.LODEnd(Button())

def test_lodend_constructor_div() -> None:
    with pytest.raises(ValueError):
        events.LODEnd(Div())

def test_lodend_constructor_plot() -> None:
    model = XYPlot()
    event = events.LODEnd(model)
    assert event.model == model


def test_plotevent_constructor_button() -> None:
    with pytest.raises(ValueError):
        events.PlotEvent(Button())

def test_plotevent_constructor_div() -> None:
    with pytest.raises(ValueError):
        events.PlotEvent(Div())

def test_plotevent_constructor_plot() -> None:
    model = XYPlot()
    event = events.PlotEvent(model)
    assert event.model == model

def test_pointEvent_constructor_plot() -> None:
    model = XYPlot()
    event = events.PointEvent(model, sx=3, sy=-2, x=10, y=100, modifiers=events.KeyModifiers(shift=False, ctrl=False, alt=False))
    assert event.model == model
    assert event.sx == 3
    assert event.sy == -2
    assert event.x == 10
    assert event.y == 100

def test_pointevent_constructor_missing_args() -> None:
    model = XYPlot()
    with pytest.raises(TypeError):
         events.PointEvent(model)

def test_pointevent_constructor_button() -> None:
    with pytest.raises(ValueError):
        events.PointEvent(Button(), sx=3, sy=-2, x=10, y=100, modifiers=events.KeyModifiers(shift=False, ctrl=False, alt=False))

def test_pointevent_constructor_div() -> None:
    with pytest.raises(ValueError):
        events.PointEvent(Div(), sx=3, sy=-2, x=10, y=100, modifiers=events.KeyModifiers(shift=False, ctrl=False, alt=False))

def test_pointevent_subclass_constructor_plot() -> None:
    model = XYPlot()
    for subcls in point_events:
        event = subcls(model, sx=3, sy=-2, x=10, y=100)
        assert event.model == model
        assert event.sx == 3
        assert event.sy == -2
        assert event.x == 10
        assert event.y == 100

def test_pointevent_subclass_constructor_button() -> None:
    model = Button()
    for subcls in point_events:
        with pytest.raises(ValueError):
            subcls(model, sx=3, sy=-2, x=10, y=100)

def test_pointevent_subclass_constructor_div() -> None:
    model = Div()
    for subcls in point_events:
        with pytest.raises(ValueError):
            subcls(model, sx=3, sy=-2, x=10, y=100)

# Testing event callback invocation

def test_buttonclick_event_callbacks() -> None:
    button = Button()
    test_callback = EventCallback()
    button.on_event(events.ButtonClick, test_callback)
    assert test_callback.event_name is None
    button._trigger_event(events.ButtonClick(button))
    assert test_callback.event_name == events.ButtonClick.event_name

def test_atomic_plot_event_callbacks() -> None:
    plot = XYPlot()
    for event_cls in [events.LODStart, events.LODEnd]:
        test_callback = EventCallback()
        plot.on_event(event_cls, test_callback)
        assert test_callback.event_name is None
        plot._trigger_event(event_cls(plot))
        assert test_callback.event_name == event_cls.event_name


def test_pointevent_callbacks() -> None:
    plot = XYPlot()
    payload = dict(sx=3, sy=-2, x=10, y=100)
    for event_cls in point_events:
        test_callback = EventCallback(['sx','sy','x','y'])
        plot.on_event(event_cls, test_callback)
        assert test_callback.event_name is None
        plot._trigger_event(event_cls(plot, **payload))
        assert test_callback.event_name == event_cls.event_name
        assert test_callback.payload == payload

def test_mousewheel_callbacks() -> None:
    plot = XYPlot()
    payload = dict(sx=3, sy=-2, x=10, y=100, delta=5, modifiers=events.KeyModifiers(shift=False, ctrl=False, alt=False))
    test_callback = EventCallback(['sx','sy','x','y', 'delta','modifiers'])
    plot.on_event(events.MouseWheel, test_callback)
    assert test_callback.event_name is None
    plot._trigger_event(events.MouseWheel(plot, **payload))
    assert test_callback.event_name == events.MouseWheel.event_name
    assert test_callback.payload == payload

def test_pan_callbacks() -> None:
    plot = XYPlot()
    payload = dict(sx=3, sy=-2, x=10, y=100, delta_x=2, delta_y=3.2, modifiers=events.KeyModifiers(shift=False, ctrl=False, alt=False))
    test_callback = EventCallback(['sx','sy','x','y', 'delta_x', 'delta_y', 'modifiers'])
    plot.on_event(events.Pan, test_callback)
    assert test_callback.event_name is None
    plot._trigger_event(events.Pan(plot, **payload))
    assert test_callback.event_name == events.Pan.event_name
    assert test_callback.payload == payload

def test_pinch_callbacks() -> None:
    plot = XYPlot()
    payload = dict(sx=3, sy=-2, x=10, y=100, scale=42, modifiers=events.KeyModifiers(shift=False, ctrl=False, alt=False))
    test_callback = EventCallback(['sx','sy','x','y', 'scale','modifiers'])
    plot.on_event(events.Pinch, test_callback)
    assert test_callback.event_name is None
    plot._trigger_event(events.Pinch(plot, **payload))
    assert test_callback.event_name == events.Pinch.event_name
    assert test_callback.payload == payload

def test_FileInput_clear() -> None:
    file_input = FileInput()
    doc = Document()
    doc.add_root(file_input)

    collected_events: list[DocumentChangedEvent] = []
    def on_change(event: DocumentChangedEvent) -> None:
        collected_events.append(event)
    doc.on_change(on_change)

    file_input.clear()

    assert len(collected_events) == 1
    [event] = collected_events

    assert isinstance(event, MessageSentEvent)
    assert event.msg_type == "bokeh_event"
    assert isinstance(event.msg_data, ClearInput)
    assert event.msg_data.model == file_input

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
