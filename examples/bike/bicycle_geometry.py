""" Side-view drawings of bicycle frames with labeled geometry.

Reads ``bicycle_geometry.json`` and draws a bicycle (wheels, frame, fork and
an illustrative saddle and cockpit) for the selected brand, model and frame size,
with dimension arrows for the manufacturer's geometry values. With no bike selected
(the default), a generic frame shows what each dimension measures.
The table lists every parameter, and unchecking one hides it in the drawing.

Each entry of ``bikes`` in the JSON file describes one model::

    {
      "manufacturer": "...", "model": "...", "year": 2025, "category": "...",
      "source": {"url": "...", ...},
      "defaults": {...},    # optional, values shared by all sizes
      "sizes": [{"size_label": "54", ...}, ...]
    }

Per-size values override ``defaults``. Lengths are in mm, angles in degrees.

Required: ``size_label``, ``stack``, ``reach``, ``head_tube_length``,
``head_tube_angle``, ``seat_tube_length``, ``seat_tube_angle``, ``chainstay``,
and any two of ``bb_drop``, ``fork_offset``, ``fork_length`` (axle to crown)
and ``wheelbase``, which place the front axle. The other two are derived.

Optional: ``effective_top_tube``, ``actual_top_tube`` (head tube top to seat
tube top), ``seat_tube_effective``,
``front_center``, ``bb_height`` and ``trail`` (all derived if missing),
``down_tube``, ``seat_tube_measure`` (``"c-t"``, the default, or ``"c-c"``),
``rider_height_min`` and ``rider_height_max`` (cm), ``wheel_size``
(``"700c"``, the default, or ``"650b"``), ``tire_width`` and
``lower_headset_stack`` (head tube bottom to fork crown).

Derived values are drawn in red and marked with "≈".

"""
from __future__ import annotations

import json
from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass, is_dataclass
from math import atan2, cos, hypot, pi, radians, sin, sqrt, tan
from pathlib import Path
from types import NoneType, UnionType
from typing import Any, Literal, NamedTuple, get_args, get_origin, get_type_hints

from bokeh.io import save
from bokeh.layouts import column, row
from bokeh.models import (
    ArrowHead,
    Column,
    ColumnDataSource,
    CustomJS,
    DataTable,
    HoverTool,
    LinearAxis,
    NormalHead,
    Range1d,
    Select,
    StringFormatter,
    Switch,
    TableColumn,
)
from bokeh.plotting import figure


class Point(NamedTuple):
    """ A point or a vector in the drawing, in mm. """
    x: float
    y: float


def points(*coords: tuple[float, float]) -> list[Point]:
    return [Point(x, y) for x, y in coords]


def outline_xy(points: Sequence[Point]) -> tuple[list[float], list[float]]:
    """ Split points into their x and y coordinates. """
    return [p.x for p in points], [p.y for p in points]


type FrontEndKey = Literal["bb_drop", "fork_offset", "fork_length", "wheelbase"]
type Columns = dict[str, list[Any]]   # ColumnDataSource data
type Drawing = dict[str, Columns]     # source name -> data

# Defaults for values manufacturers rarely publish.
RIM_RADIUS = {"700c": 311.0, "650b": 292.0}  # ISO bead seat diameter / 2
TIRE_WIDTH = 40.0
LOWER_HEADSET_STACK = 12.0


@dataclass(frozen=True, kw_only=True)
class Geometry:
    """ One frame size, with its model's ``defaults`` applied. Lengths are in
    mm, angles in degrees. """
    size_label: str
    stack: float
    reach: float
    head_tube_length: float
    head_tube_angle: float
    seat_tube_length: float   # measured as given by ``seat_tube_measure``
    seat_tube_angle: float
    chainstay: float
    # Any two of these place the front axle; the other two are derived.
    bb_drop: float | None = None
    fork_offset: float | None = None
    fork_length: float | None = None        # axle to crown
    wheelbase: float | None = None
    # Published values, derived if missing.
    effective_top_tube: float | None = None
    actual_top_tube: float | None = None    # head tube top to seat tube top
    seat_tube_effective: float | None = None
    front_center: float | None = None
    bb_height: float | None = None
    trail: float | None = None
    # Other published values.
    down_tube: float | None = None
    fork_offset_min: float | None = None    # when the fork offset is published as a range
    fork_offset_max: float | None = None
    rider_height_min: float | None = None   # cm
    rider_height_max: float | None = None   # cm
    # Details that change how the frame is drawn.
    seat_tube_measure: Literal["c-t", "c-c"] = "c-t"
    wheel_size: Literal["700c", "650b"] = "700c"
    tire_width: float = TIRE_WIDTH
    lower_headset_stack: float = LOWER_HEADSET_STACK  # head tube bottom to fork crown


@dataclass(frozen=True, kw_only=True)
class Source:
    url: str | None
    file: str
    notes: str | None = None


@dataclass(frozen=True, kw_only=True)
class Bike:
    """ One model, as listed in ``bikes``. """
    manufacturer: str
    model: str
    year: int | None
    category: str
    source: Source
    sizes: list[Geometry]


@dataclass(frozen=True, kw_only=True)
class Units:
    length: str
    angle: str
    rider_height: str


@dataclass(frozen=True, kw_only=True)
class Catalog:
    units: Units
    bikes: list[Bike]


