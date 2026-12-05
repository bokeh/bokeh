# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
"""Generate typed keyword arguments of Bokeh's models.

For every ``HasProps`` subclass in Bokeh, generate a ``<Model>Init`` typed dict
of its properties in ``bokeh/inits.py``. Types of properties are derived from
properties' declarations, following static types of property classes.

In modules listed in ``STUB_MODULES``, also generate typed ``__init__()``
for every model, and typing tests of the static types of models' properties,
which verify that the derived types are correct.

Usage:

    python -m tools.codegen.inits           # (re)generate files
    python -m tools.codegen.inits --check   # fail if files are outdated

"""

from __future__ import annotations

import ast
import builtins
import graphlib
import inspect
import re
import sys
import textwrap
import types
import typing
from argparse import ArgumentParser
from dataclasses import dataclass, field
from importlib import import_module
from pathlib import Path
from typing import (
    Any,
    Callable,
    TypeAliasType,
    TypeVar,
    get_args,
    get_origin,
)

TOP_PATH = Path(__file__).resolve().parents[2]
SRC_PATH = TOP_PATH / "src"

# The output module of typed dicts.
INITS_MODULE = "bokeh.inits"

# The typing test of static types of properties of models in ``STUB_MODULES``.
TYPING_TEST_PATH = TOP_PATH / "tests" / "typing" / "model_init_types.py.txt"

# Modules whose models get generated ``__init__()``.
# A module is added when its ``*.pyi`` stub file is removed.
STUB_MODULES: tuple[str, ...] = (
    "bokeh.models.annotations.annotation",
    "bokeh.models.annotations.arrows",
    "bokeh.models.annotations.html.html_annotation",
    "bokeh.models.annotations.html.toolbars",
    "bokeh.models.canvas",
    "bokeh.models.comparisons",
    "bokeh.models.coordinates",
    "bokeh.models.css",
    "bokeh.models.glyph",
    "bokeh.models.labeling",
    "bokeh.models.misc.group_by",
    "bokeh.models.renderers._glyph_attachment",
    "bokeh.models.renderers.renderer",
    "bokeh.models.renderers.tile_renderer",
    "bokeh.models.scales",
    "bokeh.models.selections",
    "bokeh.models.selectors",
    "bokeh.models.textures",
    "bokeh.models.tiles",
    "bokeh.models.transforms",
    "bokeh.models.ui.dialogs",
    "bokeh.models.ui.examiner",
    "bokeh.models.ui.floating",
    "bokeh.models.ui.icons",
    "bokeh.models.ui.menus",
    "bokeh.models.ui.notifications",
    "bokeh.models.ui.panels",
    "bokeh.models.ui.panes",
    "bokeh.models.ui.tooltips",
    "bokeh.models.widgets.groups",
    "bokeh.models.widgets.indicators",
    "bokeh.models.widgets.markups",
    "bokeh.models.widgets.pickers",
    "bokeh.models.widgets.widget",
)

# Modules imported to collect all models.
ROOT_MODULES = (
    "bokeh.models",
    "bokeh.plotting",
    "bokeh.document",
)

# Public namespaces of models, used to choose the unprefixed name of a typed
# dict, when names of models in different modules clash.
PUBLIC_NAMESPACES = (
    "bokeh.models",
    "bokeh.model",
    "bokeh.plotting",
)

# Importable packages of Bokeh's required dependencies (see pyproject.toml). Types
# from other packages, e.g. pandas, are imported only if their packages are installed.
REQUIRED_PACKAGES = {"jinja2", "narwhals", "numpy", "packaging", "PIL", "yaml", "tornado", "xyzservices"}

# The maximum number of type parameters of Either() and Tuple() overloads.
MAX_OVERLOADED_TYPE_PARAMS = 8

GENERATED_HEADER = "# <generated: tools/codegen/inits.py>"
GENERATED_FOOTER = "# </generated>"

LICENSE_HEADER = """\
#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
"""

#-----------------------------------------------------------------------------
# Imports of generated code
#-----------------------------------------------------------------------------

