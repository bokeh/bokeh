#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Provide a ``Theme`` class for specifying new default values for Bokeh
|Model| properties.

'''
#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from copy import deepcopy
from typing import TYPE_CHECKING, Any, overload

import yaml

from ..core.appearance import is_paint_property
from ..core.has_props import HasProps
from ..core.serialization import Serializer
from ..util.dataclasses import Unspecified
from ..util.warnings import BokehUserWarning, warn

if TYPE_CHECKING:
    from ..core.types import PathLike
    from ..model import Model

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

# whenever we cache that there's nothing themed for a class, we
# use this same dict instance, so we don't have a zillion empty
# dicts in our caches.
_empty_dict: dict[str, Any] = {}

__all__ = (
    'Theme',
)

#-----------------------------------------------------------------------------
# General API
#----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

# Note: in DirectoryHandler and in general we assume this is an
# immutable object, because we share it among sessions and we
# don't monitor it for changes. If you make this mutable by adding
# any kind of setter, you could have to refactor some other code.
class Theme:
    ''' Provide new default values for Bokeh models.

    Bokeh Model properties all have some built-in default value. If a property
    has not been explicitly set (e.g. ``m.foo = 10``), accessing the
    property will return the default value. It may be useful for users to be
    able to specify a different set of default values than the built-in
    default. The ``Theme`` class allows collections of custom default values
    to be easily applied to Bokeh documents.

    The ``Theme`` class can be constructed either from a YAML file or from a
    JSON dict (but not both). Examples of both formats are shown below.

    Model values supplied by the author take precedence over themes.
    Embedding applications can opt in to host CSS tokens separately.

    Args:
        filename (str, optional) : path to a YAML theme file
        json (str, optional) : a JSON dictionary specifying theme values

    Raises:
        ValueError
            If neither ``filename`` nor ``json`` is supplied.

    Examples:

        Themes are specified by providing a top-level key ``attrs`` which
        has blocks for Model types to be themed. Each block has keys and
        values that specify the new property defaults for that type.

        The optional ``variants`` key accepts ``light``, ``dark``,
        ``light-high``, and ``dark-high`` layers. Each accepts the same
        ``attrs``, ``line_defaults``, ``fill_defaults``, and ``text_defaults``
        keys as the top level. Set ``extends`` on a higher-contrast variant
        to inherit the defaults of an existing ``light`` or ``dark`` variant.
        Without a higher-contrast variant, Bokeh uses the ordinary scheme.
        A ``roles`` section in any layer can give a model with a matching
        ``theme_role`` its own defaults. For example, two color mappers of the
        same class can have different semantic palette roles.
        Python property reads use standard contrast and the theme's native
        scheme, or light for adaptive themes. BokehJS selects the displayed
        layer using the document's appearance settings.

        Configure host page CSS separately at embed time with
        :class:`~bokeh.embed.HostTheme`.

        Take note of the fact that YAML interprets the value `None` as
        a string, which is not usually what you want. To give `None` as a
        value in YAML, use `!!null`. To give 'None' as a value in json,
        use `null`.

        Here is an example theme in YAML format that sets various visual
        properties for all figures, grids, and titles:

        .. code-block:: yaml

            attrs:
                Plot:
                    background_fill_color: '#2F2F2F'
                    border_fill_color: '#2F2F2F'
                    outline_line_color: '#444444'
                Axis:
                    axis_line_color: !!null
                Grid:
                    grid_line_dash: [6, 4]
                    grid_line_alpha: .3
                Title:
                    text_color: "white"

        Here is the same theme, in JSON format:

        .. code-block:: python

            {
                'attrs' : {
                    'Plot': {
                        'background_fill_color': '#2F2F2F',
                        'border_fill_color': '#2F2F2F',
                        'outline_line_color': '#444444',
                    },
                    'Axis': {
                        'axis_line_color': None,
                    },
                    'Grid': {
                        'grid_line_dash': [6, 4],
                        'grid_line_alpha': .3,
                    },
                    'Title': {
                        'text_color': 'white'
                    }
                }
            }

    '''

    _by_class_cache: dict[str, dict[str, Any]]

    _line_defaults: dict[str, Any]
    _fill_defaults: dict[str, Any]
    _text_defaults: dict[str, Any]

    _json: dict[str, Any]
    _variants: dict[str, dict[str, Any]]
    _host: dict[str, Any] | None

    @overload
    def __init__(self, filename: PathLike) -> None: ...
    @overload
    def __init__(self, *, json: dict[str, Any]) -> None: ...

    def __init__(self, filename: PathLike | None = None, json: dict[str, Any] | None = None) -> None:
        if (filename is not None) and (json is not None):
            raise ValueError("Theme should be constructed from a file or from json not both")

        if filename is not None:
            with open(filename, "rb") as f:
                json = yaml.safe_load(f)
                # empty docs result in None rather than {}, fix it.
                if json is None:
                    json = {}

        if json is None:
            raise ValueError("Theme requires json or a filename to construct")

        # Property specs use the sentinel's identity to omit unspecified fields.
        self._json = deepcopy(json, {id(Unspecified): Unspecified})

        self._validate_layer(self._json)
        if 'contrast' in self._json:
            raise ValueError("theme problem: use light-high and dark-high under variants for higher contrast")
        variants = self._json.get('variants', {})
        if not isinstance(variants, dict):
            raise ValueError("theme problem: variants should be a dictionary")
        for name, layer in variants.items():
            if name not in ('light', 'dark', 'light-high', 'dark-high') or not isinstance(layer, dict):
                raise ValueError("theme problem: variants must contain light, dark, light-high or dark-high theme layers")
            if 'extends' in layer:
                parent = layer['extends']
                if name in ('light', 'dark') or parent not in ('light', 'dark') or parent not in variants:
                    raise ValueError("theme problem: only higher-contrast variants can extend an existing light or dark variant")
            self._validate_layer(layer)
            if {'color_scheme', 'contrast'} & layer['attrs'].get('DocumentConfig', {}).keys():
                raise ValueError("theme problem: document appearance selection cannot vary by theme variant")
            self._validate_paint(layer)
        self._variants = variants

        if 'host' in self._json:
            raise ValueError("theme problem: configure host tokens at the embed or mount")

        if not self.is_legacy:
            python_only = {'ConnectedXYGlyph', 'FillGlyph', 'HatchGlyph', 'LineGlyph', 'TextGlyph'}
            for layer in (self._json, *variants.values()):
                for name in sorted(python_only.intersection(layer['attrs'])):
                    warn(f"The {name!r} theme class only exists in Python. Use a concrete glyph class "
                         "or the shared glyph default sections for browser appearance.", BokehUserWarning)

        self._line_defaults = self._json.get('line_defaults', _empty_dict)
        self._fill_defaults = self._json.get('fill_defaults', _empty_dict)
        self._text_defaults = self._json.get('text_defaults', _empty_dict)

        # mapping from class name to the full set of properties
        # (including those merged in from base classes) for that
        # class.
        self._by_class_cache = {}

    @staticmethod
    def _validate_layer(layer: dict[str, Any]) -> None:
        if 'attrs' not in layer:
            layer['attrs'] = {}
        if not isinstance(layer['attrs'], dict):
            raise ValueError(f"theme problem: attrs field should be a dictionary of class names, not {layer['attrs']!r}")
        for key, value in layer['attrs'].items():
            if not isinstance(value, dict):
                raise ValueError(f"theme problem: attrs.{key} should be a dictionary of properties, not {value!r}")
        for key in ('line_defaults', 'fill_defaults', 'text_defaults'):
            if key in layer and not isinstance(layer[key], dict):
                raise ValueError(f"theme problem: {key} should be a dictionary")
        roles = layer.get('roles', {})
        if not isinstance(roles, dict) or any(
            not isinstance(role, str) or not isinstance(values, dict)
            for role, values in roles.items()
        ):
            raise ValueError("theme problem: roles should map theme roles to property dictionaries")

    @property
    def json(self) -> dict[str, Any]:
        """The theme definition with any Python property values intact."""
        return self._json

    def to_json(self) -> dict[str, Any]:
        """Encode a theme definition for transport, including Python property specs."""
        # The browser decodes the theme before loading the document model graph.
        serializer = Serializer(deferred=False, models_with_ids=set())

        def encode(value: Any) -> Any:
            if isinstance(value, dict) and all(isinstance(key, str) for key in value):
                return {key: encode(item) for key, item in value.items()}
            if isinstance(value, (list, tuple)):
                return [encode(item) for item in value]
            return serializer.encode(value)

        return encode(self._json)

    @property
    def canonical_scheme(self) -> str:
        """The native scheme of a pinned preset, or light for an adaptive theme."""
        scheme = self._json['attrs'].get('DocumentConfig', {}).get('color_scheme')
        return 'dark' if scheme == 'dark' else 'light'

    @property
    def is_legacy(self) -> bool:
        """Whether the existing Python defaults must be materialized on the wire."""
        return not (self._variants or self._json.get('roles'))

    @staticmethod
    def _validate_paint(layer: dict[str, Any]) -> None:
        sections = [*layer['attrs'].values(), *layer.get('roles', {}).values()]
        sections.extend(layer.get(name, {}) for name in ('line_defaults', 'fill_defaults', 'text_defaults'))
        for section in sections:
            for attr in section:
                if not isinstance(attr, str) or not is_paint_property(attr):
                    raise ValueError(f"theme problem: appearance layers can only change paint properties, got {attr!r}")

    def _add_glyph_defaults(self, cls: type[HasProps], props: dict[str, Any], layer: dict[str, Any]) -> None:
        from ..models.glyph import Glyph
        if issubclass(cls, Glyph):
            if hasattr(cls, "line_alpha"):
                props.update(layer.get('line_defaults', _empty_dict))
            if hasattr(cls, "fill_alpha"):
                props.update(layer.get('fill_defaults', _empty_dict))
            if hasattr(cls, "text_alpha"):
                props.update(layer.get('text_defaults', _empty_dict))

    def _for_class(self, cls: type[Model]) -> dict[str, Any]:
        if cls.__name__ not in self._by_class_cache:
            combined: dict[str, Any] = {}
            for layer in (self._json, self._variants.get(self.canonical_scheme, _empty_dict)):
                attrs = layer.get('attrs', _empty_dict)
                # Apply each layer from base class to subclass.
                for base in cls.__mro__[-2::-1]:
                    if not issubclass(base, HasProps):
                        continue
                    self._add_glyph_defaults(base, combined, layer)
                    combined.update(attrs.get(base.__name__, _empty_dict))
            if len(combined) == 0:
                combined = _empty_dict
            self._by_class_cache[cls.__name__] = combined
        return self._by_class_cache[cls.__name__]

    def apply_to_model(self, model: Model, *, allow_unset: bool = False) -> None:
        ''' Apply this theme to a model.

        .. warning::
            Typically, don't call this method directly. Instead, set the theme
            on the |Document| the model is a part of.

        '''
        values = self._for_class(model.__class__)
        if model.theme_role is not None:
            values = dict(values)
            for layer in (self._json, self._variants.get(self.canonical_scheme, _empty_dict)):
                values.update(layer.get('roles', {}).get(model.theme_role, {}))
        if allow_unset:
            model.restore_theme(values)
        else:
            model.apply_theme(values)

        # a little paranoia because it would be Bad(tm) to mess
        # this up... would be nicer if python had a way to freeze
        # the dict.
        if len(_empty_dict) > 0:
            raise RuntimeError("Somebody put stuff in _empty_dict")

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#----------------------------------------------------------------------------