def from_json(tp: Any, value: Any, path: str = "") -> Any:
    """ Convert parsed JSON ``value`` to type ``tp``: dataclasses (from objects),
    lists, optional values, literals and primitives, checking types on the way. """
    def fail(expected: str) -> ValueError:
        return ValueError(f"{path or 'value'}: expected {expected}, got {value!r}")

    if isinstance(tp, type) and is_dataclass(tp):
        if not isinstance(value, dict):
            raise fail(f"an object for {tp.__name__}")
        hints = get_type_hints(tp)
        if unknown := value.keys() - hints.keys():
            raise ValueError(f"{path or tp.__name__}: unknown {', '.join(sorted(unknown))}")
        fields = {key: from_json(hints[key], item, f"{path}.{key}" if path else key) for key, item in value.items()}
        try:
            return tp(**fields)
        except TypeError as e:  # missing fields
            raise ValueError(f"{path or tp.__name__}: {e}") from e
    origin, args = get_origin(tp), get_args(tp)
    if origin is list:
        if not isinstance(value, list):
            raise fail("a list")
        return [from_json(args[0], item, f"{path}[{i}]") for i, item in enumerate(value)]
    if origin is UnionType:  # only ``X | None`` is used
        return None if value is None else from_json(next(arg for arg in args if arg is not NoneType), value, path)
    if origin is Literal:
        if value not in args:
            raise fail(" or ".join(map(repr, args)))
        return value
    if tp is float:
        if not isinstance(value, int | float) or isinstance(value, bool):
            raise fail("a number")
        return value
    if not isinstance(value, tp):
        raise fail(f"a {tp.__name__}")
    return value


def load_catalog_file(path: Path) -> Catalog:
    """ Read the JSON file, applying each model's ``defaults`` to its sizes. """
    data = json.loads(path.read_text())
    for bike in data["bikes"]:
        defaults = bike.pop("defaults", {})
        bike["sizes"] = [{**defaults, **size} for size in bike["sizes"]]
    return from_json(Catalog, data)


HERE = Path(__file__).parent
CATALOG = load_catalog_file(HERE / "bicycle_geometry.json")

GROUND_DEPTH = 25.0  # of the hatched band drawn below the ground line
ARC_RADIUS = 110.0   # of the head and seat angle arcs

# Frame details that geometry tables don't cover.
SEAT_TUBE_EXTENSION = 15.0  # top tube's axis to the top of the seat tube

# Illustrative parts, not part of the frame geometry.
HEADSET_COVER = 8.0
SPACERS = [10.0, 10.0]
STEM_CLAMP = 40.0  # height of the stem's steerer clamp
STEM_LENGTH = 100.0
STEM_ANGLE = -6.0
# Side profiles of a modern road saddle and an integrated cockpit, in mm. Each
# is relative to its clamp: the saddle's to the rails' clamp, the bar's and the
# hood's to the stem's bar clamp.
SADDLE = points(  # tail to nose along the top, then back along the shell
    (-127, 45), (-70, 44), (8, 42), (101, 42), (120, 38), (126, 33), (120, 27), (75, 26),
    (49, 24), (8, 18), (-29, 10), (-49, 9), (-70, 17), (-96, 27), (-117, 38),
)
SADDLE_RAILS = points((60, 27), (49, 22), (29, 11), (8, 4), (-23, 0), (-47, 4))
HANDLEBAR = points(  # flared tops, then a drop sweeping back: reach ~85 mm, drop ~130 mm
    (0, 0), (47, 8), (73, 9), (86, 2), (83, -22), (70, -48), (39, -87), (-5, -112), (-28, -127),
)
HOOD = points(  # brake/shift hood with a tall horn, on the front of the bar
    (83, 35), (104, 46), (120, 59), (127, 74), (135, 81), (151, 81), (161, 72), (165, 61),
    (161, 51), (146, 35), (138, 17), (125, 7), (99, 2), (80, 10),
)
LEVER = points((140, 20), (142, -6), (140, -32), (133, -57), (121, -79), (106, -96))  # curves back to the drop
PADDLE = points(  # shift paddle, sticking out behind the brake lever 2/3 of the way down
    (138, -46), (121, -40), (116, -43), (111, -54), (113, -58), (130, -66),
)

FRAME_COLOR = "#b4bcc2"
PART_COLOR = "#e3e8ea"
TAPE_COLOR = "#9aa4aa"  # saddle and bar tape
HOOD_COLOR = "#7b858b"
SPACER_COLOR = "#d0d6d9"
PADDLE_COLOR = "#59636a"
WHEEL_COLOR = "#eceff1"
DIM_COLOR = "#2c3e50"
DERIVED_COLOR = "#c0392b"
HOVER_COLOR = "#1e88e5"  # highlighted arrows and labels

# Drawn when no bike is selected, with labels but no values.
GENERIC = Geometry(
    size_label="", stack=570, reach=380, head_tube_length=140, head_tube_angle=72,
    seat_tube_length=520, seat_tube_angle=73.5, chainstay=420, bb_drop=70, fork_offset=50,
    down_tube=620,
)

FRONT_END: tuple[FrontEndKey, ...] = ("bb_drop", "fork_offset", "fork_length", "wheelbase")


def add(p: Point, v: Point, k: float = 1.0) -> Point:
    return Point(p.x + k*v.x, p.y + k*v.y)


def dot(a: Point, b: Point) -> float:
    return a.x*b.x + a.y*b.y


def bisect(f: Callable[[float], float], lo: float, hi: float) -> float:
    if f(lo)*f(hi) > 0:
        raise ValueError("no solution in range")
    for _ in range(60):
        mid = (lo + hi)/2
        if f(lo)*f(mid) <= 0:
            hi = mid
        else:
            lo = mid
    return (lo + hi)/2