@dataclass
class Imports:
    """ Names imported by a generated module.

    Names are imported relative to ``package`` (if given) or absolutely.
    Clashing names are imported with aliases.
    """

    package: str | None = None
    # The module itself, whose names are used without imports.
    own_module: str | None = None
    by_symbol: dict[tuple[str, str], str] = field(default_factory=dict)
    local_names: set[str] = field(default_factory=set)
    # Symbols of optional dependencies, which are imported only if available.
    optional: set[tuple[str, str]] = field(default_factory=set)

    def name(self, module: str, name: str) -> str:
        """ Import ``name`` from ``module`` and return its local name. """
        if module == "builtins" or module == self.own_module:
            return name
        key = (module, name)
        package = module.split(".")[0]
        if not (package == "bokeh" or package in sys.stdlib_module_names or package in REQUIRED_PACKAGES):
            self.optional.add(key)
        if key not in self.by_symbol:
            local_name = name
            if local_name in self.local_names:
                local_name = f"{module.rsplit('.', 1)[-1]}_{name}"
            self.by_symbol[key] = local_name
            self.local_names.add(local_name)
        return self.by_symbol[key]

    def prune(self, code: str) -> None:
        """ Remove imports of names, which aren't used in ``code``. """
        used = set(re.findall(r"\b[A-Za-z_][A-Za-z0-9_]*\b", code))
        self.by_symbol = {key: local_name for key, local_name in self.by_symbol.items() if local_name in used}

    def reserve(self, name: str) -> None:
        """ Reserve a name defined in the generated module itself. """
        self.local_names.add(name)

    def _module_ref(self, module: str) -> str:
        if self.package is None or not module.startswith("bokeh"):
            return module
        package_parts = self.package.split(".")
        module_parts = module.split(".")
        common = 0
        while common < min(len(package_parts), len(module_parts)) and package_parts[common] == module_parts[common]:
            common += 1
        dots = "." * (len(package_parts) - common + 1)
        return dots + ".".join(module_parts[common:])

    def lines(self, indent: str = "", *, optional: bool | None = None) -> list[str]:
        """ Render import statements (sorted later by ruff). """
        by_module: dict[str, list[str]] = {}
        for (module, name), local_name in sorted(self.by_symbol.items()):
            if optional is not None and ((module, name) in self.optional) != optional:
                continue
            by_module.setdefault(module, []).append(name if name == local_name else f"{name} as {local_name}")
        result: list[str] = []
        for module, names in by_module.items():
            if len(names) == 1:
                result.append(f"{indent}from {self._module_ref(module)} import {names[0]}")
            else:
                result.append(f"{indent}from {self._module_ref(module)} import (")
                result.extend(f"{indent}    {name}," for name in names)
                result.append(f"{indent})")
        return result

#-----------------------------------------------------------------------------
# Rendering of type expressions
#-----------------------------------------------------------------------------

class UntypedPropertyError(Exception):
    """ A property, whose declaration can't be typed statically. """

type Env = dict[Any, str]

def union(*items: str) -> str:
    """ Render a union of type expressions, without duplicates. """
    members: list[str] = []
    for item in items:
        for member in split_union(item):
            if member not in members:
                members.append(member)
    if "Any" in members:
        return "Any"
    if "Never" in members and len(members) > 1:
        members.remove("Never")
    return " | ".join(members)

def split_union(expr: str) -> list[str]:
    """ Split a type expression into top-level union members. """
    members: list[str] = []
    depth = 0
    current = ""
    for char in expr:
        if char in "[(":
            depth += 1
        elif char in "])":
            depth -= 1
        if char == "|" and depth == 0:
            members.append(current.strip())
            current = ""
        else:
            current += char
    members.append(current.strip())
    return members

def defining_module(obj: Any) -> str:
    """ Module from which to import ``obj``. """
    module = getattr(obj, "__module__", None)
    if module is None:
        raise ValueError(f"can't determine the module of {obj!r}")
    if module == "typing" or module == "typing_extensions":
        return "typing"
    return module

