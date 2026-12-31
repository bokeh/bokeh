#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt.
#-----------------------------------------------------------------------------

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path
from types import ModuleType, SimpleNamespace
from typing import Any

import pytest

import bokeh.embed.resources as ber
from bokeh import __version__
from bokeh.core.properties import Any as AnyProperty, Instance, Override
from bokeh.document import Document
from bokeh.embed import embed
from bokeh.embed.resources import (
    ExtensionRequirement,
    ResolvedResource,
    ResolvedResources,
    ResourceAssetRequirement,
    ResourceRequirements,
)
from bokeh.model import DataModel, Model
from bokeh.models import (
    ColorBar,
    CustomJS,
    DataTable,
    Div,
    LinearAxis,
    LinearColorMapper,
    Markdown,
    Paragraph,
    Range1d,
    SizeBar,
    Slider,
    StringEditor,
    StringFormatter,
    TableColumn,
    Title,
)
from bokeh.models.ui.notifications import Notifications
from bokeh.resources import ResourceConflictError, Resources
from bokeh.settings import PrioritizedSetting, settings
from bokeh.util.compiler import CompilationError, JavaScript


@pytest.fixture(autouse=True)
def isolate_extension_state(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ber, "extension_dirs", {})
    monkeypatch.delenv("BOKEH_DEV", raising=False)


@pytest.mark.parametrize(("kwargs", "message"), [
    ({"kind": "unknown", "url": "extension.js"}, "kind"),
    ({"kind": "script"}, "exactly one"),
    ({"kind": "script", "url": "extension.js", "content": "void 0"}, "exactly one"),
    ({"kind": "script", "url": "extension.js", "package": "extension"}, "exactly one"),
    ({"kind": "script", "url": 1}, "url must be a string"),
    ({"kind": "script", "package": ""}, "non-empty string"),
    ({"kind": "script", "url": "extension.js", "module": 1}, "module must be a boolean"),
    ({"kind": "style", "url": "extension.css", "module": True}, "cannot be JavaScript modules"),
    ({"kind": "style", "package": "extension"}, "must be scripts"),
])
def test_resource_asset_requirement_rejects_invalid_values(kwargs: dict[str, Any], message: str) -> None:
    with pytest.raises(ValueError, match=message):
        ResourceAssetRequirement(**kwargs)


def test_resource_asset_requirement_schema_round_trip() -> None:
    asset = ResourceAssetRequirement(
        "script", content="export const value = 1", integrity="sha384-example",
        crossorigin="anonymous", module=True,
    )

    data = asset.to_dict()

    assert data["module"] is True
    assert ResourceAssetRequirement.from_dict(data) == asset
    package = ResourceAssetRequirement("script", package="example")
    assert ResourceAssetRequirement.from_dict(package.to_dict()) == package
    with pytest.raises(ValueError, match="must be objects"):
        ResourceAssetRequirement.from_dict([])  # type: ignore[arg-type]


def test_extension_requirement_validates_schema() -> None:
    asset = ResourceAssetRequirement("script", url="extension.js")
    extension = ExtensionRequirement("example", (asset,))

    assert ExtensionRequirement.from_dict(extension.to_dict()) == extension
    with pytest.raises(ValueError, match="non-empty strings"):
        ExtensionRequirement("", ())
    with pytest.raises(ValueError, match="ResourceAssetRequirement"):
        ExtensionRequirement("example", (object(),))  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="must be objects"):
        ExtensionRequirement.from_dict([])  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="must be an array"):
        ExtensionRequirement.from_dict({"name": "example", "assets": {}})
    with pytest.raises(ValueError, match="non-empty strings"):
        ExtensionRequirement.from_dict({"assets": []})


def test_resource_requirements_validate_schema() -> None:
    asset = ResourceAssetRequirement("script", url="extension.js")
    extension = ExtensionRequirement("example", (asset,))

    with pytest.raises(ValueError, match="unknown Bokeh resource components"):
        ResourceRequirements(("unknown",))  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="must be unique"):
        ResourceRequirements(("bokeh/core", "bokeh/core"))
    with pytest.raises(ValueError, match="unique names"):
        ResourceRequirements(extensions=(extension, extension))
    with pytest.raises(ValueError, match="must be an object"):
        ResourceRequirements.from_dict([])  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="components must be an array"):
        ResourceRequirements.from_dict({"components": (), "extensions": []})
    with pytest.raises(ValueError, match="extensions must be an array"):
        ResourceRequirements.from_dict({"components": [], "extensions": ()})
    with pytest.raises(ValueError, match="unknown component"):
        ResourceRequirements.from_dict({"components": ["unknown"], "extensions": []})


def test_resolved_resources_schema_and_asset_digest() -> None:
    asset = ResolvedResource(
        "script", content="export const value = 1", integrity="sha384-example",
        crossorigin="anonymous", nonce="example", module=True,
    )
    resolved = ResolvedResources(
        ResourceRequirements(), Resources(mode="none"), "1.2.3", (asset,),
    )

    assert asset.to_dict()["module"] is True
    assert asset.to_dict()["content_sha256"] == hashlib.sha256(b"export const value = 1").hexdigest()
    assert resolved.to_dict()["assets"] == [asset.to_dict()]
    assert not hasattr(resolved, "fingerprint")