def resolve_front_end(g: Geometry, crown: Point, u: Point, n: Point) -> tuple[dict[str, float], set[str], Point]:
    """ Place the front axle from any two of BB drop, fork offset, fork length and wheelbase.

    The front axle is ``crown + fork_length*u + fork_offset*n`` and sits level
    with the rear axle, ``bb_drop`` above the BB. Returns all four values.
    """
    known = {key: value for key in FRONT_END if (value := getattr(g, key)) is not None}
    if len(known) < 2:
        raise ValueError(f"need two of {', '.join(FRONT_END)}; got {', '.join(known) or 'none'}")
    given = dict(list(known.items())[:2])

    def rear_x(drop: float) -> float:
        return -sqrt(g.chainstay**2 - drop**2)

    def fork_at(drop: float, offset: float | None = None, length: float | None = None) -> tuple[float, float]:
        """ Complete (offset, length) so that the front axle is at height ``drop``. """
        if offset is not None:
            return offset, (crown.y + offset*n.y - drop)/-u.y
        assert length is not None
        return (drop - crown.y - length*u.y)/n.y, length

    def front_axle(offset: float, length: float) -> Point:
        return add(add(crown, u, length), n, offset)

    offset, length = given.get("fork_offset"), given.get("fork_length")
    if "bb_drop" in given:
        drop = given["bb_drop"]
        if "wheelbase" in given:
            rel = Point(rear_x(drop) + given["wheelbase"] - crown.x, drop - crown.y)
            offset, length = dot(rel, n), dot(rel, u)
        else:
            offset, length = fork_at(drop, offset, length)
    elif offset is not None and length is not None:
        drop = front_axle(offset, length).y
    else:  # wheelbase and one of offset/length
        def residual(drop: float) -> float:
            front = front_axle(*fork_at(drop, offset, length))
            return front.x - rear_x(drop) - given["wheelbase"]
        drop = bisect(residual, 0.0, min(150.0, g.chainstay - 1))
        offset, length = fork_at(drop, offset, length)

    assert offset is not None and length is not None
    front = front_axle(offset, length)
    return dict(
        bb_drop=drop,
        fork_offset=offset,
        fork_length=length,
        wheelbase=front.x - rear_x(drop),
    ), {key for key in FRONT_END if key not in known}, front


def stroke(points: list[Point], widths: list[float]) -> tuple[list[float], list[float]]:
    """ Outline of a polyline with varying width and round ends, as a polygon. """
    count = len(points)
    normals: list[Point] = []
    for i in range(count):
        a, b = points[max(i - 1, 0)], points[min(i + 1, count - 1)]
        length = hypot(b.x - a.x, b.y - a.y)
        normals.append(Point(-(b.y - a.y)/length, (b.x - a.x)/length))

    def cap(center: Point, radius: float, start: float) -> list[Point]:
        angles = (start - pi*k/8 for k in range(1, 8))
        return [add(center, Point(cos(a), sin(a)), radius) for a in angles]

    left = [add(p, m, w/2) for p, m, w in zip(points, normals, widths)]
    right = [add(p, m, -w/2) for p, m, w in zip(points, normals, widths)]
    end_angle = atan2(normals[-1].y, normals[-1].x)
    start_angle = atan2(normals[0].y, normals[0].x) + pi
    outline = [
        *left, *cap(points[-1], widths[-1]/2, end_angle),
        *reversed(right), *cap(points[0], widths[0]/2, start_angle),
    ]
    return outline_xy(outline)


def tube(p0: Point, p1: Point, w0: float, w1: float) -> tuple[list[float], list[float]]:
    return stroke([p0, p1], [w0, w1])


def intersect(p: Point, d: Point, q: Point, e: Point) -> Point:
    """ Intersection of the lines through ``p`` along ``d`` and through ``q`` along ``e``. """
    t = ((q.x - p.x)*e.y - (q.y - p.y)*e.x)/(d.x*e.y - d.y*e.x)
    return add(p, d, t)


def band(p0: Point, p1: Point, w0: float, w1: float, cut: tuple[Point, Point] | None = None) -> tuple[list[float], list[float]]:
    """ Outline of a tube with flat ends, with the end at ``p1`` optionally cut
    along the line through ``cut[0]`` along ``cut[1]``. """
    length = hypot(p1.x - p0.x, p1.y - p0.y)
    m = Point(-(p1.y - p0.y)/length, (p1.x - p0.x)/length)
    corners: list[Point] = []
    for side in (1, -1):
        a, b = add(p0, m, side*w0/2), add(p1, m, side*w1/2)
        if cut is not None:
            b = intersect(a, Point(b.x - a.x, b.y - a.y), *cut)
        corners += [a, b] if side == 1 else [b, a]
    return outline_xy(corners)