class TypeRenderer:
    """ Render runtime type objects and properties as type expressions. """

    def __init__(self, imports: Imports) -> None:
        self.imports = imports
        self.untyped: list[str] = []
        # The module of the property class being rendered, for forward references.
        self.module = "bokeh"

    # runtime type objects (e.g. from __orig_bases__)

    def render(self, obj: Any, env: Env) -> str:
        if obj is None or obj is types.NoneType:
            return "None"
        if obj is typing.Any:
            return self.imports.name("typing", "Any")
        if obj is typing.Never or obj is typing.NoReturn:
            return self.imports.name("typing", "Never")
        if isinstance(obj, TypeVar):
            if obj in env:
                return env[obj]
            if obj.has_default():
                return self.render(obj.__default__, env)
            raise ValueError(f"unbound type variable {obj!r}")
        if isinstance(obj, str):
            return self.render_forward_ref(obj, self.module)
        if isinstance(obj, typing.ForwardRef):
            return self.render_forward_ref(obj.__forward_arg__, self.module)
        if isinstance(obj, TypeAliasType):
            return self.imports.name(defining_module(obj), obj.__name__)
        if isinstance(obj, types.UnionType) or get_origin(obj) is typing.Union:
            return union(*(self.render(arg, env) for arg in get_args(obj)))
        origin = get_origin(obj)
        if origin is typing.Literal:
            return f"{self.imports.name('typing', 'Literal')}[{', '.join(repr(arg) for arg in get_args(obj))}]"
        if origin is not None:
            args = get_args(obj)
            rendered_origin = self.render_class(origin) if isinstance(origin, type) else self.render(origin, env)
            if not args:
                return rendered_origin
            rendered_args = ", ".join(self.render(arg, env) for arg in args)
            return f"{rendered_origin}[{rendered_args}]"
        if isinstance(obj, type):
            rendered = self.render_class(obj)
            # A bare generic class, e.g. Instance(GlyphRenderer), has defaults or Any as type arguments.
            if obj.__type_params__:
                params_env: Env = {}
                for param in obj.__type_params__:
                    params_env[param] = self.render(param.__default__, params_env) if param.has_default() else self.imports.name("typing", "Any")
                rendered += f"[{', '.join(params_env.values())}]"
            return rendered
        raise ValueError(f"can't render {obj!r}")

    def render_class(self, cls: type) -> str:
        """ Render a class name, without type arguments. """
        if cls.__module__ == "builtins":
            return cls.__name__
        if cls.__module__ == "collections.abc":
            return self.imports.name("collections.abc", cls.__name__)
        return self.imports.name(cls.__module__, cls.__qualname__)

    def render_forward_ref(self, expr: str, module: str) -> str:
        """ Render a string annotation, given in ``module``. """
        imported = imported_names(module)
        names = {node.id for node in ast.walk(ast.parse(expr, mode="eval")) if isinstance(node, ast.Name)}
        mapping: dict[str, str] = {}
        for name in names:
            if name in imported:
                mapping[name] = self.imports.name(*imported[name])
            elif hasattr(builtins, name):
                mapping[name] = name
            else:
                mapping[name] = self.imports.name(module, name)
        return re.sub(r"\b[A-Za-z_][A-Za-z0-9_]*\b", lambda match: mapping.get(match.group(0), match.group(0)), expr)

    # properties

    def property_types(self, prop: Any) -> tuple[str, str]:
        """ Static ``(GetType, SetType)`` of a property instance. """
        cls = type(prop)
        rule = PROPERTY_RULES.get(cls.__name__) if cls.__module__.startswith("bokeh.core.property.") else None
        if rule is not None and cls.__type_params__:
            return rule(self, prop)
        # Properties of non-generic classes and of generic classes, whose type
        # parameters aren't inferred from arguments, take types from bases.
        env: Env = {}
        for param in cls.__type_params__:
            env[param] = self.render(param.__default__, env) if param.has_default() else self.imports.name("typing", "Any")
        return self.types_from_bases(cls, env)

    def types_from_bases(self, cls: type, env: Env) -> tuple[str, str]:
        from bokeh.core.property.bases import Property

        for base in cls.__dict__.get("__orig_bases__", cls.__bases__):
            origin = get_origin(base) or base
            if not (isinstance(origin, type) and issubclass(origin, Property)):
                continue
            args = get_args(base)
            params = origin.__type_params__
            base_env: Env = {}
            for i, param in enumerate(params):
                if i < len(args):
                    # Omitted type arguments are filled with defaults at runtime, which
                    # can refer to the base's own type parameters, e.g. Either[X, GetType].
                    base_env[param] = self.render_arg(args[i], {**env, **base_env}, cls)
                elif param.has_default():
                    base_env[param] = self.render(param.__default__, base_env)
                else:
                    base_env[param] = self.imports.name("typing", "Any")
            if origin is Property:
                return base_env[params[0]], base_env[params[1]]
            return self.types_from_bases(origin, base_env)
        raise ValueError(f"{cls} isn't a property class")

    def render_arg(self, arg: Any, env: Env, cls: type) -> str:
        self.module = cls.__module__
        return self.render(arg, env)

    def untyped_property(self, prop: Any, reason: str) -> tuple[str, str]:
        any_name = self.imports.name("typing", "Any")
        self.untyped.append(f"{prop} ({reason})")
        return any_name, any_name

