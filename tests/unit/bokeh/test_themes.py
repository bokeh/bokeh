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
import os
import tempfile

import pytest

from bokeh.core.properties import Int, String, value as spec_value
from bokeh.core.property_mixins import FillProps, LineProps, TextProps
from bokeh.document import Document
from bokeh.embed import embed
from bokeh.model import Model
from bokeh.models import Text
from bokeh.util.warnings import BokehUserWarning

# Module under test
from bokeh.themes import Theme, built_in_themes, MINIMAL # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class SomeModel(Model):
    some = Int()

class ThemedModel(Model):
    number = Int(42)
    line_width = Int(default=42)
    string = String("hello")

class SubOfThemedModel(ThemedModel):
    another_string = String("world")

FILE_CONTENTS = b"""
attrs:
    ThemedModel:
        number: 57
    SubOfThemedModel:
        another_string: "boo"
"""


class TestThemes:
    @pytest.mark.parametrize("name", built_in_themes)
    def test_builtin_plot_styles_apply_through_shared_base(self, name: str) -> None:
        from bokeh.models import Plot
        from bokeh.plotting import figure

        theme = built_in_themes[name]
        values = theme.json.get("variants", {}).get(theme.canonical_scheme, theme.json).get("attrs", {}).get("Plot", {})
        assert set(values) <= set(Plot.properties())
        p = figure()
        mapping = p.coordinate_system
        doc = Document()
        doc.add_root(p)
        doc.theme = theme
        for key, value in values.items():
            assert getattr(p, key) == value
        assert p.coordinate_system is mapping

    def test_construct_empty_theme_from_file(self) -> None:
        # windows will throw permissions error with auto-delete
        with (tempfile.NamedTemporaryFile(delete=False)) as file:
            # create and apply empty theme with no exception thrown
            file.file.write(b"")
            file.file.flush()
            theme = Theme(filename=file.name)
            theme.apply_to_model(ThemedModel())
        file.close()
        os.remove(file.name)

    def test_construct_empty_theme_from_json(self) -> None:
        # create and apply empty theme with no exception thrown
        theme = Theme(json=dict())
        theme.apply_to_model(ThemedModel())

    def test_themed_value_spec_serializes(self) -> None:
        document = Document(theme=Theme(json={"attrs": {"Text": {"text_font": spec_value("Helvetica")}}}))
        document.add_root(Text())

        glyph = Document.from_json(document.to_json()).roots[0]
        assert isinstance(glyph, Text)
        assert glyph.text_font == spec_value("Helvetica")
        assert embed(document).source["documents"][0]["theme"]["attrs"]["Text"]["text_font"]["value"] == "Helvetica"

    def test_variant_light_is_python_default(self) -> None:
        theme = Theme(json={
            "attrs": {"ThemedModel": {"line_width": 10}},
            "variants": {
                "light": {"attrs": {"ThemedModel": {"line_width": 20}}},
                "dark": {"attrs": {"ThemedModel": {"line_width": 30}}},
            },
        })
        model = ThemedModel()
        theme.apply_to_model(model)
        assert model.line_width == 20
        model.line_width = 40
        assert model.line_width == 40

    def test_role_theme_defaults_keep_light_python_value(self) -> None:
        theme = Theme(json={
            "roles": {"volume-palette": {"line_width": 21}, "variance-palette": {"line_width": 42}},
            "variants": {
                "light": {"roles": {"volume-palette": {"line_width": 25}}},
                "dark": {"roles": {"volume-palette": {"line_width": 85}}},
            },
        })
        volume = ThemedModel(theme_role="volume-palette", name="volume-model")
        variance = ThemedModel(theme_role="variance-palette")
        named_only = ThemedModel(name="volume-palette")
        theme.apply_to_model(volume)
        theme.apply_to_model(variance)
        theme.apply_to_model(named_only)
        assert volume.line_width == 25
        assert variance.line_width == 42
        assert named_only.line_width == 42
        variance.line_width = 50
        theme.apply_to_model(variance)
        assert variance.line_width == 50

    def test_invalid_variant(self) -> None:
        with pytest.raises(ValueError, match="variants must contain light, dark, light-high or dark-high"):
            Theme(json={"variants": {"system": {"attrs": {}}}})
        with pytest.raises(ValueError, match="document appearance selection cannot vary"):
            Theme(json={"variants": {"dark": {"attrs": {"DocumentConfig": {"color_scheme": "light"}}}}})
        with pytest.raises(ValueError, match="document appearance selection cannot vary"):
            Theme(json={"variants": {"light-high": {"attrs": {"DocumentConfig": {"contrast": "high"}}}}})
        with pytest.raises(ValueError, match="use light-high and dark-high under variants"):
            Theme(json={"contrast": {"light": {}}})

    @pytest.mark.parametrize("variants", [
        {"light": {}, "dark": {"extends": "light"}},
        {"dark-high": {"extends": "dark"}},
        {"light-high": {"extends": "dark-high"}, "dark-high": {}},
    ])
    def test_invalid_variant_parent(self, variants) -> None:
        with pytest.raises(ValueError, match="only higher-contrast variants can extend an existing light or dark variant"):
            Theme(json={"variants": variants})

    def test_construct_no_json_or_filename(self) -> None:
        with pytest.raises(ValueError) as exc:
            Theme()
        assert "requires json or a filename" in repr(exc.value)

    def test_construct_json_and_filename(self) -> None:
        with pytest.raises(ValueError) as exc:
            # we check "" and {} as falsey values, to try to trick
            # our code into thinking they weren't provided.
            Theme(filename="", json={})
        assert "not both" in repr(exc.value)

    def test_construct_bad_attrs(self) -> None:
        with pytest.raises(ValueError) as exc:
            Theme(json=dict(attrs=42))
        assert "should be a dictionary of class names" in repr(exc.value)

    def test_construct_bad_class_props(self) -> None:
        with pytest.raises(ValueError) as exc:
            Theme(json=dict(attrs=dict(SomeClass=42)))
        assert "should be a dictionary of properties" in repr(exc.value)

    def test_construct_nonempty_theme_from_file(self) -> None:
        # windows will throw permissions error with auto-delete
        with (tempfile.NamedTemporaryFile(delete=False)) as file:
            # create and apply empty theme with no exception thrown
            file.file.write(FILE_CONTENTS)
            file.file.flush()
            theme = Theme(filename=file.name)
            assert dict(number=57) == theme._for_class(ThemedModel)
            assert dict(number=57, another_string="boo") == theme._for_class(SubOfThemedModel)
        file.close()
        os.remove(file.name)

    def test_construct_nonempty_theme_from_utf16_file(self) -> None:
        # windows will throw permissions error with auto-delete
        with (tempfile.NamedTemporaryFile(delete=False)) as file:
            # create and apply empty theme with no exception thrown
            file.file.write(FILE_CONTENTS.decode("ascii").encode("utf16"))
            file.file.flush()
            theme = Theme(filename=file.name)
            assert dict(number=57) == theme._for_class(ThemedModel)
            assert dict(number=57, another_string="boo") == theme._for_class(SubOfThemedModel)
        file.close()
        os.remove(file.name)

    def test_theming_a_model(self) -> None:
        theme = Theme(json={
            'attrs' : {
                'ThemedModel' : {
                    'string' : 'w00t',
                },
            },
        })
        obj = ThemedModel()
        changes = dict(calls=[])
        assert 'hello' == obj.string
        def record_trigger(attr, old, new_):
            changes['calls'].append((attr, old, new_))
        obj.on_change('string', record_trigger)
        theme.apply_to_model(obj)
        assert 'w00t' == obj.string
        assert [('string', 'hello', 'w00t')] == changes['calls']

    def test_theming_a_model_via_base(self) -> None:
        theme = Theme(json={
            'attrs' : {
                'ThemedModel' : {
                    'string' : 'w00t',
                },
            },
        })
        obj = SubOfThemedModel()
        changes = dict(calls=[])
        def record_trigger(attr, old, new_):
            changes['calls'].append((attr, old, new_))
        obj.on_change('string', record_trigger)
        assert 'hello' == obj.string
        theme.apply_to_model(obj)
        assert 'w00t' == obj.string
        assert [('string', 'hello', 'w00t')] == changes['calls']

    def test_subclass_theme_used_rather_than_base(self) -> None:
        theme = Theme(json={
            'attrs' : {
                'ThemedModel' : {
                    'string' : 'w00t',
                },
                'SubOfThemedModel' : {
                    'string' : 'bar',
                },
            },
        })
        obj = SubOfThemedModel()
        assert 'hello' == obj.string
        changes = dict(calls=[])
        def record_trigger(attr, old, new_):
            changes['calls'].append((attr, old, new_))
        obj.on_change('string', record_trigger)
        theme.apply_to_model(obj)
        assert 'bar' == obj.string
        assert [('string', 'hello', 'bar')] == changes['calls']

    def test_theming_a_document_after_adding_root(self) -> None:
        theme = Theme(json={
            'attrs' : {
                'ThemedModel' : {
                    'string' : 'w00t',
                },
            },
        })
        obj = ThemedModel()
        doc = Document()
        doc.add_root(obj)
        assert 'hello' == obj.string
        changes = dict(calls=[])
        def record_trigger(attr, old, new_):
            changes['calls'].append((attr, old, new_))
        obj.on_change('string', record_trigger)
        doc.theme = theme
        assert doc.theme is theme
        assert 'w00t' == obj.string
        doc.remove_root(obj)
        assert 'hello' == obj.string
        assert [('string', 'hello', 'w00t'), ('string', 'w00t', 'hello')] == changes['calls']

    def test_theming_a_document_before_adding_root(self) -> None:
        theme = Theme(json={
            'attrs' : {
                'ThemedModel' : {
                    'string' : 'w00t',
                },
            },
        })
        obj = ThemedModel()
        doc = Document()
        assert 'hello' == obj.string
        doc.theme = theme
        assert doc.theme is theme
        changes = dict(calls=[])
        def record_trigger(attr, old, new_):
            changes['calls'].append((attr, old, new_))
        obj.on_change('string', record_trigger)
        doc.add_root(obj)
        assert 'w00t' == obj.string
        doc.remove_root(obj)
        assert 'hello' == obj.string
        assert [('string', 'hello', 'w00t'), ('string', 'w00t', 'hello')] == changes['calls']

    def test_setting_document_theme_to_none(self) -> None:
        theme = Theme(json={
            'attrs' : {
                'ThemedModel' : {
                    'string' : 'w00t',
                },
            },
        })
        obj = ThemedModel()
        doc = Document()
        doc.add_root(obj)
        changes = dict(calls=[])
        def record_trigger(attr, old, new_):
            changes['calls'].append((attr, old, new_))
        obj.on_change('string', record_trigger)
        doc.theme = theme
        assert 'w00t' == obj.string
        # setting to None reverts to default theme
        doc.theme = None
        assert doc.theme is not None
        assert 'hello' == obj.string
        assert [('string', 'hello', 'w00t'), ('string', 'w00t', 'hello')] == changes['calls']

    def _compare_dict_to_model_class_defaults(self, props, model_class):
        model = model_class()
        for name, value in props.items():
            property = model.lookup(name)
            if property is None:
                raise RuntimeError(f"Model {model!r} has no property {name!r}")
            default = property.class_default(model_class)
            if default != value:
                print(f"{model_class.__name__}.{name} differs default {default!r} theme {value!r}")
            else:
                print(f"{model_class.__name__}.{name} default {default!r} is identical in the theme")

    def _compare_dict_to_model_defaults(self, props, model_name):
        import bokeh.models as models
        import bokeh.models.widgets as widgets

        if hasattr(models, model_name):
            self._compare_dict_to_model_class_defaults(props, getattr(models, model_name))
        elif hasattr(widgets, model_name):
            self._compare_dict_to_model_class_defaults(props, getattr(widgets, model_name))
        else:
            raise RuntimeError("Could not find class for " + model_name)

    def test_default_theme_uses_model_defaults_for_light(self) -> None:
        doc = Document()

        # before each assertion, we print out why it's going to fail.
        for class_name, props in doc.theme._json['attrs'].items():
            self._compare_dict_to_model_defaults(props, class_name)
        assert 0 == len(doc.theme._json['attrs'])

        self._compare_dict_to_model_class_defaults(doc.theme._fill_defaults, FillProps)
        assert 0 == len(doc.theme._fill_defaults)

        self._compare_dict_to_model_class_defaults(doc.theme._text_defaults, TextProps)
        assert 0 == len(doc.theme._text_defaults)

        self._compare_dict_to_model_class_defaults(doc.theme._line_defaults, LineProps)
        assert 0 == len(doc.theme._line_defaults)
        assert doc.theme.json["variants"]["light"]["attrs"] == {}
        assert doc.theme.json["variants"]["dark"]["attrs"]["Plot"]["background_fill_color"] == "#242b34"
        assert built_in_themes["default_dark"].json["attrs"]["Plot"]["background_fill_color"] == "#20262b"
        assert Document.from_json(doc.to_json()).theme.json["variants"]["dark"] == doc.theme.json["variants"]["dark"]

    @pytest.mark.parametrize(("name", "scheme"), [
        ("default", "system"),
        ("minimal", "system"),
        ("caliber", "system"),
        ("carbon", "system"),
        ("contrast", "light"),
        ("dark_minimal", "dark"),
        ("default_dark", "dark"),
        ("default_light", "light"),
        ("light_minimal", "light"),
        ("night_sky", "dark"),
        ("plum", "system"),
    ])
    def test_builtin_theme_selects_matching_color_scheme(self, name: str, scheme: str) -> None:
        theme = built_in_themes[name]
        doc = Document(theme=theme)
        assert doc.config.color_scheme == scheme
        assert Document.from_json(doc.to_json()).config.color_scheme == scheme

        explicit = Document()
        explicit_scheme = "dark" if scheme == "light" else "light"
        explicit.config.color_scheme = explicit_scheme
        explicit.theme = theme
        assert explicit.config.color_scheme == explicit_scheme

    @pytest.mark.parametrize("name", ["default", "minimal", "caliber", "carbon", "plum"])
    def test_builtin_family_has_four_appearances(self, name: str) -> None:
        theme = built_in_themes[name]
        variants = theme.json["variants"]
        assert set(variants) == {"light", "dark", "light-high", "dark-high"}
        assert variants["light-high"]["extends"] == "light"
        assert variants["dark-high"]["extends"] == "dark"
        for layer in variants.values():
            assert "roles" not in layer
            assert "series_palette" not in layer
        doc = Document(theme=theme)
        assert doc.config.color_scheme == "system"
        assert theme.canonical_scheme == "light"
        assert doc.config.contrast == "auto"
        copy = Document.from_json(doc.to_json())
        assert copy.theme.json["variants"] == variants
        assert copy.config.contrast == "auto"

    def test_python_read_stays_at_standard_light_with_high_contrast_selected(self) -> None:
        from bokeh.plotting import figure

        plot = figure()
        doc = Document(theme=built_in_themes["default"])
        doc.add_root(plot)
        doc.config.color_scheme = "dark"
        doc.config.contrast = "high"
        assert plot.background_fill_color == "#ffffff"

    def test_legacy_contrast_name_keeps_fixed_appearance(self) -> None:
        doc = Document(theme=built_in_themes["contrast"])
        assert doc.config.color_scheme == "light"
        assert doc.config.contrast == "auto"
        assert doc.theme.json["attrs"]["Plot"]["background_fill_color"] == "#000000"

    def test_legacy_night_sky_keeps_original_dark_paint(self) -> None:
        theme = built_in_themes["night_sky"]
        assert theme.is_legacy
        assert theme.json["attrs"]["Plot"]["background_fill_color"] == "#2C001E"
        assert built_in_themes["plum"].json["variants"]["dark"]["attrs"]["Plot"]["background_fill_color"] == "#2C001E"

    def test_builtin_theme_registry_matches_bokehjs(self) -> None:
        from tools.scripts.generate_themes import TARGET, generate

        assert TARGET.read_text() == generate()

    def test_adaptive_themes_warn_for_python_only_class_names(self) -> None:
        with pytest.warns(BokehUserWarning, match="LineGlyph.*only exists in Python"):
            Theme(json={"variants": {"dark": {"attrs": {"LineGlyph": {"line_color": "white"}}}}})

    @pytest.mark.parametrize("level", ["normal", "high"])
    @pytest.mark.parametrize("scheme", ["light", "dark"])
    @pytest.mark.parametrize("name", ["default", "minimal", "caliber", "carbon", "plum"])
    def test_preset_plot_contrast(self, name: str, scheme: str, level: str) -> None:
        from bokeh.models import LinearAxis, XYPlot

        def luminance(color: str) -> float:
            channels = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
            linear = [value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055)**2.4 for value in channels]
            return sum(value * weight for value, weight in zip(linear, (0.2126, 0.7152, 0.0722)))

        def contrast(first: str, second: str) -> float:
            light, dark = sorted(map(luminance, (first, second)), reverse=True)
            return (light + 0.05) / (dark + 0.05)

        definition = built_in_themes[name].json
        variants = definition["variants"]
        layers = [definition["attrs"], variants[scheme]["attrs"]]
        if level == "high":
            layer = variants[f"{scheme}-high"]
            layers.append(layer["attrs"])
            tokens = layer["tokens"]
            assert contrast(tokens["surface"], tokens["focus"]) >= 3
            assert contrast(tokens["accent"], tokens["accent-text"]) >= 7
            assert contrast(tokens["active-surface"], tokens["active-text"]) >= 7
            for status in ("success", "warning", "error", "info"):
                assert contrast(tokens[status], tokens[f"{status}-text"]) >= 7

        def resolved(model: str, prop: str, fallback: str) -> str:
            color = next((attrs[model][prop] for attrs in reversed(layers) if prop in attrs.get(model, {})), fallback)
            return {"black": "#000000", "white": "#ffffff"}.get(color, color)

        axis = LinearAxis()
        surface = resolved("Plot", "background_fill_color", XYPlot().background_fill_color)
        assert contrast(surface, resolved("Axis", "major_label_text_color", axis.major_label_text_color)) >= (7 if level == "high" else 4.5)
        assert contrast(surface, resolved("Axis", "axis_line_color", axis.axis_line_color)) >= 3
        assert contrast(surface, resolved("Axis", "major_tick_line_color", axis.major_tick_line_color)) >= 3

    def test_roles_supply_required_mapper_palettes_at_attachment(self) -> None:
        from bokeh.models import ColorBar, LinearColorMapper
        from bokeh.palettes import RdBu5, Viridis5
        from bokeh.plotting import figure

        plot = figure()
        load = LinearColorMapper(theme_role="sequential", low=0, high=1)
        risk = LinearColorMapper(theme_role="diverging", low=0, high=1)
        bars = [ColorBar(color_mapper=mapper) for mapper in (load, risk)]
        for bar in bars:
            plot.add_layout(bar, "right")
        theme = Theme(json={
            **built_in_themes["caliber"].json,
            "roles": {"sequential": {"palette": Viridis5}, "diverging": {"palette": RdBu5}},
        })
        doc = Document(theme=theme)
        doc.add_root(plot)

        assert load.palette != risk.palette
        assert bars[0].color_mapper.palette == load.palette
        assert bars[1].color_mapper.palette == risk.palette

    def test_generating_a_color_does_not_freeze_it_but_authoring_the_same_value_does(self) -> None:
        from bokeh.plotting import figure

        plot = figure()
        generated = plot.line([1, 2], [2, 3]).glyph
        authored = plot.line([1, 2], [3, 4], line_color="#1f77b4").glyph
        doc = Document(theme=Theme(json={"attrs": {"Line": {"line_color": "#00548d"}}}))
        doc.add_root(plot)

        assert generated.line_color != "#1f77b4"
        assert authored.line_color == "#1f77b4"
        assert generated.generated_colors["line_color"] == "#1f77b4"

    def test_setting_built_in_theme_obj(self) -> None:
        obj = SomeModel()
        doc = Document()
        doc.add_root(obj)
        doc.theme = built_in_themes[MINIMAL]
        assert "#5B5B5B" == doc.theme.json['variants']['light']['attrs']['BaseColorBar']['title_text_color']

    def test_setting_built_in_theme_str(self) -> None:
        obj = SomeModel()
        doc = Document()
        doc.add_root(obj)
        doc.theme = MINIMAL
        assert "#20262B" == doc.theme.json['variants']['dark']['attrs']['Plot']['background_fill_color']

    def test_setting_built_in_theme_missing(self) -> None:
        obj = SomeModel()
        doc = Document()
        doc.add_root(obj)
        with pytest.raises(ValueError):
            doc.theme = 'some_theme_i_guess'

    def test_setting_built_in_theme_error(self) -> None:
        obj = SomeModel()
        doc = Document()
        doc.add_root(obj)
        with pytest.raises(ValueError):
            doc.theme = 1337


#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