def build(g: Geometry, show_values: bool = True) -> Drawing:
    """ Drawing of a frame size, with or without the values of its dimensions. """
    hta, sta = radians(g.head_tube_angle), radians(g.seat_tube_angle)
    u = Point(cos(hta), -sin(hta))      # down the steering axis
    n = Point(sin(hta), cos(hta))       # forward, perpendicular to steering axis
    st = Point(-cos(sta), sin(sta))     # up the seat tube
    st_n = Point(sin(sta), cos(sta))    # forward, perpendicular to seat tube

    rim_radius = RIM_RADIUS[g.wheel_size]
    wheel_radius = rim_radius + g.tire_width

    bb = Point(0, 0)
    ht_top = Point(g.reach, g.stack)
    ht_bottom = add(ht_top, u, g.head_tube_length)
    crown = add(ht_bottom, u, g.lower_headset_stack)

    front_end, derived, front = resolve_front_end(g, crown, u, n)
    drop, offset = front_end["bb_drop"], front_end["fork_offset"]
    rear = Point(-sqrt(g.chainstay**2 - drop**2), drop)
    axle_on_axis = add(crown, u, front_end["fork_length"])
    ground = drop - wheel_radius

    # The top tube's axis meets the seat axis at ``tt_seat`` from the BB (center
    # to center), a little below the top of the seat tube (center to top). Its
    # top edge runs from the top of the seat tube to the top of the head tube.
    seat_tube_measure = g.seat_tube_measure
    if seat_tube_measure == "c-c":
        tt_seat = g.seat_tube_length
        seat_tube_top = tt_seat + SEAT_TUBE_EXTENSION
    else:
        seat_tube_top = g.seat_tube_length
        tt_seat = seat_tube_top - SEAT_TUBE_EXTENSION
    st_top = add(bb, st, seat_tube_top)

    # Shown values: official where given, otherwise derived from the drawing.
    values: dict[str, float] = {key: value for key, value in asdict(g).items() if isinstance(value, int | float)}
    values.update({key: front_end[key] for key in derived})
    steering_ground = add(ht_top, u, (g.stack - ground)/sin(hta))
    for key, value in [
        ("effective_top_tube", g.reach + g.stack/tan(sta)),
        ("actual_top_tube", hypot(ht_top.x - st_top.x, ht_top.y - st_top.y)),
        ("seat_tube_cc", tt_seat),
        ("seat_tube_ct", seat_tube_top),
        ("seat_tube_effective", g.stack/sin(sta)),
        ("front_center", hypot(*front)),
        ("bb_height", wheel_radius - drop),
        ("trail", steering_ground.x - front.x),
    ]:
        if key == f"seat_tube_{seat_tube_measure.replace('-', '')}":
            values[key] = g.seat_tube_length
        elif key not in values:
            values[key] = value
            derived.add(key)

    if (down_tube := g.down_tube) is not None:
        dt_end = point_on_axis_at_distance(ht_top, u, down_tube, g.head_tube_length)
    else:
        dt_end = add(ht_bottom, u, -30)

    # --- wheels and joints ---------------------------------------------------
    wheels: Columns = dict(
        x=[rear.x, front.x], y=[rear.y, front.y],
        inner_radius=[rim_radius]*2, outer_radius=[wheel_radius]*2,
    )
    joints: Columns = dict(
        x=[rear.x, front.x, 0.0, 0.0],
        y=[rear.y, front.y, 0.0, 0.0],
        radius=[7, 7, 32, 23.5],  # axles; T47 bottom bracket shell and its 47 mm bore
        fill_color=["white", "white", FRAME_COLOR, "white"],
        line_color=[DIM_COLOR, DIM_COLOR, FRAME_COLOR, DIM_COLOR],
    )

    # --- frame and fork ------------------------------------------------------
    # The top tube, and the seat and head tubes flush with its top edge.
    tt_dir = Point(ht_top.x - st_top.x, ht_top.y - st_top.y)
    tt_len = hypot(*tt_dir)
    tt_down = Point(tt_dir.y/tt_len, -tt_dir.x/tt_len)
    top_edge = (st_top, tt_dir)
    top_tube_outline = [st_top, ht_top, add(ht_top, tt_down, 38), add(st_top, tt_down, 30)]
    blade = [add(add(crown, u, t*front_end["fork_length"]), n, offset*t**3) for t in (i/12 for i in range(13))]
    shapes = [
        tube(bb, rear, 30, 16),                                  # chainstay
        tube(rear, add(bb, st, tt_seat - 25), 14, 22),           # seatstay
        band(bb, st_top, 40, 32, cut=top_edge),                  # seat tube
        outline_xy(top_tube_outline),                            # top tube
        tube(bb, dt_end, 56, 48),                                # down tube
        band(ht_bottom, ht_top, 54, 44, cut=top_edge),           # head tube
        tube(ht_bottom, add(crown, u, 20), 54, 46),              # fork crown
        stroke(blade, [40 - 24*i/12 for i in range(13)]),        # fork blade
    ]
    frame: Columns = dict(xs=[s[0] for s in shapes], ys=[s[1] for s in shapes])

    # --- illustrative parts: seatpost, saddle, stem and handlebar -----------
    height_min, height_max = g.rider_height_min, g.rider_height_max
    if height_min is not None and height_max is not None:
        rider_height = 10*(height_min + height_max)/2
        saddle_height = 0.883*0.47*rider_height  # LeMond, inseam ~ 0.47 height
    else:
        saddle_height = g.seat_tube_length + 200
    clamp = add(bb, st, saddle_height - 43)  # rails' clamp, 43 mm below the saddle's top
    # Headset cover and spacers on the head tube, then the stem's steerer clamp.
    stack_up = [HEADSET_COVER, *SPACERS]
    stem_bottom = add(ht_top, u, -sum(stack_up))
    stem_top = add(stem_bottom, u, -STEM_CLAMP)
    steerer = add(stem_bottom, u, -STEM_CLAMP/2)
    stem_angle = radians(90 - g.head_tube_angle + STEM_ANGLE)
    stem_dir = Point(cos(stem_angle), sin(stem_angle))
    stem_up = Point(-stem_dir.y, stem_dir.x)
    bar = add(steerer, stem_dir, STEM_LENGTH)

    def at(points: list[Point], origin: Point) -> list[Point]:
        return [add(origin, d) for d in points]

    def shape(points: list[Point], origin: Point) -> tuple[list[float], list[float]]:
        return outline_xy(at(points, origin))

    def disc(center: Point, radius: float) -> tuple[list[float], list[float]]:
        return shape([Point(radius*cos(pi*k/12), radius*sin(pi*k/12)) for k in range(24)], center)

    headset: list[tuple[tuple[list[float], list[float]], str]] = []
    for i, height in enumerate(stack_up):
        start = add(ht_top, u, -sum(stack_up[:i]))
        width = 44 if i == 0 else 38
        color = FRAME_COLOR if i == 0 else [PART_COLOR, SPACER_COLOR][i % 2]
        headset.append((band(start, add(start, u, -height), width, 38 if i == 0 else width), color))

    # The stem's top is flush with its steerer clamp, and it ends rounded at the bar.
    stem_end = [add(bar, Point(cos(a), sin(a)), 14) for a in (atan2(stem_up.y, stem_up.x) - pi*k/8 for k in range(9))]
    stem = outline_xy([
        add(stem_bottom, n, -21), add(stem_top, n, -21), add(stem_top, n, 21), *stem_end,
    ])

    parts_shapes = [
        (stroke([add(st_top, st, -30), add(clamp, st, -45), add(clamp, Point(-6, -12))], [27, 27, 22]), PART_COLOR),  # seatpost
        (disc(add(clamp, Point(-4, -6)), 15), PART_COLOR),                                     # seatpost head
        (stroke(at(SADDLE_RAILS, clamp), [7]*len(SADDLE_RAILS)), PART_COLOR),            # saddle rails
        (shape(SADDLE, clamp), TAPE_COLOR),                                              # saddle
        *headset,                                                                        # cover and spacers
        (stem, PART_COLOR),                                                              # stem
        (stroke(at(HANDLEBAR, bar), [28]*len(HANDLEBAR)), TAPE_COLOR),                   # handlebar
        (shape(PADDLE, bar), PADDLE_COLOR),                                              # shift paddle
        (stroke(at(LEVER, bar), [18, 15, 13, 12, 10, 8]), HOOD_COLOR),                   # brake lever
        (shape(HOOD, bar), HOOD_COLOR),                                                  # hood
    ]
    parts: Columns = dict(
        xs=[s[0] for s, _ in parts_shapes], ys=[s[1] for s, _ in parts_shapes],
        color=[c for _, c in parts_shapes],
    )

    # --- dimension arrows ----------------------------------------------------
    # Each arrow, label, guide and arc lists the parameters (``params``) it shows;
    # it's hidden when all of them are turned off in the table. Guides shared by
    # every parameter have none and are always shown.
    #
    # Guides of different parameters along the same ``line`` start at the same
    # point and only differ in length, so only the longest one that's turned on
    # is drawn, instead of overlapping dashes.
    # Arrows carry their labels: along the arrow (``text``) or horizontally
    # beside it (``side_text``), each also with only the value (``value_text``).
    # Offsets are in mm here, and converted to screen pixels in ``make_plot()``.
    arrows: Columns = dict(
        x0=[], y0=[], x1=[], y1=[], color=[], params=[],
        text=[], value_text=[], side_text=[], side_value_text=[],
        normal_offset=[], x_offset=[], y_offset=[],
    )
    guides: Columns = dict(xs=[], ys=[], params=[], line=[], length=[])
    table: Columns = dict(key=[], name=[], value=[], color=[])

    def guide(*pts: Point, params: list[str], line: str | None = None) -> None:
        xs, ys = outline_xy(pts)
        guides["xs"].append(xs)
        guides["ys"].append(ys)
        guides["params"].append(params)
        guides["line"].append(line if line is not None else f"guide_{len(guides['line'])}")
        guides["length"].append(hypot(pts[-1].x - pts[0].x, pts[-1].y - pts[0].y))

    def table_row(key: str, name: str, value: str, color: str = DIM_COLOR) -> None:
        table["key"].append(key)
        table["name"].append(name)
        table["value"].append(value if show_values else "—")
        table["color"].append(color)

    def dim(name: str, key: str, p0: Point, p1: Point, label_offset: float = 14, at: Point | None = None) -> None:
        """ Dimension arrow from ``p0`` to ``p1``, labeled along the arrow or, if
        ``at`` is given, horizontally to the right of that point. """
        is_derived = show_values and key in derived
        color = DERIVED_COLOR if is_derived else DIM_COLOR
        value = round(values[key]) if is_derived else values[key]
        arrows["x0"].append(p0.x)
        arrows["y0"].append(p0.y)
        arrows["x1"].append(p1.x)
        arrows["y1"].append(p1.y)
        arrows["color"].append(color)
        arrows["params"].append([key])
        table_row(key, name, f"{'≈ ' if is_derived else ''}{value:g} mm", color)
        value_text = f"{'≈ ' if is_derived else ''}{value:g}" if show_values else name.upper()
        text = f"{name.upper()} {value_text}" if show_values else value_text
        texts = [text, value_text]
        mid = Point((p0.x + p1.x)/2, (p0.y + p1.y)/2)
        if at is not None:
            path_texts, side_texts = ["", ""], texts
            normal, offset = 0.0, Point(at.x - mid.x, at.y - mid.y)
        else:
            # ``label_offset`` is above upright text, which is flipped when the arrow points left.
            flipped = abs(atan2(p1.y - p0.y, p1.x - p0.x)) > pi/2
            path_texts, side_texts = texts, ["", ""]
            normal, offset = -label_offset if flipped else label_offset, Point(0, 0)
        for name, item in zip(["text", "value_text", "side_text", "side_value_text"], [*path_texts, *side_texts]):
            arrows[name].append(item)
        arrows["normal_offset"].append(normal)
        arrows["x_offset"].append(offset.x)
        arrows["y_offset"].append(offset.y)

    def parallel(p0: Point, p1: Point, normal: Point, d: float) -> tuple[Point, Point]:
        return add(p0, normal, d), add(p1, normal, d)

    # Axes: steering axis down to the ground, seat axis, axle line and stack line.
    ett_y, reach_y = g.stack + 140, g.stack + 75
    seat_at_stack = add(bb, st, g.stack/sin(sta))
    guide(add(ht_top, u, -(ett_y + 12 - g.stack)/sin(hta)), add(steering_ground, u, (GROUND_DEPTH + 40)/sin(hta)),
          params=["head_tube_angle", "fork_offset", "trail"])
    guide(bb, add(bb, st, (ett_y + 12)/sin(sta)), params=["seat_tube_angle", "effective_top_tube", "seat_tube_effective"])
    guide(rear, front, params=["head_tube_angle", "seat_tube_angle", "bb_drop"])
    guide(ht_top, Point(0, g.stack), params=["stack"], line="stack")
    guide(ht_top, seat_at_stack, params=["effective_top_tube", "seat_tube_effective"], line="stack")

    # Effective top tube and reach, above the frame.
    guide(seat_at_stack, Point(seat_at_stack.x, ett_y + 12), params=["effective_top_tube"])
    guide(ht_top, Point(g.reach, ett_y + 12), params=["effective_top_tube", "reach"])
    dim("Effective top tube", "effective_top_tube", Point(seat_at_stack.x, ett_y), Point(g.reach, ett_y))
    guide(bb, Point(0, reach_y + 12), params=["reach"])  # under the stack arrow, if shown
    dim("Reach", "reach", Point(0, reach_y), Point(g.reach, reach_y))

    # Stack, straight up from the BB.
    dim("Stack", "stack", bb, Point(0, g.stack), label_offset=-14)

    # Actual top tube, from the top of the seat tube to the top of the head tube,
    # inside the main triangle.
    p0, p1 = parallel(st_top, ht_top, tt_down, 55)
    guide(st_top, add(p0, tt_down, 8), params=["actual_top_tube"])
    guide(ht_top, add(p1, tt_down, 8), params=["actual_top_tube"])
    dim("Actual top tube", "actual_top_tube", p0, p1, label_offset=-14)

    # Seat tube center-to-center, center-to-top and effective, behind the seat tube.
    for i, (name, key, length) in enumerate([
        ("Seat tube C-C", "seat_tube_cc", tt_seat),
        ("Seat tube C-T", "seat_tube_ct", seat_tube_top),
        ("Seat tube effective", "seat_tube_effective", g.stack/sin(sta)),
    ]):
        d = 45 + 42*i
        end = add(bb, st, length)
        guide(end, add(end, st_n, -(d + 8)), params=[key])
        guide(bb, add(bb, st_n, -(d + 8)), params=[key], line="seat_tube_bb")
        dim(name, key, *parallel(bb, end, st_n, -d), label_offset=0)

    # Head tube and fork length, in front of the steering axis.
    p0, p1 = parallel(ht_bottom, ht_top, n, 60)
    guide(ht_top, add(p1, n, 8), params=["head_tube_length"])
    guide(ht_bottom, add(p0, n, 8), params=["head_tube_length"])
    dim("Head tube", "head_tube_length", p0, p1, label_offset=-14)
    fp0, fp1 = parallel(crown, axle_on_axis, n, offset + 55)
    guide(crown, add(fp0, n, 8), params=["fork_length"])
    guide(front, add(fp1, n, 8), params=["fork_length"])
    dim("Fork length", "fork_length", fp0, fp1, label_offset=-14)

    # Down tube, below the tube.
    if g.down_tube is not None:
        dt_angle = atan2(dt_end.y, dt_end.x)
        dim("Down tube", "down_tube", *parallel(bb, dt_end, Point(-sin(dt_angle), cos(dt_angle)), -50), label_offset=-14)

    # BB drop and height, next to the BB.
    # The BB drop and height arrows meet at the BB center, and the stack arrow starts there.
    guide(bb, Point(98, 0), params=["bb_drop", "bb_height"], line="bb")
    guide(bb, Point(60, 0), params=["stack"], line="bb")
    dim("BB drop", "bb_drop", Point(90, drop), Point(90, 0), at=Point(105, drop/2))
    dim("BB height", "bb_height", Point(90, 0), Point(90, ground), at=Point(105, 0.8*ground))

    # Chainstay and front center, below the BB.
    for name, key, axle in [("Chainstay", "chainstay", rear), ("Front center", "front_center", front)]:
        length = hypot(*axle)
        down = Point(axle.y/length, -axle.x/length) if axle.x > 0 else Point(-axle.y/length, axle.x/length)
        p0, p1 = parallel(bb, axle, down, 60)
        guide(bb, add(bb, down, 68), params=[key])
        guide(axle, add(axle, down, 68), params=[key])
        dim(name, key, p0, p1, label_offset=-14)

    # Wheelbase, across the wheels.
    wb_y = drop - 0.62*wheel_radius
    guide(rear, Point(rear.x, wb_y - 12), params=["wheelbase"])
    guide(front, Point(front.x, ground - GROUND_DEPTH - 45), params=["wheelbase", "trail"])
    dim("Wheelbase", "wheelbase", Point(rear.x, wb_y), Point(front.x, wb_y))

    # Fork offset and trail.
    dim("Fork offset", "fork_offset", axle_on_axis, front, at=add(front, Point(1, 0), 45))
    trail_y = ground - GROUND_DEPTH - 30
    dim("Trail", "trail", Point(front.x, trail_y), Point(steering_ground.x, trail_y), label_offset=-16)

    # --- angles --------------------------------------------------------------
    head_center = add(ht_top, u, (g.stack - drop)/sin(hta))
    seat_center = add(bb, st, drop/sin(sta))
    # Arcs carry their labels, at their middle. The head angle's label is just
    # outside its arc (to the right of the arc, which runs counterclockwise).
    # The seat angle's goes over the seat tube, above the BB, as the seat tube
    # dimensions cross its arc. Offsets are in mm, as for the arrows.
    arcs: Columns = dict(
        x=[], y=[], radius=[], start_angle=[], end_angle=[], params=[],
        text=[], value_text=[], align=[], normal_offset=[], x_offset=[], y_offset=[],
    )
    seat_mid = add(seat_center, Point(cos(pi - sta/2), sin(pi - sta/2)), ARC_RADIUS)
    seat_at = add(add(add(seat_center, st, 30/sin(sta)), st_n, 22), Point(-1, 0), 58)
    for name, key, center, angle, value, align, normal, offset in [
        ("Head angle", "head_tube_angle", head_center, hta, g.head_tube_angle, "center", -40.0, Point(0, 0)),
        ("Seat angle", "seat_tube_angle", seat_center, sta, g.seat_tube_angle, "left", 0.0,
         Point(seat_at.x - seat_mid.x, seat_at.y - seat_mid.y)),
    ]:
        value_text = f"{value:g}°" if show_values else name.upper()
        text = f"{name.upper()}\n{value_text}" if show_values else value_text
        for field, item in [
            ("x", center.x), ("y", center.y), ("radius", ARC_RADIUS),
            ("start_angle", pi - angle), ("end_angle", pi), ("params", [key]),
            ("text", text), ("value_text", value_text), ("align", align),
            ("normal_offset", normal), ("x_offset", offset.x), ("y_offset", offset.y),
        ]:
            arcs[field].append(item)
        table_row(key, name, f"{value:g}°")

    # The ground, wide enough to span the plot.
    ground_band: Columns = dict(
        left=[rear.x - 2*wheel_radius], right=[front.x + 2*wheel_radius],
        top=[ground], bottom=[ground - GROUND_DEPTH],
    )

    return dict(
        wheels=wheels, joints=joints, frame=frame, parts=parts, ground=ground_band,
        arrows=arrows, guides=guides, arcs=arcs, table=table,
    )