def test_cdn_version_override_applies_to_external_bootstrap(
        cdn_version_setting: PrioritizedSetting[str | None], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("BOKEH_CDN_VERSION", "4.0.0+local")
    result = embed(Div(text="example"))

    external = result.external("/payload.json", resources=Resources(mode="cdn", external_only=True))

    assert 'src="https://cdn.bokeh.org/bokeh/release/bokeh-embed-bootstrap-4.0.0.min.js"' in external.bootstrap
    assert 'data-bokeh-resource-override-version="4.0.0+local"' in external.bootstrap
    assert external.resources.policy.override_version == "4.0.0+local"
    assert external.resources.bokeh_version == __version__
    assert json.loads(external.payload)["bokeh_version"] == __version__
    assert result.bokeh_version == __version__


@pytest.mark.parametrize("renderer", ["fragment", "external", "page"])
def test_runtime_override_version_is_preserved_in_declaration(renderer: str) -> None:
    result = embed(Div(text="example"))
    policy = Resources(mode="none", override_version="4.0.0rc1+local", nonce='" data-extra="<&')

    if renderer == "fragment":
        html = result.fragment(resources=policy).html
    elif renderer == "external":
        external = result.external("/payload.json", resources=policy)
        html = external.html
        assert json.loads(external.payload)["bokeh_version"] == __version__
    else:
        html = result.page(resources=policy)

    assert 'data-bokeh-resource-override-version="4.0.0rc1+local"' in html
    assert 'nonce="&quot; data-extra=&quot;&lt;&amp;"' in html
    assert result.bokeh_version == __version__
    assert result.to_dict()["bokeh_version"] == __version__


def test_resource_free_declaration_does_not_inherit_global_cdn_version(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings.cdn_version, "_user_value", "4.0.0")
    result = embed(Div(text="example"))

    fragment = result.fragment(resources="none")
    external = result.external("/payload.json", resources="none")

    assert "data-bokeh-resource-override-version" not in fragment.script
    assert "data-bokeh-resource-override-version" not in external.bootstrap
    assert fragment.resources.policy.override_version is None
    assert external.resources.policy.override_version is None


def test_join_extension_url() -> None:
    assert ber._join_extension_url("https://example.test/root", "child", "file.js") == \
        "https://example.test/root/child/file.js"


class _ExtensionModel:
    def __init__(self, name: str) -> None:
        self.__view_module__ = f"{name}.models"


def _extension_model(name: str) -> Any:
    return _ExtensionModel(name)


def _install_extension_module(
    monkeypatch: pytest.MonkeyPatch, base_dir: Path, name: str,
) -> Path:
    base_dir.mkdir()
    module = ModuleType(name)
    module.__file__ = str(base_dir / "__init__.py")
    monkeypatch.setitem(sys.modules, name, module)
    (base_dir / "bokeh.ext.json").write_text("{}")
    (base_dir / "dist").mkdir()
    return base_dir


def test_bundle_extensions_resolves_package_metadata(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    name = "metadata_extension"
    base_dir = _install_extension_module(monkeypatch, tmp_path / name, name)
    artifact = base_dir / "dist" / "custom.js"
    artifact.write_text("export const value = 1")
    (base_dir / "package.json").write_text(json.dumps({
        "name": "@example/extension", "version": "1.2.3", "module": "dist/custom.js",
    }))

    [bundle] = ber.bundle_extensions({_extension_model(name)}, Resources(mode="server", root_url="https://host.test/app/"))

    version_hash = hashlib.sha256(b"1.2.3").hexdigest()
    assert bundle.artifact_path == artifact
    assert bundle.name == name
    assert bundle.server_url == f"https://host.test/app/static/extensions/{name}/custom.js?v={version_hash}"
    assert bundle.cdn_url == "https://unpkg.com/@example/extension@1.2.3/dist/custom.js"
    assert ber.extension_dirs[name] == artifact.parent


def test_bundle_extensions_resolves_package_default_artifact(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    name = "default_artifact_extension"
    base_dir = _install_extension_module(monkeypatch, tmp_path / name, name)
    artifact = base_dir / "dist" / f"{name}.js"
    artifact.write_text("export const value = 1")
    (base_dir / "package.json").write_text(json.dumps({"name": name, "version": "2.0.0"}))

    [bundle] = ber.bundle_extensions({_extension_model(name)}, Resources(mode="server"))

    assert bundle.artifact_path == artifact
    assert bundle.cdn_url is None


def test_bundle_extensions_falls_back_from_invalid_package_metadata(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    name = "fallback_extension"
    base_dir = _install_extension_module(monkeypatch, tmp_path / name, name)
    artifact = base_dir / "dist" / f"{name}.min.js"
    artifact.write_text("globalThis.extension = true")
    (base_dir / "package.json").write_text("not-json")

    [bundle] = ber.bundle_extensions({_extension_model(name)}, Resources(mode="server"))

    assert bundle.artifact_path == artifact
    assert bundle.cdn_url is None


def test_bundle_extensions_rejects_invalid_or_missing_artifacts(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    invalid_name = "invalid_package_extension"
    invalid_dir = _install_extension_module(monkeypatch, tmp_path / invalid_name, invalid_name)
    (invalid_dir / "package.json").write_text("{}")
    with pytest.raises(ValueError, match="Missing package name"):
        ber.bundle_extensions({_extension_model(invalid_name)}, Resources(mode="server"))

    missing_name = "missing_artifact_extension"
    _install_extension_module(monkeypatch, tmp_path / missing_name, missing_name)
    with pytest.raises(ValueError, match="can't resolve artifact path"):
        ber.bundle_extensions({_extension_model(missing_name)}, Resources(mode="server"))


def test_bundle_extensions_skips_non_packages(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    no_file_name = "no_file_extension"
    no_file_module = ModuleType(no_file_name)
    no_file_module.__file__ = None
    monkeypatch.setitem(sys.modules, no_file_name, no_file_module)

    missing_file_attr_name = "missing_file_attr_extension"
    missing_file_attr_module = ModuleType(missing_file_attr_name)
    assert not hasattr(missing_file_attr_module, "__file__")
    monkeypatch.setitem(sys.modules, missing_file_attr_name, missing_file_attr_module)

    no_marker_name = "no_marker_extension"
    no_marker_dir = tmp_path / no_marker_name
    no_marker_dir.mkdir()
    no_marker_module = ModuleType(no_marker_name)
    no_marker_module.__file__ = str(no_marker_dir / "__init__.py")
    monkeypatch.setitem(sys.modules, no_marker_name, no_marker_module)

    assert ber.bundle_extensions(
        {
            _extension_model(no_file_name),
            _extension_model(missing_file_attr_name),
            _extension_model(no_marker_name),
        },
        Resources(mode="server"),
    ) == []


def test_bundle_extensions_skips_dynamically_created_application_modules(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    app_name = "bokeh_app_0123456789abcdef0123456789abcdef"
    extension_name = "application_extension"
    base_dir = _install_extension_module(monkeypatch, tmp_path / extension_name, extension_name)
    artifact = base_dir / "dist" / f"{extension_name}.min.js"
    artifact.write_text("globalThis.extension = true")

    class ApplicationModel:
        __view_module__ = f"{app_name}.models"

    class ExtensionModel:
        __view_module__ = f"{extension_name}.models"

    monkeypatch.setattr(ber, "HasProps", SimpleNamespace(
        model_class_reverse_map={
            "ApplicationModel": ApplicationModel,
            "ExtensionModel": ExtensionModel,
        },
    ))

    # Modules of server applications are created dynamically and cannot be
    # imported once the application that created them has been discarded.
    # Regular extensions have to be bundled as usual.
    [bundle] = ber.bundle_extensions(None, Resources(mode="server"))

    assert bundle.name == extension_name
    assert bundle.artifact_path == artifact


def test_bundle_extensions_resolves_symlinked_install_root(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    name = "symlinked_extension"
    artifact_name = f"{name}.min.js"
    cache = _install_extension_module(monkeypatch, tmp_path / name, name)
    (cache / "__init__.py").touch()
    (cache / "dist" / artifact_name).write_text("globalThis.extension = true")

    # In a symlinked install the files point into a shared cache, while the
    # directories under site-packages are real.
    site_packages = tmp_path / "site-packages" / name
    (site_packages / "dist").mkdir(parents=True)
    try:
        for rel in ("__init__.py", "bokeh.ext.json", f"dist/{artifact_name}"):
            (site_packages / rel).symlink_to(cache / rel)
    except OSError as exc:
        if getattr(exc, "winerror", None) == 1314:
            pytest.skip("Creating symlinks requires additional privileges on Windows")
        raise

    sys.modules[name].__file__ = str(site_packages / "__init__.py")

    ber.bundle_extensions({_extension_model(name)}, Resources(mode="server"))

    assert ber.extension_dirs[name] == cache.resolve() / "dist"


def test_packaged_extension_requirements_resolve_under_each_policy(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    name = "logical_extension"
    base_dir = _install_extension_module(monkeypatch, tmp_path / name, name)
    artifact = base_dir / "dist" / "custom.js"
    artifact.write_text("globalThis.logical_extension = true")
    (base_dir / "package.json").write_text(json.dumps({
        "name": "@example/logical-extension", "version": "1.2.3", "module": "dist/custom.js",
    }))

    class RegisteredModel:
        __view_module__ = f"{name}.models"

    monkeypatch.setattr(ber, "HasProps", SimpleNamespace(
        model_class_reverse_map={"RegisteredModel": RegisteredModel},
    ))
    requirements = ResourceRequirements((), (
        ExtensionRequirement(f"package:{name}", (ResourceAssetRequirement("script", package=name),)),
    ))

    inline = Resources(mode="inline").resolve(requirements)
    server = Resources(mode="server", root_url="https://host.test/app/").resolve(requirements)
    cdn = Resources(mode="cdn").resolve(requirements)
    relative = Resources(mode="relative", root_dir=tmp_path).resolve(requirements)
    absolute = Resources(mode="absolute").resolve(requirements)

    assert inline.assets[0].content is not None
    assert "globalThis.logical_extension = true" in inline.assets[0].content
    assert server.assets[0].url is not None
    assert server.assets[0].url.startswith(f"https://host.test/app/static/extensions/{name}/custom.js?v=")
    assert cdn.assets[0].url == "https://unpkg.com/@example/logical-extension@1.2.3/dist/custom.js"
    assert relative.assets[0].url == f"{name}/dist/custom.js"
    assert absolute.assets[0].url == str(artifact)
    assert requirements.extensions[0].assets[0].to_dict() == {"kind": "script", "package": name}


@pytest.mark.parametrize(("mode", "expected"), [
    ("none", "none"),
    ("inline", "inline"),
    ("offline", "offline"),
    ("cdn", "cdn"),
])
def test_server_extension_resources_honors_requested_policy(mode: str, expected: str) -> None:
    default = Resources(mode="server", minified=False, root_url="https://default.test/")

    policy = ber.server_extension_resources(
        default, mode=mode, minified="true", root_url="https://host.test/app/",
    )

    assert policy.mode == expected
    assert policy.minified is True
    assert policy.root_url is None


def test_server_extension_resources_preserves_defaults_and_server_root() -> None:
    default = Resources(mode="cdn", minified=False)

    assert ber.server_extension_resources(
        default, mode=None, minified=None, root_url="https://host.test/app/",
    ) is default
    server = ber.server_extension_resources(
        default, mode="server", minified="false", root_url="https://host.test/app/",
    )
    assert server == Resources(mode="server", minified=False, root_url="https://host.test/app/")


@pytest.mark.parametrize("mode", ["relative", "absolute"])
def test_server_extension_resources_transports_host_filesystem_modes(
    mode: str, monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    name = "server_transport_extension"
    base_dir = _install_extension_module(monkeypatch, tmp_path / name, name)
    artifact = base_dir / "dist" / f"{name}.js"
    artifact.write_text("export const value = 1")
    policy = ber.server_extension_resources(
        Resources(mode="cdn"), mode=mode, minified="false", root_url="/proxy/",
    )

    empty = ber.resolve_server_extensions(policy, ())
    resolved = policy.resolve(ResourceRequirements((), (
        ExtensionRequirement(name, (ResourceAssetRequirement("script", package=name),)),
    )), extension_model_types=(_extension_model(name),))

    assert policy.mode == "server"
    assert policy.minified is False
    assert policy.root_url == "/proxy/"
    assert empty.assets == ()
    assert resolved.assets[0].url == f"/proxy/static/extensions/{name}/{name}.js"


def test_resolve_server_extensions_skips_discovery_for_host_owned_resources(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail() -> ResourceRequirements:
        raise AssertionError("host-owned resources must not discover registered extensions")

    monkeypatch.setattr(ber, "requirements_for_all_models", fail)

    resolved = ber.resolve_server_extensions(Resources(mode="none"))

    assert resolved.requirements == ResourceRequirements((), ())
    assert resolved.assets == ()


@pytest.mark.parametrize("mode", ["inline", "offline"])
def test_server_restrictive_model_snapshot_includes_document_context(mode: str) -> None:
    class RootCallback(CustomJS):
        __javascript__ = []

    class DocumentCallback(CustomJS):
        __javascript__ = []

    class CallbackArgument(CustomJS):
        __javascript__ = []

    class SessionNotifications(Notifications):
        __javascript__ = []

    class UnusedCustomJS(CustomJS):
        __javascript__ = ["https://example.test/unused.js"]

    document = Document()
    root = Div(text="session")
    root.js_on_change("text", RootCallback(code=""))
    argument = CallbackArgument(code="")
    callback = DocumentCallback(args={"dependency": argument}, code="")
    document.js_on_event("document_ready", callback)
    document.config.notifications = SessionNotifications()
    document.add_root(root)
    policy = Resources(mode=mode)

    try:
        snapshot = ber.server_extension_model_types(policy, document, (UnusedCustomJS,))
        assert isinstance(snapshot, tuple)
        assert {Div, RootCallback, DocumentCallback, CallbackArgument, SessionNotifications, type(document.config)} <= set(snapshot)
        assert callback.id not in document.models
        assert argument.id not in document.models
        assert UnusedCustomJS not in snapshot

        document.add_root(UnusedCustomJS(code=""))
        assert UnusedCustomJS not in snapshot
        assert UnusedCustomJS in ber.server_extension_model_types(policy, document)
    finally:
        Model.clear_extensions()


@pytest.mark.parametrize("mode", ["inline", "offline"])
def test_server_document_discovery_needs_no_registry_16128(mode: str, monkeypatch: pytest.MonkeyPatch) -> None:
    document = Document()
    monkeypatch.setattr(document, "serialization_model_types", lambda: (Div,))
    assert ber.server_extension_model_types(Resources(mode=mode), document, (Slider,)) == (Div,)


def test_server_host_owned_model_snapshot_skips_document_traversal(monkeypatch: pytest.MonkeyPatch) -> None:
    def fail(*values: Any) -> None:
        raise AssertionError("host-owned resources must not inspect the document")

    monkeypatch.setattr(Document, "serialization_model_types", fail)

    assert ber.server_extension_model_types(Resources(mode="none"), Document()) == ()


@pytest.mark.parametrize("mode", ["inline", "offline"])
@pytest.mark.parametrize("definition_kind", ["default", "factory", "nested-override", "instance-kind"])
@pytest.mark.parametrize("dependency_kind", ["implementation", "url"])
def test_server_resources_include_dependencies_of_serialized_definitions(
    mode: str, definition_kind: str, dependency_kind: str, monkeypatch: pytest.MonkeyPatch,
) -> None:
    from bokeh.core.properties import Nullable

    class Hidden(CustomJS):
        __implementation__ = JavaScript("export const value = 1") if dependency_kind == "implementation" else None
        __javascript__ = ["https://example.test/definition-dependency.js"] if dependency_kind == "url" else []

    if definition_kind == "nested-override":
        class BaseDefinition(DataModel):
            __javascript__ = []
            child = Instance(CustomJS, default=CustomJS(code=""))

        class Definition(BaseDefinition):
            __javascript__ = []
            child = Override(default=CustomJS(args={"nested": Hidden(code="")}, code=""))
    else:
        class Definition(DataModel):
            __javascript__ = []
            child = Instance(
                Hidden if definition_kind == "instance-kind" else CustomJS,
                **({} if definition_kind == "instance-kind" else {
                    "default": (lambda: Hidden(code="")) if definition_kind == "factory" else Hidden(code=""),
                }),
            )

    compiled: set[type[Any]] = set()

    def bundle_models(models: Any) -> str:
        compiled.update(models)
        return "compiled-hidden-definition-model"

    monkeypatch.setattr(ber, "bundle_models", bundle_models)
    document = Document()

    class Holder(DataModel):
        __javascript__ = []
        target = Nullable(Instance(Definition), default=None)

    document.js_on_event("document_ready", CustomJS(code="", user_data=Holder()))
    policy = Resources(mode=mode)
    try:
        wire = document.to_json(deferred=False)
        definition = next(item for item in wire["defs"] if item["name"] == Definition.__qualified_model__)
        assert wire["roots"] == []
        if definition_kind == "nested-override":
            assert definition["extends"]["id"] == BaseDefinition.__qualified_model__
            default = definition["overrides"][0]["default"]
            assert default["args"]["entries"][0][1]["$type"] == Hidden.__qualified_model__
        elif definition_kind == "instance-kind":
            assert definition["properties"][0]["kind"] == ("Ref", {"id": Hidden.__qualified_model__})
        else:
            assert definition["properties"][0]["default"]["$type"] == Hidden.__qualified_model__

        snapshot = ber.server_extension_model_types(policy, document)
        if dependency_kind == "url":
            with pytest.raises(ResourceConflictError, match=f"{mode} resources"):
                ber.resolve_server_extensions(policy, snapshot)
        else:
            resolved = ber.resolve_server_extensions(policy, snapshot)
            assert Hidden in compiled
            assert any(asset.content == "compiled-hidden-definition-model" for asset in resolved.assets)
    finally:
        Model.clear_extensions()


@pytest.mark.parametrize("mode", ["inline", "offline"])
@pytest.mark.parametrize("value_shape", ["direct", "nested"])
@pytest.mark.parametrize("dependency_kind", ["implementation", "url"])
def test_server_resources_include_models_serialized_in_plain_any(
    mode: str, value_shape: str, dependency_kind: str, monkeypatch: pytest.MonkeyPatch,
) -> None:
    url = "https://example.test/plain-any.js"

    class Hidden(CustomJS):
        __implementation__ = JavaScript("export const value = 1") if dependency_kind == "implementation" else None
        __javascript__ = [url] if dependency_kind == "url" else []

    class Container(CustomJS):
        __implementation__ = JavaScript("export const container = 1")
        child = AnyProperty(default=None)

    hidden = Hidden(code="")
    value = hidden if value_shape == "direct" else {"nested": [hidden]}
    document = Document()
    document.add_root(Container(child=value, code=""))
    compiled: set[type[Any]] = set()

    def bundle_models(models: Any) -> str:
        compiled.update(models)
        return "compiled-plain-any-models"

    monkeypatch.setattr(ber, "bundle_models", bundle_models)
    policy = Resources(mode=mode)
    try:
        wire = document.to_json(deferred=False)
        child = wire["roots"][0]["child"]
        if value_shape == "nested":
            child = child["entries"][0][1][0]
        assert child["$type"] == Hidden.__qualified_model__
        assert hidden.id not in document.models

        snapshot = ber.server_extension_model_types(policy, document)
        if dependency_kind == "url":
            with pytest.raises(ResourceConflictError, match=f"{mode} resources"):
                ber.resolve_server_extensions(policy, snapshot)
        else:
            resolved = ber.resolve_server_extensions(policy, snapshot)
            assert Hidden in compiled
            assert any(asset.content == "compiled-plain-any-models" for asset in resolved.assets)
    finally:
        Model.clear_extensions()


def test_resolve_server_extensions_reports_custom_model_compilation_failure(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class CustomModel:
        __module__ = "custom.models"
        __view_module__ = "custom.models"
        __implementation__ = object()

    monkeypatch.setattr(ber, "bundle_extensions", lambda models, policy: [])

    def fail(models: Any) -> None:
        raise CompilationError("invalid implementation")

    monkeypatch.setattr(ber, "bundle_models", fail)

    with pytest.raises(ValueError, match="failed to compile custom models: invalid implementation"):
        ber.resolve_server_extensions(Resources(mode="inline"), (CustomModel,))


@pytest.mark.parametrize(("mode", "minified", "message"), [
    (None, "true", "requires Bokeh-Resource-Mode"),
    ("unknown", None, "unknown server extension resource mode"),
    ("cdn", "yes", "must be 'true' or 'false'"),
])
def test_server_extension_resources_rejects_unsupported_requests(
    mode: str | None, minified: str | None, message: str,
) -> None:
    with pytest.raises(ValueError, match=message):
        ber.server_extension_resources(
            Resources(mode="cdn"), mode=mode, minified=minified,
            root_url="https://host.test/app/",
        )


def test_requirements_for_all_models_cover_all_registered_extension_kinds(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    class ExternalModel:
        __module__ = "external.models"
        __view_module__ = "external.models"
        __javascript__ = ["https://example.test/external.js"]
        __css__ = ["https://example.test/external.css"]

    class PackagedModel:
        __module__ = "packaged.models"
        __view_module__ = "packaged.models"

    class CustomModel:
        __module__ = "custom.models"
        __view_module__ = "custom.models"
        __implementation__ = object()
        __javascript__ = ["https://example.test/custom-dependency.js"]

    registered = {"ExternalModel": ExternalModel, "PackagedModel": PackagedModel, "CustomModel": CustomModel}
    monkeypatch.setattr(ber, "HasProps", SimpleNamespace(model_class_reverse_map=registered))
    package = tmp_path / "packaged.js"
    package.write_text("globalThis.packaged = true")
    seen: set[type[Any]] = set()

    def bundle_extensions(model_types, policy):
        seen.update(model_types)
        return [SimpleNamespace(
            name="packaged", artifact_path=package,
            server_url="/static/extensions/packaged/packaged.js", cdn_url=None,
        )]

    monkeypatch.setattr(ber, "bundle_extensions", bundle_extensions)
    bundled: list[set[type[Any]]] = []

    def bundle_models(model_types):
        bundled.append(set(model_types))
        return "compiled-custom-models"

    monkeypatch.setattr(ber, "bundle_models", bundle_models)

    without_custom = ber.requirements_for_all_models(include_custom_models=False)
    assert "bokeh.custom-models" not in {extension.name for extension in without_custom.extensions}
    assert bundled == []

    requirements = ber.requirements_for_all_models()
    assets = {
        extension.name: extension.assets for extension in requirements.extensions
    }

    assert requirements.components == (
        "bokeh/core", "bokeh/widgets", "bokeh/tables", "bokeh/webgl", "bokeh/mathjax",
    )
    assert seen == set(registered.values())
    assert ResourceAssetRequirement("script", url="https://example.test/external.js") in assets["external"]
    assert ResourceAssetRequirement("style", url="https://example.test/external.css") in assets["external"]
    assert assets["package:packaged"] == (ResourceAssetRequirement("script", package="packaged"),)
    assert assets["bokeh.custom-models"] == (ResourceAssetRequirement("script", content="compiled-custom-models"),)
    assert bundled == [{CustomModel}]
    assert requirements.extensions[-1].name == "bokeh.custom-models"
    dependency_index = next(
        index for index, extension in enumerate(requirements.extensions)
        if ResourceAssetRequirement("script", url="https://example.test/custom-dependency.js") in extension.assets
    )
    assert dependency_index < len(requirements.extensions) - 1


def test_server_package_resolution_uses_the_registered_model_snapshot(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    class PackagedModel:
        __module__ = "packaged.models"
        __view_module__ = "packaged.models"

    class LateModel:
        __module__ = "late.models"
        __view_module__ = "late.models"

    registry = {"PackagedModel": PackagedModel}
    monkeypatch.setattr(ber, "HasProps", SimpleNamespace(model_class_reverse_map=registry))
    package = tmp_path / "packaged.js"
    package.write_text("globalThis.packaged = true")
    calls: list[set[type[Any]]] = []

    def bundle_extensions(model_types, policy):
        selected = set(model_types)
        calls.append(selected)
        registry.clear()
        registry["LateModel"] = LateModel
        if PackagedModel not in selected:
            return []
        return [SimpleNamespace(
            name="packaged", artifact_path=package,
            server_url="/static/extensions/packaged/packaged.js", cdn_url=None,
        )]

    monkeypatch.setattr(ber, "bundle_extensions", bundle_extensions)

    resolved = ber.resolve_server_extensions(
        Resources(mode="inline"), model_types=(PackagedModel,),
    )

    assert calls == [{PackagedModel}, {PackagedModel}]
    [content] = [asset.content for asset in resolved.assets if asset.content is not None]
    assert "globalThis.packaged = true" in content


@pytest.mark.parametrize("model", [
    Title(text="$$x$$"),
    Slider(title="$$x$$"),
    LinearAxis(axis_label="$$x$$"),
    LinearAxis(major_label_overrides={0: "$$x$$"}),
    Paragraph(text="$$x$$"),
    Div(text="$$x$$"),
    Markdown(text="$$x$$"),
    ColorBar(
        color_mapper=LinearColorMapper(palette="Viridis256", low=0, high=1),
        title="$$x$$",
    ),
    ColorBar(
        color_mapper=LinearColorMapper(palette="Viridis256", low=0, high=1),
        major_label_overrides={0: "$$x$$"},
    ),
    SizeBar(title="$$x$$"),
    SizeBar(major_label_overrides={0: "$$x$$"}),
])
def test_requirements_detect_mathjax(model: Any) -> None:
    assert "bokeh/mathjax" in ber.requirements_for_objs([model]).components


@pytest.mark.parametrize("model", [
    Paragraph(text="$$x$$", disable_math=True),
    Div(text="$$x$$", disable_math=True),
    Div(text="$$x$$", render_as_text=True),
    Markdown(text="$$x$$", disable_math=True),
    LinearAxis(major_label_overrides={"$$x$$": "plain text"}),
])
def test_requirements_skip_unrendered_mathjax(model: Any) -> None:
    assert "bokeh/mathjax" not in ber.requirements_for_objs([model]).components


def test_resource_collection_handles_shared_and_cyclic_roots() -> None:
    from bokeh.models import Row

    shared = Div(text="$$x$$")
    left = Row(children=[shared])
    right = Row(children=[shared])
    callback = CustomJS(args={"left": left, "right": right})
    left.js_on_change("visible", callback)
    document = Document()
    document.add_root(left)
    document.add_root(right)

    assert ber.all_objs([document, shared, callback]) == {left, right, shared, callback}
    assert "bokeh/mathjax" in ber.requirements_for_objs([document, shared, callback]).components
    shared.text = "plain text"
    assert "bokeh/mathjax" not in ber.requirements_for_objs([document, shared, callback]).components


@pytest.mark.parametrize(("target", "expected_components"), [
    (Div, ("bokeh/core", "bokeh/widgets")),
    (Slider, ("bokeh/core", "bokeh/widgets")),
    (DataTable, ("bokeh/core", "bokeh/widgets", "bokeh/tables")),
    (TableColumn, ("bokeh/core", "bokeh/tables")),
    (StringFormatter, ("bokeh/core", "bokeh/tables")),
    (StringEditor, ("bokeh/core", "bokeh/tables")),
    (Range1d, ("bokeh/core",)),
])
def test_standalone_requirements_include_datamodel_property_kinds(
    target: type[Any], expected_components: tuple[str, ...], monkeypatch: pytest.MonkeyPatch,
) -> None:
    from bokeh.core.has_props import _default_resolver
    from bokeh.core.properties import Nullable
    from bokeh.plotting import figure

    monkeypatch.setattr(_default_resolver, "_known_models", dict(_default_resolver._known_models))

    class Holder(DataModel):
        item = Nullable(Instance(target), default=None)

    plot = figure(user_data=Holder())
    plot.scatter([1, 2], [2, 3])
    doc = Document()
    doc.add_root(plot)

    assert ber.requirements_for_objs([plot]).components == expected_components
    assert ber.requirements_for_objs([doc]).components == expected_components
    assert embed(plot).requires.components == expected_components


def test_direct_model_requirements_include_definition_defaults_16128() -> None:
    from bokeh.core.has_props import Local

    class Holder(DataModel, Local):
        child = AnyProperty(default=lambda: Div(text="$$x$$"))

    model = Holder(child=None)
    assert ber.requirements_for_objs([model]).components == ("bokeh/core", "bokeh/widgets", "bokeh/mathjax")


def test_standalone_requirements_include_widgets_for_completions_providers() -> None:
    from bokeh.models import ColumnDataSource, DataSourceCompletions
    from bokeh.plotting import figure

    provider = DataSourceCompletions(source=ColumnDataSource(data=dict(city=["Paris"])), column="city")
    plot = figure()
    plot.scatter([1], [1])
    plot.js_on_event("tap", CustomJS(args=dict(provider=provider), code=""))
    assert embed(plot).requires.components == ("bokeh/core", "bokeh/widgets")


def test_standalone_requirements_include_datamodel_defaults_and_plain_any(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from bokeh.core.has_props import _default_resolver
    from bokeh.models import Plot
    from bokeh.plotting import figure

    monkeypatch.setattr(_default_resolver, "_known_models", dict(_default_resolver._known_models))

    class DefaultMathWidget(DataModel):
        div = Instance(Div, default=lambda: Div(text="$$x$$"))

    class DefaultWebGLPlot(DataModel):
        canvas = Instance(Plot, default=lambda: figure(output_backend="webgl"))

    plot = figure(user_data=DefaultMathWidget(user_data=DefaultWebGLPlot()))
    plot.scatter([1], [1])
    assert embed(plot).requires.components == (
        "bokeh/core", "bokeh/widgets", "bokeh/webgl", "bokeh/mathjax",
    )

    class PlainAnyHolder(CustomJS):
        __javascript__ = []
        child = AnyProperty(default=None)

    plain = PlainAnyHolder(child={"widget": [Slider(start=0, end=1, value=0, step=0.1)]}, code="")
    monkeypatch.setattr(_default_resolver, "_known_models", dict(_default_resolver._known_models))
    # Verify plain Any still pulls widgets when unrelated DataModels are absent.
    for cls in (DefaultMathWidget, DefaultWebGLPlot):
        _default_resolver._known_models.pop(cls.__qualified_model__, None)
    try:
        assert embed(plain).requires.components == ("bokeh/core", "bokeh/widgets")
    finally:
        Model.clear_extensions()


def test_standalone_requirements_include_extensions_in_datamodel_defs_and_plain_any(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from bokeh.core.has_props import _default_resolver
    from bokeh.core.properties import Nullable
    from bokeh.plotting import figure

    monkeypatch.setattr(_default_resolver, "_known_models", dict(_default_resolver._known_models))

    class Hidden(CustomJS):
        __implementation__ = JavaScript("export const value = 1")

    class Holder(DataModel):
        child = Nullable(Instance(Hidden), default=None)

    compiled: list[set[type[Any]]] = []

    def bundle_models(models: Any) -> str:
        compiled.append(set(models))
        return "compiled-hidden-standalone-model"

    monkeypatch.setattr(ber, "bundle_models", bundle_models)
    try:
        plot = figure(user_data=Holder())
        plot.scatter([1], [1])
        result = embed(plot)
        assert [ext.name for ext in result.requires.extensions] == ["bokeh.custom-models"]
        assert compiled == [{Hidden}]
        assert result.requires.extensions[0].assets[0].content == "compiled-hidden-standalone-model"
    finally:
        Model.clear_extensions()


@pytest.mark.parametrize("first_returns_widget", [True, False])
def test_standalone_embed_evaluates_datamodel_default_factories_once(
    first_returns_widget: bool, monkeypatch: pytest.MonkeyPatch,
) -> None:
    from bokeh.core.has_props import _default_resolver
    from bokeh.embed._util import embed_protocol
    from bokeh.plotting import figure

    monkeypatch.setattr(_default_resolver, "_known_models", dict(_default_resolver._known_models))
    calls = 0

    def next_default() -> Div | None:
        nonlocal calls
        calls += 1
        emit_widget = first_returns_widget if calls == 1 else not first_returns_widget
        return Div() if emit_widget else None

    class NonDeterministicHolder(DataModel):
        widget = AnyProperty(default=next_default)

    plot = figure(user_data=NonDeterministicHolder(widget=None))
    plot.scatter([1], [1])

    for embed_fn in (embed, embed_protocol):
        calls = 0
        result = embed_fn(plot)
        assert calls == 1
        definition = next(
            defn for defn in result.source["documents"][0]["defs"]
            if defn["name"] == NonDeterministicHolder.__qualified_model__
        )
        prop_default = definition["properties"][0]["default"]
        if first_returns_widget:
            assert prop_default["$type"] == "Div"
            assert result.requires.components == ("bokeh/core", "bokeh/widgets")
        else:
            assert prop_default is None
            assert result.requires.components == ("bokeh/core",)


def test_standalone_embed_avoids_second_discovery_walk(monkeypatch: pytest.MonkeyPatch) -> None:
    from bokeh.core.has_props import _default_resolver
    from bokeh.core.properties import Nullable
    from bokeh.plotting import figure

    monkeypatch.setattr(_default_resolver, "_known_models", dict(_default_resolver._known_models))

    class WidgetHolder(DataModel):
        div = Nullable(Instance(Div), default=None)

    def fail_second_walk(*_args: Any, **_kwargs: Any) -> Any:
        raise AssertionError("standalone embed should reuse models collected during document serialization")

    monkeypatch.setattr(Document, "_serialization_models", fail_second_walk)
    monkeypatch.setattr(ber, "all_objs", fail_second_walk)

    plot = figure(user_data=WidgetHolder())
    plot.scatter([1], [1])
    result = embed(plot)
    assert result.requires.components == ("bokeh/core", "bokeh/widgets")


def test_standalone_embed_skips_interactive_main_datamodel(monkeypatch: pytest.MonkeyPatch) -> None:
    from bokeh.core.has_props import _default_resolver
    from bokeh.embed._util import embed_protocol
    from bokeh.plotting import figure

    monkeypatch.setattr(_default_resolver, "_known_models", dict(_default_resolver._known_models))
    interactive_main = ModuleType("__main__")
    assert not hasattr(interactive_main, "__file__")
    monkeypatch.setitem(sys.modules, "__main__", interactive_main)

    class UnusedInteractiveModel(DataModel):
        __module__ = "__main__"

    plot = figure()
    plot.scatter([1], [1])

    for embed_fn in (embed, embed_protocol):
        result = embed_fn(plot)
        assert result.requires.components == ("bokeh/core",)
        assert result.requires.extensions == ()
