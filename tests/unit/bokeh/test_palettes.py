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

# Module under test
import bokeh.palettes as pal # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def test_cmap_generator_function() -> None:
    assert pal.viridis(256) == pal.Viridis256
    assert pal.magma(256) == pal.Magma256
    assert pal.plasma(256) == pal.Plasma256
    assert pal.inferno(256) == pal.Inferno256
    assert pal.gray(256) == pal.Greys256
    assert pal.grey(256) == pal.Greys256
    assert pal.turbo(256) == pal.Turbo256
    assert pal.diverging_palette(pal.Reds9, pal.Greys9, n=18, midpoint=0.5) == pal.Reds9 + pal.Greys9[::-1]

def test_all_palettes___palettes__() -> None:
    assert sum(len(p) for p in pal.all_palettes.values()) == len(pal.__palettes__)
    assert len(pal.__palettes__) == len(set(pal.__palettes__))

def test___palettes__are_valid_palette_names() -> None:
    expected = {
        id(palette)
        for palettes in pal.all_palettes.values()
        for palette in palettes.values()
    }
    actual = {id(getattr(pal, name)) for name in pal.__palettes__}
    assert actual == expected

@pytest.mark.parametrize("group", ["Category20b", "Category20c"])
@pytest.mark.parametrize("size", range(3, 21))
def test_category20_palette_names(group: str, size: int) -> None:
    name = f"{group}_{size}"
    assert name in pal.__palettes__
    assert f"{group}{size}" not in pal.__palettes__
    assert getattr(pal, name) is pal.all_palettes[group][size]

def test_small_palettes_excludes_256_color_palettes() -> None:
    expected = {
        name: {size: palette for size, palette in palettes.items() if size < 256}
        for name, palettes in pal.all_palettes.items()
    }
    assert pal.small_palettes.keys() == expected.keys()
    for name, palettes in expected.items():
        assert pal.small_palettes[name] == palettes, name

def test_palettes_dir() -> None:
    assert 'viridis' in dir(pal)
    assert 'cividis' in dir(pal)
    assert 'magma' in dir(pal)
    assert 'inferno' in dir(pal)
    assert 'turbo' in dir(pal)
    assert '__new__' not in dir(pal)

def test_interp_palette() -> None:
    # Constant alpha
    assert pal.interp_palette(("black", "red"), 0) == ()
    assert pal.interp_palette(("black", "red"), 1) == ("#000000",)
    assert pal.interp_palette(("black", "red"), 2) == ("#000000", "#ff0000")
    assert pal.interp_palette(("black", "red"), 3) == ("#000000", "#7f0000", "#ff0000")
    assert pal.interp_palette(("black", "red"), 4) == ("#000000", "#550000", "#aa0000", "#ff0000")

    # Varying alpha
    assert pal.interp_palette(("#00ff0080", "#00ffff40"), 1) == ("#00ff0080",)
    assert pal.interp_palette(("#00ff0080", "#00ffff40"), 2) == ("#00ff0080", "#00ffff40")
    assert pal.interp_palette(("#00ff0080", "#00ffff40"), 3) == ("#00ff0080", "#00ff7f60", "#00ffff40")
    assert pal.interp_palette(("#00ff0080", "#00ffff40"), 4) == ("#00ff0080", "#00ff556b", "#00ffaa55", "#00ffff40")

    # Passing single color palette
    assert pal.interp_palette(("red",), 0) == ()
    assert pal.interp_palette(("red",), 1) == ("#ff0000",)
    assert pal.interp_palette(("red",), 2) == ("#ff0000", "#ff0000")

    with pytest.raises(ValueError):
        pal.interp_palette((), 1)

    with pytest.raises(ValueError):
        pal.interp_palette(("black", "red"), -1)

def test_diverging_palette_returns_n_colors() -> None:
    # odd n is the case that regressed: midpoint * n lands on a half-integer, and
    # rounding each half separately does not add back up to n
    for n in range(19):
        assert len(pal.diverging_palette(pal.Blues9, pal.Reds9, n)) == n

def test_diverging_palette_returns_n_colors_for_off_center_midpoint() -> None:
    for midpoint in (0.1, 0.25, 0.75, 0.9):
        for n in range(11):
            assert len(pal.diverging_palette(pal.Blues9, pal.Reds9, n, midpoint)) == n