def longest_guides(guides: Columns) -> Columns:
    """ Keep only the longest guide along each line (all parameters turned on). """
    longest: dict[str, int] = {}
    for i, line in enumerate(guides["line"]):
        if (j := longest.get(line)) is None or guides["length"][i] > guides["length"][j]:
            longest[line] = i
    return {name: [column[i] for i in longest.values()] for name, column in guides.items()}


def point_on_axis_at_distance(top: Point, u: Point, dist: float, max_s: float) -> Point:
    """ Point on the steering axis whose distance from the BB is ``dist``. """
    lo, hi = 0.0, max_s
    for _ in range(60):
        mid = (lo + hi)/2
        if hypot(*add(top, u, mid)) > dist:
            lo = mid
        else:
            hi = mid
    return add(top, u, (lo + hi)/2)


def model_label(bike: Bike) -> str:
    return f"{bike.model} ({bike.year})" if bike.year else bike.model


def load_catalog() -> tuple[dict[str, list[str]], dict[str, list[str]], dict[str, Drawing]]:
    """ Build drawings for every size, keyed by ``"brand / model / size"``. """
    models: dict[str, list[str]] = {}   # brand -> [model labels]
    sizes: dict[str, list[str]] = {}    # "brand / model" -> [size labels]
    drawings: dict[str, Drawing] = {}   # "brand / model / size" -> drawing data
    for bike in CATALOG.bikes:
        brand, model = bike.manufacturer, model_label(bike)
        models.setdefault(brand, []).append(model)
        sizes[f"{brand} / {model}"] = [g.size_label for g in bike.sizes]
        for g in bike.sizes:
            try:
                drawings[f"{brand} / {model} / {g.size_label}"] = build(g)
            except ValueError as e:
                raise ValueError(f"{brand} {model}, size {g.size_label}: {e}") from e
    return models, sizes, drawings