def imported_names_in(tree: ast.Module) -> set[str]:
    return {alias.asname or alias.name for node in tree.body if isinstance(node, (ast.Import, ast.ImportFrom)) for alias in node.names}

def imported_names(module: str) -> dict[str, tuple[str, str]]:
    """ Names imported by ``module`` (including under ``TYPE_CHECKING``). """
    path = Path(import_module(module).__file__ or "")
    tree = ast.parse(path.read_text())
    package = module if path.name == "__init__.py" else module.rsplit(".", 1)[0]
    result: dict[str, tuple[str, str]] = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom):
            if node.level:
                base = package.split(".")[: len(package.split(".")) - node.level + 1]
                source = ".".join(base + ([node.module] if node.module else []))
            else:
                source = node.module or ""
            for alias in node.names:
                result[alias.asname or alias.name] = (source, alias.name)
    return result

# Static types of generic property classes, whose type parameters are inferred
# from arguments of their constructors. These follow constructors' signatures.

def _wrapped(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
    return renderer.property_types(prop.type_param)

def _nullable(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
    get_type, set_type = renderer.property_types(prop.type_param)
    return union(get_type, "None"), union(set_type, "None")

def _readonly(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
    get_type, _ = renderer.property_types(prop.type_param)
    return get_type, renderer.imports.name("typing", "Never")

def _either(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
    if len(prop.type_params) > MAX_OVERLOADED_TYPE_PARAMS:
        return renderer.untyped_property(prop, f"more than {MAX_OVERLOADED_TYPE_PARAMS} type parameters")
    param_types = [renderer.property_types(param) for param in prop.type_params]
    # pyright absorbs string literals into ``str`` when solving the type parameter,
    # so leave out string enumerations if another alternative accepts any string.
    if any("str" in split_union(get_type) for get_type, _ in param_types):
        param_types = [
            types for param, types in zip(prop.type_params, param_types, strict=True)
            if not (type(param).__name__ == "Enum" and all(isinstance(value, str) for value in param._enum._values))
        ]
    return union(*(get_type for get_type, _ in param_types)), union(*(set_type for _, set_type in param_types))

def _enum(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
    alias = prop._enum._alias
    if alias is not None:
        rendered = renderer.render(alias, {})
    else:
        rendered = f"{renderer.imports.name('typing', 'Literal')}[{', '.join(repr(value) for value in prop._enum._values)}]"
    return rendered, rendered

def _instance(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
    if prop._instance_type_by_name:
        # A type given by name is typed statically only with an explicit type
        # argument, e.g. ``Instance["Toolbar"](".models.tools.Toolbar")``.
        orig_class = getattr(prop, "__orig_class__", None)
        if orig_class is None:
            return renderer.untyped_property(prop, "instance type given by name")
        [arg] = get_args(orig_class)
        name = arg.__forward_arg__ if isinstance(arg, typing.ForwardRef) else getattr(arg, "__name__", None)
        if name != prop.instance_type.__name__:
            raise ValueError(f"{prop}: type argument {name!r} doesn't match the instance type {prop.instance_type.__name__!r}")
    rendered = renderer.render(prop.instance_type, {})
    return rendered, rendered

def _container(get_container: str, set_container: str) -> PropertyRule:
    """ A rule of a sequence property. Lowercase containers are builtins and
    capitalized ones are from ``collections.abc``. """
    def render_container(renderer: TypeRenderer, name: str) -> str:
        return renderer.imports.name("collections.abc", name) if name[0].isupper() else name

    def rule(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
        get_type, set_type = renderer.property_types(prop.item_type)
        return (
            f"{render_container(renderer, get_container)}[{get_type}]",
            f"{render_container(renderer, set_container)}[{set_type}]",
        )
    return rule

def _array(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
    any_name = renderer.imports.name("typing", "Any")
    return any_name, any_name

def _dict(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
    key_get, key_set = renderer.property_types(prop.keys_type)
    value_get, value_set = renderer.property_types(prop.values_type)
    mapping = renderer.imports.name("collections.abc", "Mapping")
    return f"dict[{key_get}, {value_get}]", f"{mapping}[{key_set}, {value_set}]"

def _tuple(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
    if len(prop.type_params) > MAX_OVERLOADED_TYPE_PARAMS:
        return renderer.untyped_property(prop, f"more than {MAX_OVERLOADED_TYPE_PARAMS} type parameters")
    param_types = [renderer.property_types(param) for param in prop.type_params]
    set_types = [set_type for _, set_type in param_types]
    get_type = f"tuple[{', '.join(get_type for get_type, _ in param_types)}]"
    set_type = f"tuple[{', '.join(set_types)}] | list[{union(*set_types)}]"
    return get_type, set_type

def _struct(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
    # Struct fields are typed statically only with an explicit type argument,
    # e.g. ``Struct[ImageIndex](index=Int, ...)``, where ``ImageIndex`` is a ``TypedDict``.
    orig_class = getattr(prop, "__orig_class__", None)
    if orig_class is None:
        return renderer.untyped_property(prop, "struct fields aren't typed")
    [arg] = get_args(orig_class)
    rendered = renderer.render(arg, {})
    return rendered, rendered

def _data_spec(renderer: TypeRenderer, prop: Any) -> tuple[str, str]:
    # DataSpec(value_type, ...) infers GetValue = SetValue from ``value_type``.
    get_type, _ = renderer.property_types(prop.value_type)
    spec_value = renderer.imports.name("bokeh._specs", "SpecValue")
    spec_input = renderer.imports.name("bokeh._specs", "SpecInput")
    return f"{spec_value}[{get_type}]", f"{spec_input}[{get_type}]"

type PropertyRule = Callable[[TypeRenderer, Any], tuple[str, str]]

# Rules by names of property classes in bokeh.core.property (classes are imported
# only after adding Bokeh's sources to sys.path).
PROPERTY_RULES: dict[str, PropertyRule] = {
    "Nullable": _nullable,
    "Required": _wrapped,
    "NotSerialized": _wrapped,
    "NonEmpty": _wrapped,
    "Len": _wrapped,
    "TypeOfAttr": _wrapped,
    "NonNegative": _wrapped,
    "Positive": _wrapped,
    "Interval": _wrapped,
    "Readonly": _readonly,
    "Either": _either,
    "Enum": _enum,
    "Object": _instance,
    "Instance": _instance,
    "Seq": _container("Sequence", "Sequence"),
    "List": _container("list", "Sequence"),
    "Set": _container("set", "Set"),
    "Array": _array,
    "Dict": _dict,
    "RestrictedDict": _dict,
    "Tuple": _tuple,
    "Struct": _struct,
    "DataSpec": _data_spec,
}

#-----------------------------------------------------------------------------
# Models
#-----------------------------------------------------------------------------

@dataclass
class ModelInfo:
    cls: type
    init_name: str
    bases: list[type]

    @property
    def module(self) -> str:
        return self.cls.__module__

    @property
    def own_properties(self) -> dict[str, Any]:
        return dict(self.cls.__dict__.get("__properties__", {}))

    @property
    def has_own_init(self) -> bool:
        """ Whether the model declares ``__init__()``, which then isn't generated.

        Model subclasses get wrappers of ``__init__()``, marked with
        ``__bokeh_initializer__``, which aren't declared by models.
        """
        init = self.cls.__dict__.get("__init__")
        return init is not None and not hasattr(init, "__bokeh_initializer__")

    @property
    def is_abstract(self) -> bool:
        from bokeh.core.has_props import is_abstract
        return is_abstract(self.cls)


def declared_arguments(init: Callable[..., None]) -> ast.arguments:
    """ Arguments of ``init`` as declared (models get synthesized ``__signature__``). """
    [node] = ast.parse(textwrap.dedent(inspect.getsource(init))).body
    assert isinstance(node, ast.FunctionDef)
    return node.args

def check_own_init(model: ModelInfo) -> None:
    """ Require ``**kwargs: Unpack[<Model>Init]`` in declared ``__init__()``. """
    kwarg = declared_arguments(model.cls.__dict__["__init__"]).kwarg
    expected = f"Unpack[{model.init_name}]"
    if kwarg is None or kwarg.annotation is None or ast.unparse(kwarg.annotation) != expected:
        raise ValueError(f"{model.cls.__qualname__}.__init__() in {model.module} must accept **kwargs: {expected}")

def init_args(renderer: TypeRenderer, model: ModelInfo) -> list[str]:
    """ Positional-only parameters of properties named in ``_init_args``. """
    from bokeh.core.has_props import HasProps
    cls = model.cls
    assert issubclass(cls, HasProps)
    params: list[str] = []
    names: tuple[str, ...] = getattr(cls, "_init_args", ())
    for name in names:
        if name.startswith("*"):
            prop = cls.lookup(name[1:]).property
            item_type = getattr(prop, "item_type", None)
            if item_type is None:
                raise ValueError(f"{model.cls.__qualname__}._init_args: {name[1:]} isn't a list property")
            _, set_type = renderer.property_types(item_type)
            params.append(f"*{name[1:]}: {set_type}")
        else:
            _, set_type = renderer.property_types(cls.lookup(name).property)
            params.append(f"{name}: {set_type} = ...")
    if params and not params[-1].startswith("*"):
        params.append("/")
    return params

def collect_models() -> list[ModelInfo]:
    """ Collect all ``HasProps`` subclasses, with bases before subclasses. """
    for module in ROOT_MODULES:
        import_module(module)

    from bokeh.core.has_props import HasProps

    classes: set[type] = set()
    def visit(cls: type) -> None:
        subclass: type
        for subclass in cls.__subclasses__():
            if subclass.__module__.startswith("bokeh.") and subclass not in classes:
                classes.add(subclass)
                visit(subclass)
    visit(HasProps)

    def model_bases(cls: type) -> list[type]:
        return [base for base in cls.__bases__ if base in classes]

    sorter: graphlib.TopologicalSorter[type] = graphlib.TopologicalSorter()
    for cls in sorted(classes, key=lambda cls: (cls.__module__, cls.__qualname__)):
        sorter.add(cls, *model_bases(cls))
    ordered = list(sorter.static_order())

    names = init_names(ordered)
    return [ModelInfo(cls, names[cls], model_bases(cls)) for cls in ordered]

def init_names(classes: list[type]) -> dict[type, str]:
    """ Names of typed dicts, unique across all models.

    When names of models clash, the model exported from a public namespace keeps
    the plain name, and others are prefixed with their first-level sub-module,
    e.g. ``bokeh.models.dom.Div`` gets ``DomDivInit``.
    """
    by_name: dict[str, list[type]] = {}
    for cls in classes:
        by_name.setdefault(cls.__name__, []).append(cls)

    result: dict[type, str] = {}
    for name, clashing in by_name.items():
        if len(clashing) == 1:
            result[clashing[0]] = f"{name}Init"
            continue
        public = [cls for cls in clashing if is_public(cls)]
        if len(public) != 1:
            raise ValueError(f"can't name typed dicts of clashing models: {', '.join(f'{cls.__module__}.{name}' for cls in clashing)}")
        for cls in clashing:
            if cls in public:
                result[cls] = f"{name}Init"
            else:
                parts = cls.__module__.split(".")
                prefix = parts[2] if len(parts) > 2 else parts[-1]
                result[cls] = f"{prefix.title().replace('_', '')}{name}Init"
    return result

def is_public(cls: type) -> bool:
    for namespace in PUBLIC_NAMESPACES:
        if getattr(import_module(namespace), cls.__name__, None) is cls:
            return True
    return False

#-----------------------------------------------------------------------------
# Typed dicts
#-----------------------------------------------------------------------------

def optional_imports(imports: Imports) -> list[str]:
    """ Imports of types from optional dependencies, e.g. pandas. """
    lines = imports.lines(indent="    ", optional=True)
    if not lines:
        return []
    return ["", "try:", *lines, "except ImportError:", "    pass # types of optional dependencies are available only if installed"]

def generate_inits(models: list[ModelInfo]) -> tuple[str, list[str]]:
    imports = Imports(package="bokeh")
    for model in models:
        imports.reserve(model.init_name)
    renderer = TypeRenderer(imports)
    typed_dict = imports.name("typing", "TypedDict")

    by_class = {model.cls: model for model in models}
    body: list[str] = []
    for model in models:
        bases = [by_class[base].init_name for base in model.bases] or [typed_dict]
        body.append("")
        body.append(f"class {model.init_name}({', '.join(bases)}, total=False):")
        body.append(f'    """ Keyword arguments of :class:`~{model.module}.{model.cls.__qualname__}`. """')
        for name, prop in model.own_properties.items():
            if prop._readonly or name.startswith("_"):
                continue  # Readonly and private properties aren't initialized by users.
            _, set_type = renderer.property_types(prop)
            body.append(f"    {name}: {set_type}")
        body.append("")
    imports.prune("\n".join(body))

    lines = [
        LICENSE_HEADER.rstrip("\n"),
        "# ruff: noqa: E501",
        '""" Typed keyword arguments of Bokeh\'s models.',
        "",
        "Generated by ``tools/codegen/inits.py``. Don't edit.",
        "",
        '"""',
        "",
        "#-----------------------------------------------------------------------------",
        "# Boilerplate",
        "#-----------------------------------------------------------------------------",
        "from __future__ import annotations",
        "",
        "import logging # isort:skip",
        "log = logging.getLogger(__name__)",
        "",
        "#-----------------------------------------------------------------------------",
        "# Imports",
        "#-----------------------------------------------------------------------------",
        "",
        *imports.lines(optional=False),
        *optional_imports(imports),
        "",
        "#-----------------------------------------------------------------------------",
        "# Globals and constants",
        "#-----------------------------------------------------------------------------",
        "",
        "__all__ = (",
        *(f"    {model.init_name!r}," for model in sorted(models, key=lambda model: model.init_name)),
        ")",
        "",
        "#-----------------------------------------------------------------------------",
        "# General API",
        "#-----------------------------------------------------------------------------",
        *body,
        "#-----------------------------------------------------------------------------",
        "# Code",
        "#-----------------------------------------------------------------------------",
    ]
    return "\n".join(lines) + "\n", renderer.untyped

#-----------------------------------------------------------------------------
# Stubs in model modules
#-----------------------------------------------------------------------------

def stub_block(model: ModelInfo, indent: str, imports: Imports) -> list[str]:
    if model.has_own_init:
        check_own_init(model)
        return []
    params = ["self", *init_args(TypeRenderer(imports), model), f"**kwargs: Unpack[{model.init_name}]"]
    # PEP 692 allows positional-only parameters named like keys, but pyright rejects them.
    ignore = "  # pyright: ignore[reportGeneralTypeIssues]" if len(params) > 2 else ""
    lines = [f"{indent}{GENERATED_HEADER}", f"{indent}if TYPE_CHECKING:"]
    inner = indent + "    "
    if model.is_abstract:
        lines.append(f"{inner}@abstractmethod")
    lines.append(f"{inner}def __init__({', '.join(params)}) -> None: ...{ignore}")
    lines.append(f"{indent}{GENERATED_FOOTER}")
    return lines

def remove_generated(lines: list[str]) -> list[str]:
    result: list[str] = []
    skipping = False
    for line in lines:
        if line.strip() == GENERATED_HEADER:
            skipping = True
            if result and result[-1].strip() == "":
                result.pop()
            continue
        if skipping:
            if line.strip() == GENERATED_FOOTER:
                skipping = False
            continue
        result.append(line)
    return result

def generate_stubs(module: str, models: list[ModelInfo]) -> tuple[Path, str]:
    path = Path(import_module(module).__file__ or "")
    source = "\n".join(remove_generated(path.read_text().splitlines()))
    tree = ast.parse(source)
    lines = source.splitlines()
    if "TYPE_CHECKING" not in imported_names_in(tree):
        raise ValueError(f"{module} must import TYPE_CHECKING from typing")

    module_models = {model.cls.__name__: model for model in models if model.module == module}
    imports = Imports(package=module.rsplit(".", 1)[0], own_module=module)
    insertions: list[tuple[int, list[str]]] = []
    for node in tree.body:
        if isinstance(node, ast.ClassDef) and node.name in module_models:
            model = module_models[node.name]
            last = node.body[-1]
            end = last.end_lineno or last.lineno
            indent = " " * node.body[0].col_offset
            if block := stub_block(model, indent, imports):
                insertions.append((end, ["", *block]))

    # imports, placed after the last top-level import statement
    imports.prune("\n".join(line for _, block in insertions for line in block))
    init_names = sorted(model.init_name for model in module_models.values() if not model.has_own_init)
    if any(model.is_abstract and not model.has_own_init for model in module_models.values()):
        imports.name("abc", "abstractmethod")
    if init_names:
        imports.name("typing", "Unpack")
    for name in init_names:
        imports.name(INITS_MODULE, name)
    if init_names:
        last_import = max(node.end_lineno or node.lineno for node in tree.body if isinstance(node, (ast.Import, ast.ImportFrom)))
        import_block = [
            "",
            GENERATED_HEADER,
            "if TYPE_CHECKING:",
            *imports.lines(indent="    "),
            GENERATED_FOOTER,
        ]
        insertions.append((last_import, import_block))

    for end, block in sorted(insertions, key=lambda item: item[0], reverse=True):
        lines[end:end] = block
    return path, "\n".join(lines) + "\n"

#-----------------------------------------------------------------------------
# Typing tests
#-----------------------------------------------------------------------------

def enum_known_gaps(cls: type) -> dict[str, str]:
    """ Expected checker errors of ``Enum`` properties declared in ``cls``.

    Both checkers widen ``Enum("a", "b", ...)`` to ``str``. pyright also widens
    ``Enum(X, default=...)`` to ``str`` (a likely pyright bug), which
    ``Enum(X)(default=...)`` avoids. See ``tests/typing/property_types.py.txt``.
    """
    import inspect
    import textwrap

    tree = ast.parse(textwrap.dedent(inspect.getsource(cls)))
    gaps: dict[str, str] = {}
    for node in ast.walk(tree):
        if not (isinstance(node, ast.Assign) and isinstance(node.value, ast.Call)):
            continue
        call = node.value
        # Enum(...)(default=...) clones the property with a new default
        if isinstance(call.func, ast.Call):
            call = call.func
        if not (isinstance(call.func, ast.Name) and call.func.id == "Enum"):
            continue
        if call.args and isinstance(call.args[0], ast.Constant):
            gap = "mypy: assert-type; pyright: reportAssertTypeFailure"
        elif any(kw.arg == "default" for kw in call.keywords):
            gap = "pyright: reportAssertTypeFailure"
        else:
            continue
        gaps.update((target.id, gap) for target in node.targets if isinstance(target, ast.Name))
    return gaps

def generate_typing_test(models: list[ModelInfo]) -> str:
    from bokeh.core.property.dataspec import DataSpec

    imports = Imports()
    renderer = TypeRenderer(imports)
    assert_type = imports.name("typing", "assert_type")
    body: list[str] = []
    for model in models:
        if model.module not in STUB_MODULES:
            continue
        model_name = imports.name(model.module, model.cls.__name__)
        body.append("")
        body.append(f"# {model.module}.{model.cls.__name__}")
        known_gaps = enum_known_gaps(model.cls)
        for name, prop in model.own_properties.items():
            if getattr(prop, "_include", None) is not None:
                continue  # Properties of included mixins aren't declared statically yet.
            get_type, set_type = renderer.property_types(prop)
            if isinstance(prop, DataSpec):
                descriptor = imports.name("bokeh.core.property.descriptors", "DataSpecPropertyDescriptor")
            else:
                descriptor = imports.name("bokeh.core.property.descriptors", "PropertyDescriptor")
            gap = f"  # KNOWN GAP # {known_gaps[name]}" if name in known_gaps else ""
            body.append(f"{assert_type}({model_name}.{name}, {descriptor}[{get_type}, {set_type}]){gap}")
    lines = [
        "# Copyright (c) Anaconda, Inc., and Bokeh Contributors.",
        "# All rights reserved. The full license is in the file LICENSE.txt.",
        "",
        "# Static types of properties of models with generated typed dicts. Typed dicts",
        "# are generated with the same types, so these verify the generated types.",
        "#",
        "# Generated by tools/codegen/inits.py. Don't edit.",
        "",
        *imports.lines(),
        *body,
    ]
    return "\n".join(lines) + "\n"

#-----------------------------------------------------------------------------
# Main
#-----------------------------------------------------------------------------

def sort_imports(path: Path, content: str) -> str:
    """ Sort imports with ruff, the same way as ``ruff check --select I --fix``. """
    import subprocess
    result = subprocess.run(
        ["ruff", "check", "--quiet", "--select", "I", "--fix", "--exit-zero", "--stdin-filename", str(path), "-"],
        input=content, capture_output=True, text=True, cwd=TOP_PATH, check=True,
    )
    return result.stdout

def outputs() -> tuple[dict[Path, str], list[str]]:
    sys.path.insert(0, str(SRC_PATH))
    models = collect_models()
    inits, untyped = generate_inits(models)
    result = {SRC_PATH / "bokeh" / "inits.py": inits}
    for module in STUB_MODULES:
        path, source = generate_stubs(module, models)
        result[path] = source
    result[TYPING_TEST_PATH] = generate_typing_test(models)
    return {path: sort_imports(path, content) for path, content in result.items()}, untyped

def main() -> int:
    parser = ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--check", action="store_true", help="fail if generated files are outdated")
    parser.add_argument("--verbose", action="store_true", help="list properties typed as Any")
    args = parser.parse_args()

    files, untyped = outputs()
    outdated = [path for path, content in files.items() if not path.exists() or path.read_text() != content]
    if args.verbose:
        for prop in untyped:
            print(f"untyped: {prop}")
    if args.check:
        for path in outdated:
            print(f"outdated: {path.relative_to(TOP_PATH)}")
        if outdated:
            print("run: python -m tools.codegen.inits")
        return 1 if outdated else 0
    for path in outdated:
        path.write_text(files[path])
        print(f"updated: {path.relative_to(TOP_PATH)}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