def test_diverging_palette_splits_across_both_palettes() -> None:
    assert pal.diverging_palette(pal.Reds9, pal.Greys9, 18) == pal.Reds9 + pal.Greys9[::-1]
    assert pal.diverging_palette(pal.Reds9, pal.Greys9, 5) == \
        pal.linear_palette(pal.Reds9, 2) + pal.linear_palette(pal.Greys9[::-1], 3)

@pytest.mark.parametrize(
    ("kwargs", "expected"),
    [
        (dict(color="blue", n=3), ("#0000ff00", "#0000ff80", "#0000ff")),
        (dict(color="red", n=3, start_alpha=255, end_alpha=128), ("#ff0000", "#ff0000c0", "#ff000080")),
        (dict(color="#123456", n=3, start_alpha=205, end_alpha=205), ("#123456cd", "#123456cd", "#123456cd")),
        (dict(color="#abc", n=3), ("#aabbcc00", "#aabbcc80", "#aabbcc")),
        (dict(color="#654321", start_alpha=100, end_alpha=103), ("#65432164", "#65432165", "#65432166", "#65432167")),
        (dict(color="blue", n=2), ("#0000ff00", "#0000ff")),
        # Combining with alpha from color argument.
        (dict(color="#ffaa8080", n=3), ("#ffaa8000", "#ffaa8040", "#ffaa8080")),
        (dict(color="#80ffaa80", n=3, start_alpha=255, end_alpha=0), ("#80ffaa80", "#80ffaa40", "#80ffaa00")),
        (dict(color="#aabbcc80", n=3, start_alpha=128), ("#aabbcc40", "#aabbcc60", "#aabbcc80")),
        (dict(color="#12345680", n=3, start_alpha=0, end_alpha=128), ("#12345600", "#12345620", "#12345640")),
    ],
)
def test_varying_alpha_palette(kwargs: dict[str, object], expected: tuple[str, ...]) -> None:
    assert pal.varying_alpha_palette(**kwargs) == expected

def test_varying_alpha_palette_length() -> None:
    palette = pal.varying_alpha_palette("blue")
    assert len(palette) == 256
    assert palette[::64] == ("#0000ff00", "#0000ff40", "#0000ff80", "#0000ffc0")

    assert len(pal.varying_alpha_palette("#ffaa8080")) == 129
    assert len(pal.varying_alpha_palette("#ffaa8080", end_alpha=128)) == 65

@pytest.mark.parametrize(
    ("kwargs", "match"),
    [
        # A palette has to comprise both the start and the end alpha, so a length
        # below two is refused whether it was requested or implied.
        (dict(color="blue", n=1), r"^n must be at least 2, got 1$"),
        (dict(color="blue", n=0), r"^n must be at least 2, got 0$"),
        (dict(color="blue", n=-3), r"^n must be at least 2, got -3$"),
        (dict(color="red", n=1, start_alpha=255, end_alpha=128), r"^n must be at least 2, got 1$"),
        (
            dict(color="blue", start_alpha=128, end_alpha=128),
            r"^start_alpha 128 and end_alpha 128 would generate a palette of length 1, "
            r"but a palette must have at least 2 colors$",
        ),
        (
            dict(color="#12345601", start_alpha=0, end_alpha=127),
            r"^start_alpha 0 and end_alpha 127 would generate a palette of length 1, "
            r"but a palette must have at least 2 colors$",
        ),
        (dict(color="bluey"), r"^Color 'bluey' must be either a named color or an RGB\(A\) hex string$"),
        (dict(color="#8f"), r"^Color '#8f' must be either a named color or an RGB\(A\) hex string$"),
        (dict(color="red", start_alpha=-1), r"^start_alpha -1 must be in the range 0 to 255$"),
        (dict(color="red", start_alpha=256), r"^start_alpha 256 must be in the range 0 to 255$"),
        (dict(color="red", end_alpha=-1), r"^end_alpha -1 must be in the range 0 to 255$"),
        (dict(color="red", end_alpha=256), r"^end_alpha 256 must be in the range 0 to 255$"),
    ],
)
def test_varying_alpha_palette_errors(kwargs: dict[str, object], match: str) -> None:
    with pytest.raises(ValueError, match=match):
        pal.varying_alpha_palette(**kwargs)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