def make_plot() -> Column:
    models, sizes, drawings = load_catalog()
    generic = build(GENERIC, show_values=False)

    # Fixed ranges covering every drawing, so the view doesn't jump between
    # bikes and sizes, and frames can be compared by eye.
    xs: list[float] = []
    ys: list[float] = []
    for d in [generic, *drawings.values()]:
        w = d["wheels"]
        xs += [x + s*r for x, r in zip(w["x"], w["outer_radius"]) for s in (-1, 1)]
        ys += [y + s*r for y, r in zip(w["y"], w["outer_radius"]) for s in (-1, 1)]
        a = d["arrows"]
        xs += a["x0"] + a["x1"] + [x + dx for x, dx in zip(a["x0"], a["x_offset"])]
        ys += a["y0"] + a["y1"] + d["ground"]["bottom"]
        for key in ("frame", "parts", "guides"):
            xs += [x for line in d[key]["xs"] for x in line]
            ys += [y for line in d[key]["ys"] for y in line]
    x0, x1 = min(xs) - 60, max(xs) + 60
    y0, y1 = min(ys) - 30, max(ys) + 30
    frame_width = 1100
    frame_height = int(frame_width*(y1 - y0)/(x1 - x0))

    # Labels are offset from their arrows and arcs in screen pixels, so they keep
    # their distance when zooming. Use the initial scale.
    px_per_mm = frame_width/(x1 - x0)
    for d in [generic, *drawings.values()]:
        for key in ("arrows", "arcs"):
            for name in ("normal_offset", "x_offset", "y_offset"):
                d[key][name] = [px_per_mm*v for v in d[key][name]]

    title = "Bicycle geometry (select a bike to see its values)"
    sources = {key: ColumnDataSource({**value}) for key, value in generic.items()}
    sources["guides"] = ColumnDataSource({**longest_guides(generic["guides"])})

    p = figure(
        title=title,
        x_range=Range1d(x0, x1), y_range=Range1d(y0, y1),
        frame_width=frame_width, frame_height=frame_height,
        tools="pan,wheel_zoom,reset,save", active_scroll=None,
        toolbar_location="above",
        min_border_left=50, min_border_right=50,  # room for the y-axes, so turning them on doesn't shift the plot
    )
    # Rules, hidden by default: an x-axis along the ground and the same y-axis on
    # both sides, with grid lines. Coordinates are in mm, from the BB's center.
    p.add_layout(LinearAxis(ticker=p.yaxis.ticker, formatter=p.yaxis.formatter), "right")
    p.xaxis.fixed_location = generic["ground"]["top"][0]
    p.axes.visible = False
    p.grids.visible = False
    p.outline_line_color = None

    p.quad(left="left", right="right", top="top", bottom="bottom", source=sources["ground"],
           fill_color=None, line_color=None, hatch_pattern="/", hatch_color=DIM_COLOR,
           hatch_alpha=0.5, hatch_scale=6, hatch_weight=0.5)
    p.segment(x0="left", y0="top", x1="right", y1="top", source=sources["ground"],
              line_color=DIM_COLOR, line_width=1.5)
    p.annulus("x", "y", inner_radius="inner_radius", outer_radius="outer_radius",
              source=sources["wheels"], fill_color=WHEEL_COLOR, line_color=None)
    p.patches("xs", "ys", source=sources["parts"], fill_color="color", line_color=None)
    p.patches("xs", "ys", source=sources["frame"], fill_color=FRAME_COLOR, line_color=None)
    p.circle("x", "y", radius="radius", source=sources["joints"],
             fill_color="fill_color", line_color="line_color", line_width=1.5)
    p.multi_line("xs", "ys", source=sources["guides"], line_color=DIM_COLOR, line_alpha=0.7,
                 line_dash=[4, 4], line_width=1)

    arc_coords = dict(x="x", y="y", radius="radius", start_angle="start_angle", end_angle="end_angle",
                      source=sources["arcs"])
    arcs = p.arc(**arc_coords, line_color=DIM_COLOR, line_width=1.5, hover_line_color=HOVER_COLOR)

    def head() -> ArrowHead:
        return NormalHead(size=7, inherit_visuals=["line_color", "fill_color"])

    arrows = p.segment("x0", "y0", "x1", "y1", source=sources["arrows"],
                       line_color="color", line_width=1.5, hover_line_color=HOVER_COLOR)
    for renderer in (arcs, arrows):
        renderer.add_path_marking(head(), at="start")
        renderer.add_path_marking(head(), at="end")
    label_style = dict(
        text_color="color", text_font_size="11px", text_font_style="bold", padding=2,
        background_fill_color="white", background_fill_alpha=0.85,
    )
    arrows.add_labels("text", at="middle", orientation="path", normal_offset="normal_offset", **label_style)
    arrows.add_labels("side_text", at="middle", x_offset="x_offset", y_offset="y_offset",
                      text_align="left", **label_style)
    # Labels are drawn with their glyph, so the angle labels go on invisible
    # arcs over the arrows, and the arcs stay under the arrows' labels.
    arc_labels = p.arc(**arc_coords, line_alpha=0)
    arc_labels.add_labels("text", at="middle", normal_offset="normal_offset", x_offset="x_offset", y_offset="y_offset",
                          text_align="align", **{**label_style, "text_color": DIM_COLOR})

    # Hovering an arrow or arc highlights it, together with all other arrows
    # and arcs of the same parameter.
    highlight = CustomJS(
        args=dict(renderers=[arrows, arcs]),
        code="""
        const {geometry} = cb_data
        const sources = renderers.map((r) => r.data_source)
        const hovered = new Set(sources.flatMap((s) => s.inspected.indices.flatMap((i) => s.data.params[i])))
        for (const [renderer, source] of renderers.map((r, i) => [r, sources[i]])) {
            const {params} = source.data
            const indices = [...params.keys()].filter((i) => params[i].some((param) => hovered.has(param)))
            if (indices.join() != source.inspected.indices.join()) {
                source.inspected.indices = indices
                source.inspect.emit([renderer, {geometry}])
            }
        }
        """,
    )
    p.add_tools(HoverTool(renderers=[arrows, arcs], tooltips=None, callback=highlight))

    # No bike is selected by default; the brand's empty value stands for "none".
    none: list[str | tuple[str, str]] = [("", "None")]
    brand_select = Select(title="Brand", value="", options=[*none, *models], width=180)
    model_select = Select(title="Model", value="", options=[("", "—")], disabled=True, width=220)
    size_select = Select(title="Frame size", value="", options=[("", "—")], disabled=True, width=120)
    # Labels show only values by default; the table names the parameters.
    show_names = Switch(label="Show labels", active=False, disabled=True, align="end", margin=(5, 5, 12, 10))
    show_rules = Switch(label="Rules", active=False, align="end", margin=(5, 5, 12, 10))
    show_rules.js_on_change("active", CustomJS(
        args=dict(rules=[*p.axes, *p.grids]),
        code="for (const rule of rules) rule.visible = this.active",
    ))

    # Setting a select's value re-runs this callback, which then completes the
    # update; repeated runs are idempotent.
    callback = CustomJS(
        args=dict(
            brand=brand_select, model=model_select, size=size_select, show_names=show_names,
            models=models, sizes=sizes, drawings=drawings, generic=generic,
            sources=sources, plot=p, title=title, x_axis=p.xaxis,
        ),
        code="""
        const no_bike = brand.value == ""
        model.disabled = size.disabled = show_names.disabled = no_bike
        const values_only = !no_bike && !show_names.active
        let drawing
        if (no_bike) {
            model.options = size.options = [["", "—"]]
            model.value = size.value = ""
            drawing = generic
            plot.title.text = title
        } else {
            const model_options = models[brand.value]
            model.options = model_options
            if (!model_options.includes(model.value)) {
                model.value = model_options[0]
                return
            }
            const size_options = sizes[`${brand.value} / ${model.value}`]
            size.options = size_options
            if (!size_options.includes(size.value)) {
                size.value = size_options[Math.floor((size_options.length - 1)/2)]
                return
            }
            drawing = drawings[`${brand.value} / ${model.value} / ${size.value}`]
            plot.title.text = `${brand.value} ${model.value}, size ${size.value}`
        }
        x_axis.fixed_location = drawing.ground.top[0]

        // Parameters unchecked in the table stay off when switching bikes.
        const table = sources.table
        const checked = new Set(table.selected.indices)
        const off = new Set(table.data.key.filter((_, i) => !checked.has(i)))
        const rows = drawing.table
        if (JSON.stringify([table.data.key, table.data.value]) != JSON.stringify([rows.key, rows.value])) {
            table.data = rows
            table.selected.indices = [...rows.key.keys()].filter((i) => !off.has(rows.key[i]))
        }
        const on = new Set(table.selected.indices.map((i) => rows.key[i]))

        for (const [key, source] of Object.entries(sources)) {
            const data = drawing[key]
            if (key == "table") {
                continue
            } else if (data.params === undefined) {
                source.data = data
            } else {
                let shown = [...data.params.keys()].filter((i) => {
                    const params = data.params[i]
                    return params.length == 0 || params.some((param) => on.has(param))
                })
                if (key == "guides") {  // only the longest guide along each line
                    const longest = new Map()
                    for (const i of shown) {
                        const j = longest.get(data.line[i])
                        if (j === undefined || data.length[i] > data.length[j]) {
                            longest.set(data.line[i], i)
                        }
                    }
                    shown = [...longest.values()]
                }
                const columns = {...data}
                if (values_only) {
                    for (const name of ["text", "side_text"]) {
                        if (name in data) {
                            columns[name] = data[name.replace("text", "value_text")]
                        }
                    }
                }
                source.data = Object.fromEntries(Object.entries(columns).map(([name, column]) => [name, shown.map((i) => column[i])]))
            }
        }
        """,
    )
    for select in (brand_select, model_select, size_select):
        select.js_on_change("value", callback)
    show_names.js_on_change("active", callback)

    # All parameters are shown initially; unchecking one hides its arrows,
    # labels and guides.
    sources["table"].selected.indices = list(range(len(generic["table"]["key"])))
    sources["table"].selected.js_on_change("indices", callback)
    table = DataTable(
        source=sources["table"],
        columns=[
            TableColumn(field="name", title="Parameter", formatter=StringFormatter(text_color="color")),
            TableColumn(field="value", title="Value", width=90, formatter=StringFormatter(text_color="color")),
        ],
        selectable="checkbox", index_position=None, sortable=False,
        width=300, height=frame_height,
    )

    return column(row(brand_select, model_select, size_select, show_names, show_rules), row(p, table))

save(make_plot(), title="Bicycle geometry")
