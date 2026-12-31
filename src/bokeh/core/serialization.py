#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Serialization and deserialization utilities. """

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

import base64
import datetime as dt
import gzip
import sys
from array import array as TypedArray
from collections import deque
from dataclasses import dataclass, field
from io import BytesIO
from math import isinf, isnan
from types import SimpleNamespace
from typing import (
    TYPE_CHECKING,
    Any,
    Callable,
    ClassVar,
    Iterable,
    Literal,
    NoReturn,
    NotRequired,
    Protocol,
    Sequence,
    TypedDict,
    cast,
)

import numpy as np

from ..settings import settings
from ..util.dataclasses import Unspecified, entries, is_dataclass
from ..util.dependencies import uses_pandas
from ..util.serialization import (
    array_encoding_disabled,
    convert_datetime_type,
    convert_timedelta_type,
    is_datetime_type,
    is_timedelta_type,
    make_id,
    reserve_id,
    transform_array,
    transform_series,
)
from .types import ID

if TYPE_CHECKING:
    import numpy.typing as npt

    from ..model import Model
    from .has_props import HasProps, ModelDef, OverrideDef, PropertyDef, Setter

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "Buffer",
    "DecompressionBudget",
    "DeserializationError",
    "DeserializationLimitError",
    "Deserializer",
    "Serializable",
    "SerializationError",
    "Serializer",
    "MAX_SAFE_INT",
    "collect_model_types",
    "collect_serialized_models",
)

MAX_SAFE_INT = 2**53 - 1
_SCALAR_TYPES = frozenset({type(None), bool, int, float, str, bytes, memoryview, TypedArray})

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

type AnyRep = Any

class Ref(TypedDict):
    id: ID

class RefRep(TypedDict):
    type: Literal["ref"]
    id: ID

class SymbolRep(TypedDict):
    type: Literal["symbol"]
    name: str

class NumberRep(TypedDict):
    type: Literal["number"]
    value: Literal["nan", "-inf", "+inf"] | float

class ArrayRep(TypedDict):
    type: Literal["array"]
    entries: NotRequired[list[AnyRep]]

type ArrayRepLike = ArrayRep | list[AnyRep]

class SetRep(TypedDict):
    type: Literal["set"]
    entries: NotRequired[list[AnyRep]]

class MapRep(TypedDict):
    type: Literal["map"]
    entries: NotRequired[list[tuple[AnyRep, AnyRep]]]

class BytesRep(TypedDict):
    type: Literal["bytes"]
    data: Buffer | Ref | str

class SliceRep(TypedDict):
    type: Literal["slice"]
    start: int | None
    stop: int | None
    step: int | None

class ObjectRep(dict[str, AnyRep]):
    pass

class ObjectRefRep(ObjectRep):
    pass

type ModelRef = dict[str, ID]

ModelRep = ObjectRep | ObjectRefRep

type ByteOrder = Literal["little", "big"]

type DataType = Literal["uint8", "int8", "uint16", "int16", "uint32", "int32", "float32", "float64"] # "uint64", "int64"
type NDDataType = Literal["bool"] | DataType | Literal["object"]

class TypedArrayRep(TypedDict):
    type: Literal["typed_array"]
    array: BytesRep
    order: ByteOrder
    dtype: DataType

class NDArrayRep(TypedDict):
    type: Literal["ndarray"]
    array: BytesRep | ArrayRepLike
    order: ByteOrder
    dtype: NDDataType
    shape: list[int]

@dataclass
class Buffer:
    id: ID
    data: bytes | memoryview

    @property
    def ref(self) -> Ref:
        return Ref(id=self.id)

    def to_bytes(self) -> bytes:
        return self.data.tobytes() if isinstance(self.data, memoryview) else self.data

    def to_compressed_bytes(self) -> bytes:
        level = settings.compression_level()
        # Omit creation time for reproducible output across runs and platforms.
        return gzip.compress(self.to_bytes(), mtime=0, compresslevel=level)

    def to_base64(self) -> str:
        return base64.b64encode(self.to_compressed_bytes()).decode("utf-8")

@dataclass
class Serialized[T]:
    content: T
    buffers: list[Buffer] = field(default_factory=list[Buffer])

type Encoder = Callable[[Any, "Serializer"], AnyRep]
type Decoder = Callable[[AnyRep, "Deserializer"], Any]

class SerializationError(ValueError):
    pass

class Serializable:
    """ A mixin for making a type serializable. """

    def to_serializable(self, serializer: Serializer) -> AnyRep:
        """ Converts this object to a serializable representation. """
        raise NotImplementedError()

def _models_with_ids(values: Iterable[Any]) -> set[Model]:
    '''Return reached models whose identity is required by sharing or cycles.

    The traversal follows model references through nested containers. It only
    classifies the supplied document graph. Callers cannot use the result to
    introduce an otherwise unreachable model into serialized output.
    '''
    from ..model.util import serialized_references, visit_immediate_value_references

    counts: dict[Model, int] = {}
    children: dict[Model, list[Model]] = {}

    def count(model: Model) -> None:
        counts[model] = counts.get(model, 0) + 1

    for value in values:
        visit_immediate_value_references(value, count)

    queue = deque(counts)
    seen: set[Model] = set()
    while queue:
        model = queue.popleft()
        if model in seen:
            continue

        seen.add(model)
        refs = [ref for _, _, group in serialized_references(model) for ref in group]
        children[model] = refs
        for ref in refs:
            counts[ref] = counts.get(ref, 0) + 1
            queue.append(ref)

    cyclic: set[Model] = set()
    stack: list[Model] = []
    visiting: set[Model] = set()
    visited: set[Model] = set()

    def visit(model: Model) -> None:
        if model in visiting:
            index = stack.index(model)
            cyclic.update(stack[index:])
            return
        if model in visited:
            return

        visiting.add(model)
        stack.append(model)
        for ref in children.get(model, []):
            visit(ref)
        stack.pop()
        visiting.remove(model)
        visited.add(model)

    for model in list(counts):
        visit(model)

    return {model for model, count in counts.items() if count > 1} | cyclic

ObjID = int

class Serializer:
    """ Convert built-in and custom types into serializable representations.
        Not all built-in types are supported (e.g., decimal.Decimal due to
        lacking support for fixed point arithmetic in JavaScript).
    """
    _encoders: ClassVar[dict[type[Any], Encoder]] = {}

    @classmethod
    def register(cls, type: type[Any], encoder: Encoder) -> None:
        assert type not in cls._encoders, f"'{type} is already registered"
        cls._encoders[type] = encoder

    _references: dict[ObjID, Ref | ModelRef]
    _models_with_ids: set[ObjID] | None
    _deferred: bool
    _check_circular: bool
    _circular: dict[ObjID, Any]
    _buffers: list[Buffer]
    _collect_model_types: bool
    _model_objects: dict[ObjID, HasProps] | None
    _model_types: dict[type[HasProps], None]

    def __init__(self, *, references: set[Model] = set(), deferred: bool = True, check_circular: bool = False,
            models_with_ids: set[Model] | None = None, compact: bool = False,
            collect_models: bool = False, collect_model_types: bool = False) -> None:
        ''' Configure serialization identity policy.

        ``models_with_ids=None`` retains IDs for every encountered model and is
        required for canonical documents and live protocol messages. A set
        enables graph-minimal static serialization: only encountered members
        retain IDs, and membership does not add an otherwise unreachable model
        to the serialized graph.

        ``collect_models`` records instances and their types. Use
        ``collect_model_types`` alone to avoid retaining instances.
        '''
        self._references = {id(obj): obj.ref for obj in references}
        self._models_with_ids = None if models_with_ids is None else {id(obj) for obj in models_with_ids}
        self._compact = compact
        self._deferred = deferred
        self._check_circular = check_circular
        self._circular = {}
        self._buffers = []
        self._collect_model_types = collect_model_types or collect_models
        self._model_objects = {} if collect_models else None
        self._model_types = {}

    @property
    def collected_model_objects(self) -> tuple[HasProps, ...]:
        return tuple(self._model_objects.values()) if self._model_objects is not None else ()

    @property
    def collected_model_types(self) -> tuple[type[HasProps], ...]:
        return tuple(self._model_types)

    def record_model(self, obj: HasProps) -> None:
        if self._model_objects is not None:
            self._model_objects[id(obj)] = obj
        if self._collect_model_types:
            self._model_types[type(obj)] = None

    def record_model_type(self, cls: type[HasProps]) -> None:
        if self._collect_model_types:
            self._model_types[cls] = None

    def _definition_encoder(self) -> Serializer:
        return Serializer(deferred=self._deferred, compact=self._compact,
            collect_models=self._model_objects is not None, collect_model_types=True,
            models_with_ids=set() if self._models_with_ids is not None else None)

    def _encode_defaults(self, defaults: list[PropertyDef | OverrideDef]) -> None:
        if self._models_with_ids is not None:
            # Treat the defaults as roots of one graph, local to this definition.
            roots = [item["default"] for item in defaults]
            self._models_with_ids.update(id(model) for model in _models_with_ids([roots]))
        for item in defaults:
            item["default"] = self.encode(item["default"])

    def _encode_data_models(self) -> list[ModelDef]:
        from .has_props import _data_models_in_dependency_order, is_DataModel

        definitions: dict[type[HasProps], ModelDef] = {}
        known: dict[type[HasProps], Ref] = {}

        def visit(types: Iterable[type[HasProps]]) -> None:
            models = (cls for cls in types if cls not in known and is_DataModel(cls))
            for cls in _data_models_in_dependency_order(models):
                if cls in known:
                    continue
                # Definitions decode separately from the document. A patch can
                # also skip a known definition, so only share class references.
                encoder = self._definition_encoder()
                for base, ref in known.items():
                    encoder.add_ref(base, ref)
                definition = encoder.encode(cls)
                known[cls] = Ref(id=ID(cls.__qualified_model__))
                self._buffers.extend(encoder.buffers)
                if self._model_objects is not None:
                    assert encoder._model_objects is not None
                    self._model_objects.update(encoder._model_objects)
                self._model_types.update(encoder._model_types)
                # Defaults, including factories, can introduce additional models.
                visit(encoder.collected_model_types)
                definitions[cls] = definition

        visit(self.collected_model_types)
        # Prefer defaults first, but a default can itself reach a subclass.
        # BokehJS must register bases before it can create their subclasses.
        return [definitions[cls] for cls in _data_models_in_dependency_order(definitions)]

    def has_ref(self, obj: Any) -> bool:
        return id(obj) in self._references

    def add_ref(self, obj: Any, ref: Ref | ModelRef) -> None:
        assert id(obj) not in self._references
        self._references[id(obj)] = ref

    def get_ref(self, obj: Any) -> Ref | ModelRef | None:
        return self._references.get(id(obj))

    def use_model_id(self, obj: Model) -> bool:
        ''' Report whether a model should retain its identifier.

        Args:
            obj: The model being serialized.

        Returns:
            Whether the serialized representation should include the model ID.
        '''
        return self._models_with_ids is None or id(obj) in self._models_with_ids

    @property
    def compact(self) -> bool:
        return self._compact

    def model_ref(self, ref: Ref) -> Ref | ModelRef:
        return {"$ref": ref["id"]}

    @property
    def buffers(self) -> list[Buffer]:
        return list(self._buffers)

    def serialize(self, obj: Any) -> Serialized[Any]:
        return Serialized(self.encode(obj), self.buffers)

    def encode(self, obj: Any) -> AnyRep:
        ref = self.get_ref(obj)
        if ref is not None:
            return ref

        if not self._check_circular:
            return self._encode(obj)

        ident = id(obj)
        if ident in self._circular:
            self.error("circular reference")

        self._circular[ident] = obj
        try:
            return self._encode(obj)
        finally:
            self._circular.pop(ident, None)

    def encode_struct(self, **fields: Any) -> dict[str, AnyRep]:
        return {key: self.encode(val) for key, val in fields.items() if val is not Unspecified}

    def _encode(self, obj: Any) -> AnyRep:
        if isinstance(obj, Serializable):
            return obj.to_serializable(self)
        elif (encoder := self._encoders.get(type(obj))) is not None:
            return encoder(obj, self)
        elif isinstance(obj, type) and (encoder := self._encoders.get(type)) is not None:
            return encoder(obj, self)
        elif obj is None:
            return None
        elif isinstance(obj, bool):
            return self._encode_bool(obj)
        elif isinstance(obj, str):
            return self._encode_str(obj)
        elif isinstance(obj, int):
            return self._encode_int(obj)
        elif isinstance(obj, float):
            return self._encode_float(obj)
        elif isinstance(obj, tuple):
            return self._encode_tuple(obj)
        elif isinstance(obj, list):
            return self._encode_list(obj)
        elif isinstance(obj, set):
            return self._encode_set(obj)
        elif isinstance(obj, dict):
            return self._encode_dict(obj)
        elif isinstance(obj, SimpleNamespace):
            return self._encode_struct(obj)
        elif isinstance(obj, bytes):
            return self._encode_bytes(obj)
        elif isinstance(obj, slice):
            return self._encode_slice(obj)
        elif isinstance(obj, TypedArray):
            return self._encode_typed_array(obj)
        elif isinstance(obj, np.ndarray):
            if obj.shape != ():
                return self._encode_ndarray(obj)
            else:
                return self.encode(obj.item())
        elif is_dataclass(obj):
            return self._encode_dataclass(obj)
        else:
            return self._encode_other(obj)

    def _encode_bool(self, obj: bool) -> AnyRep:
        return obj

    def _encode_str(self, obj: str) -> AnyRep:
        return obj

    def _encode_int(self, obj: int) -> AnyRep:
        if -MAX_SAFE_INT <= obj <= MAX_SAFE_INT:
            return obj
        else:
            from ..util.warnings import warn

            warn("out of range integer may result in loss of precision")
            return self._encode_float(float(obj))

    def _encode_float(self, obj: float) -> NumberRep | float:
        if isnan(obj):
            return NumberRep(type="number", value="nan")
        elif isinf(obj):
            return NumberRep(type="number", value="-inf" if obj < 0 else "+inf")
        else:
            return obj

    def _encode_tuple(self, obj: tuple[Any, ...]) -> ArrayRepLike:
        return self._encode_list(list(obj))

    def _encode_list(self, obj: list[Any]) -> ArrayRepLike:
        return [self.encode(item) for item in obj]

    def _encode_set(self, obj: set[Any]) -> SetRep:
        if len(obj) == 0:
            return SetRep(type="set")
        else:
            entries = sorted(obj) if all(isinstance(entry, str) for entry in obj) else obj
            return SetRep(
                type="set",
                entries=[self.encode(entry) for entry in entries],
            )

    def _encode_dict(self, obj: dict[Any, Any]) -> MapRep:
        if len(obj) == 0:
            result = MapRep(type="map")
        else:
            result = MapRep(
                type="map",
                entries=[(self.encode(key), self.encode(val)) for key, val in obj.items()],
            )

        return result

    def _encode_struct(self, obj: SimpleNamespace) -> MapRep:
        return self._encode_dict(obj.__dict__)

    def _encode_dataclass(self, obj: Any) -> ObjectRep:
        cls = type(obj)

        module = cls.__module__
        name = cls.__qualname__.replace("<locals>.", "")

        return ObjectRep({"$type": f"{module}.{name}", **{key: self.encode(val) for key, val in entries(obj)}})

    def _encode_bytes(self, obj: bytes | memoryview) -> BytesRep:
        buffer = Buffer(make_id(), obj)

        data: Buffer | str
        if self._deferred:
            self._buffers.append(buffer)
            data = buffer
        else:
            data = buffer.to_base64()

        return BytesRep(type="bytes", data=data)

    def _encode_slice(self, obj: slice) -> SliceRep:
        return SliceRep(
            type="slice",
            start=self.encode(obj.start),
            stop=self.encode(obj.stop),
            step=self.encode(obj.step),
        )

    def _encode_typed_array(self, obj: TypedArray[Any]) -> TypedArrayRep:
        array = self._encode_bytes(memoryview(obj))

        typecode = obj.typecode
        itemsize = obj.itemsize

        def dtype() -> DataType:
            match typecode:
                case "f":
                    return "float32"
                case "d":
                    return "float64"
                case "B" | "H" | "I" | "L" | "Q":
                    match obj.itemsize:
                        case 1: return "uint8"
                        case 2: return "uint16"
                        case 4: return "uint32"
                        # TODO: support 64-bit integer typed arrays when the wire dtype supports them.
                        #case 8: return "uint64"
                case "b" | "h" | "i" | "l" | "q":
                    match obj.itemsize:
                        case 1: return "int8"
                        case 2: return "int16"
                        case 4: return "int32"
                        # TODO: support 64-bit integer typed arrays when the wire dtype supports them.
                        #case 8: return "int64"
            self.error(f"can't serialize array with items of type '{typecode}@{itemsize}'")

        return TypedArrayRep(
            type="typed_array",
            array=array,
            order=sys.byteorder,
            dtype=dtype(),
        )

    def _encode_ndarray(self, obj: npt.NDArray[Any]) -> NDArrayRep:
        if isinstance(obj, np.ma.MaskedArray) and obj.dtype.kind == "U":
            array = obj.data
            mask = np.ma.getmaskarray(obj).ravel()
        else:
            array = transform_array(obj)
            mask = None

        data: ArrayRepLike | BytesRep
        dtype: NDDataType
        object_strings = array.dtype.kind == "O" and str not in self._encoders and all(type(value) is str for value in array.flat)
        if array.dtype.kind == "U" or object_strings:
            values = array.ravel().tolist()
            if mask is not None:
                values = [None if masked else value for value, masked in zip(values, mask)]
            data = values
            dtype = "object"
        elif array_encoding_disabled(array):
            data = self._encode_list(array.ravel().tolist())
            dtype = "object"
        else:
            data = self._encode_bytes(array.data)
            dtype = cast(NDDataType, array.dtype.name)

        return NDArrayRep(
            type="ndarray",
            array=data,
            shape=list(array.shape),
            dtype=dtype,
            order=sys.byteorder,
        )

    def _encode_other(self, obj: Any) -> AnyRep:
        # date/time values that get serialized as milliseconds
        if is_datetime_type(obj):
            return self.encode(convert_datetime_type(obj))

        if is_timedelta_type(obj):
            return self.encode(convert_timedelta_type(obj))

        if isinstance(obj, dt.date):
            return self.encode(obj.isoformat())

        # NumPy scalars
        if np.issubdtype(type(obj), np.floating):
            return self._encode_float(float(obj))
        if np.issubdtype(type(obj), np.integer):
            return self._encode_int(int(obj))
        if np.issubdtype(type(obj), np.bool_):
            return self._encode_bool(bool(obj))

        # avoid importing pandas here unless it is actually in use
        if uses_pandas(obj):
            import pandas as pd
            if isinstance(obj, (pd.Series, pd.Index, pd.api.extensions.ExtensionArray)):
                return self._encode_ndarray(transform_series(obj))
            elif obj is pd.NA:
                return None

        # handle array libraries that support conversion to a numpy array (e.g. polars, PyTorch)
        if hasattr(obj, "__array__") and isinstance(arr := obj.__array__(), np.ndarray):
            return self._encode_ndarray(arr)

        self.error(f"can't serialize {type(obj)}")

    def error(self, message: str) -> NoReturn:
        raise SerializationError(message)


class _ModelTypeCollector(Serializer):
    def __init__(self, *, allow_unset: bool = False) -> None:
        super().__init__(collect_models=True)
        self.allow_unset = allow_unset
        self._objects: dict[int, Any] = {}
        self._scalar_types = _SCALAR_TYPES.difference(self._encoders)

    def encode(self, obj: Any) -> AnyRep:
        from .has_props import HasProps

        if type(obj) in self._scalar_types:
            return None
        if isinstance(obj, HasProps):
            if id(obj) in self._objects or self.get_ref(obj) is not None:
                return None
            self.record_model(obj)
            self._objects[id(obj)] = obj
            if self.allow_unset:
                self._visit_has_props(obj)
                return None
        elif isinstance(obj, type) and issubclass(obj, HasProps):
            self.record_model_type(obj)
        elif isinstance(obj, (list, tuple, dict, set, np.ndarray)):
            if id(obj) in self._objects:
                return None
            # Retain containers to prevent identity reuse by default factories.
            self._objects[id(obj)] = obj
        return super().encode(obj)

    def _definition_encoder(self) -> _ModelTypeCollector:
        return _ModelTypeCollector(allow_unset=self.allow_unset)

    def _visit_has_props(self, obj: HasProps) -> None:
        from ..model import Model
        from .property.singletons import Undefined

        if isinstance(obj, Model):
            self.add_ref(obj, self.model_ref(obj.ref))
        values = obj.query_properties_with_values(
            lambda prop: prop.serialized,
            include_defaults=settings.serialize_include_defaults(),
            include_undefined=True,
        )
        for value in values.values():
            if value is not Undefined:
                self.encode(value)

    def _visit_values(self, values: Iterable[Any]) -> None:
        for value in values:
            if type(value) not in self._scalar_types:
                self.encode(value)

    def _encode_list(self, obj: list[Any]) -> ArrayRepLike:
        self._visit_values(obj)
        return []

    def _encode_tuple(self, obj: tuple[Any, ...]) -> ArrayRepLike:
        self._visit_values(obj)
        return []

    def _encode_dict(self, obj: dict[Any, Any]) -> MapRep:
        self._visit_values(obj.keys())
        self._visit_values(obj.values())
        return MapRep(type="map")

    def _encode_set(self, obj: set[Any]) -> SetRep:
        self._visit_values(obj)
        return SetRep(type="set")

    def _encode_ndarray(self, obj: npt.NDArray[Any]) -> NDArrayRep:
        if obj.dtype.hasobject:
            self._visit_values(value.item() if isinstance(value, np.void) else value for value in obj.flat)
        return NDArrayRep(type="ndarray", array=[], shape=[], dtype="object", order=sys.byteorder)


def _collect_serialization_refs(*values: Any) -> _ModelTypeCollector:
    collector = _ModelTypeCollector()
    for value in values:
        collector.encode(value)
    return collector


def collect_model_types(*values: Any) -> tuple[type[HasProps], ...]:
    '''Inspect serialized model classes without constructing a payload.

    Models and class definitions use their normal encoders. Scalar values,
    numeric buffers, and container output are discarded instead of building a
    second serialized payload. Arbitrary Python containers still require a
    traversal because any element can contain a model.
    '''
    return _collect_serialization_refs(*values).collected_model_types


def collect_serialized_models(*values: Any) -> tuple[tuple[HasProps, ...], tuple[type[HasProps], ...]]:
    '''Inspect serialized model instances and classes without constructing a payload.'''
    from .has_props import HasProps

    collector = _ModelTypeCollector(allow_unset=True)
    for value in values:
        if isinstance(value, type) and issubclass(value, HasProps):
            # Defer explicit classes too, so factories run only once.
            collector.record_model_type(value)
        else:
            collector.encode(value)
    collector._encode_data_models()
    return collector.collected_model_objects, collector.collected_model_types


class DeserializationError(ValueError):
    pass

class DeserializationLimitError(DeserializationError):
    """ The total decompressed inline bytes exceed the configured limit. """

class DecompressionBudget(Protocol):
    """ Account for compressed input and bound expanded inline bytes. """

    def charge_input(self, size: int) -> None: ...

    def read(self, stream: gzip.GzipFile, size: int) -> bytes: ...

class UnknownReferenceError(DeserializationError):

    def __init__(self, id: ID) -> None:
        super().__init__(f"can't resolve reference '{id}'")
        self.id = id

class Deserializer:
    """ Convert from serializable representations to built-in and custom types.

    ``decompression_budget`` limits inline gzip data from incoming server
    messages. The caller owns its lifetime. Local decoding remains unrestricted.
    """

    _decoders: ClassVar[dict[str, Decoder]] = {}

    @classmethod
    def register(cls, type: str, decoder: Decoder) -> None:
        assert type not in cls._decoders, f"'{type} is already registered"
        cls._decoders[type] = decoder

    _references: dict[ID, Model]
    _setter: Setter | None

    _decoding: bool
    _buffers: dict[ID, Buffer]
    _defined_model_ids: set[ID]
    _decompression_budget: DecompressionBudget | None

    def __init__(self, references: Sequence[Model] | None = None, *, setter: Setter | None = None,
            decompression_budget: DecompressionBudget | None = None):
        self._references = {obj.id: obj for obj in references or []}
        self._setter = setter
        self._decoding = False
        self._buffers = {}
        self._defined_model_ids = set()
        self._decompression_budget = decompression_budget

    def has_ref(self, obj: Model) -> bool:
        return obj.id in self._references

    def deserialize(self, obj: Any | Serialized[Any]) -> Any:
        if isinstance(obj, Serialized):
            return self.decode(obj.content, obj.buffers)
        else:
            return self.decode(obj)

    def decode(self, obj: AnyRep, buffers: list[Buffer] | None = None) -> Any:
        ''' Decode a serialized representation.

        Args:
            obj: The representation to decode.
            buffers: Optional binary buffers referenced by the representation.

        Returns:
            The decoded Python value.
        '''
        if buffers is not None:
            for buffer in buffers:
                self._buffers[buffer.id] = buffer

        if self._decoding:
            return self._decode(obj)

        self._reserve_model_ids(obj)
        self._decoding = True

        try:
            return self._decode(obj)
        finally:
            self._buffers.clear()
            self._defined_model_ids.clear()
            self._decoding = False

    def _reserve_model_ids(self, obj: AnyRep) -> None:
        if isinstance(obj, dict):
            if isinstance(obj.get("$type"), str) and isinstance(id := obj.get("$id"), str):
                reserve_id(cast(ID, id))
            for value in obj.values():
                self._reserve_model_ids(value)
        elif isinstance(obj, (list, tuple)):
            for value in obj:
                self._reserve_model_ids(value)

    def _decode(self, obj: AnyRep) -> Any:
        if isinstance(obj, dict):
            if isinstance(id := obj.get("$ref"), str):
                return self._decode_ref({"id": cast(ID, id)})
            elif "$value" in obj:
                from .property.vectorization import Value
                value = self._decode(obj["$value"])
                transform = self._decode(obj["transform"]) if "transform" in obj else Unspecified
                units = self._decode(obj["units"]) if "units" in obj else Unspecified
                return Value(value, transform, units)
            elif isinstance(field := obj.get("$field"), str):
                from .property.vectorization import Field
                transform = self._decode(obj["transform"]) if "transform" in obj else Unspecified
                units = self._decode(obj["units"]) if "units" in obj else Unspecified
                return Field(field, transform, units)
            elif "$expr" in obj:
                from .property.vectorization import Expr
                expr = self._decode(obj["$expr"])
                transform = self._decode(obj["transform"]) if "transform" in obj else Unspecified
                units = self._decode(obj["units"]) if "units" in obj else Unspecified
                return Expr(expr, transform, units)
            elif isinstance(obj.get("$type"), str):
                if isinstance(obj.get("$id"), str):
                    return self._decode_object_ref(cast(ObjectRefRep, obj))
                else:
                    return self._decode_object(cast(ObjectRep, obj))
            elif "type" in obj:
                match obj["type"]:
                    case type if type in self._decoders:
                        return self._decoders[type](obj, self)
                    case "ref":
                        return self._decode_ref(cast(Ref, obj))
                    case "symbol":
                        return self._decode_symbol(cast(SymbolRep, obj))
                    case "number":
                        return self._decode_number(cast(NumberRep, obj))
                    case "array":
                        return self._decode_array(cast(ArrayRep, obj))
                    case "set":
                        return self._decode_set(cast(SetRep, obj))
                    case "map":
                        return self._decode_map(cast(MapRep, obj))
                    case "bytes":
                        return self._decode_bytes(cast(BytesRep, obj))
                    case "slice":
                        return self._decode_slice(cast(SliceRep, obj))
                    case "typed_array":
                        return self._decode_typed_array(cast(TypedArrayRep, obj))
                    case "ndarray":
                        return self._decode_ndarray(cast(NDArrayRep, obj))
                    case type:
                        self.error(f"unable to decode an object of type '{type}'")
            elif "id" in obj:
                return self._decode_ref(cast(Ref, obj))
            else:
                return {key: self._decode(val) for key, val in obj.items()}
        elif isinstance(obj, list):
            return [self._decode(entry) for entry in obj]
        else:
            return obj

    def _decode_ref(self, obj: Ref) -> Model:
        id = obj["id"]
        instance = self._references.get(id)
        if instance is not None:
            return instance
        else:
            self.error(UnknownReferenceError(id))

    def _decode_symbol(self, obj: SymbolRep) -> float:
        name = obj["name"]
        self.error(f"can't resolve named symbol '{name}'") # TODO: implement symbol resolution

    def _decode_number(self, obj: NumberRep) -> float:
        value = obj["value"]
        return float(value) if isinstance(value, str) else value

    def _decode_array(self, obj: ArrayRep) -> list[Any]:
        entries = obj.get("entries", [])
        return [ self._decode(entry) for entry in entries ]

    def _decode_set(self, obj: SetRep) -> set[Any]:
        entries = obj.get("entries", [])
        return { self._decode(entry) for entry in entries }

    def _decode_map(self, obj: MapRep) -> dict[Any, Any]:
        entries = obj.get("entries", [])
        return { self._decode(key): self._decode(val) for key, val in entries }

    def _decode_bytes(self, obj: BytesRep) -> bytes | memoryview[int]:
        data = obj["data"]

        if isinstance(data, str):
            if (budget := self._decompression_budget) is not None:
                # Charge before Base64 decoding, which can allocate for malformed input.
                budget.charge_input(3*len(data)//4)
            compressed = base64.b64decode(data)
            if budget is None:
                return gzip.decompress(compressed)
            with gzip.GzipFile(fileobj=BytesIO(compressed), mode="rb") as stream, BytesIO() as output:
                while chunk := budget.read(stream, 64*1024):
                    output.write(chunk)
                return output.getvalue()
        elif isinstance(data, Buffer):
            buffer = data # in case of decode(encode(obj))
        else:
            id = data["id"]

            if id in self._buffers:
                buffer = self._buffers[id]
            else:
                self.error(f"can't resolve buffer '{id}'")

        return buffer.data

    def _decode_slice(self, obj: SliceRep) -> slice:
        start = self._decode(obj["start"])
        stop = self._decode(obj["stop"])
        step = self._decode(obj["step"])
        return slice(start, stop, step)

    def _decode_typed_array(self, obj: TypedArrayRep) -> TypedArray[Any]:
        array = obj["array"]
        order = obj["order"]
        dtype = obj["dtype"]

        data = self._decode(array)

        dtype_to_typecode = dict(
            uint8="B",
            int8="b",
            uint16="H",
            int16="h",
            uint32="I",
            int32="i",
            #uint64="Q",
            #int64="q",
            float32="f",
            float64="d",
        )

        typecode = dtype_to_typecode.get(dtype)
        if typecode is None:
            self.error(f"unsupported dtype '{dtype}'")

        typed_array: TypedArray[Any] = TypedArray(typecode, data)
        if order != sys.byteorder:
            typed_array.byteswap()

        return typed_array

    def _decode_ndarray(self, obj: NDArrayRep) -> npt.NDArray[Any]:
        array = obj["array"]
        order = obj["order"]
        dtype = obj["dtype"]
        shape = obj["shape"]

        decoded = self._decode(array)

        ndarray: npt.NDArray[Any]
        if isinstance(decoded, bytes):
            ndarray = np.copy(np.frombuffer(decoded, dtype=dtype))

            if order != sys.byteorder:
                ndarray.byteswap(inplace=True)
        else:
            ndarray = np.array(decoded, dtype=dtype)

        if len(shape) > 1:
            ndarray = ndarray.reshape(shape)

        return ndarray

    def _decode_object(self, obj: ObjectRep) -> Model:
        name = cast(str, obj["$type"])
        attributes = {key: value for key, value in obj.items() if key not in {"$type", "$id"}}

        cls = self._resolve_type(name)
        instance = cls._new(make_id())

        if instance is None:
            self.error(f"can't instantiate {name}")

        self._initialize_object(instance, attributes)

        return instance

    def _decode_object_ref(self, obj: ObjectRefRep) -> Model:
        id = cast(ID, obj["$id"])
        if id in self._defined_model_ids:
            self.error(f"duplicate model ID '{id}'")
        self._defined_model_ids.add(id)

        instance = self._references.get(id)
        if instance is not None:
            from ..util.warnings import BokehUserWarning, warn

            warn(f"reference already known '{id}'", BokehUserWarning)
            return instance

        name = cast(str, obj["$type"])
        attributes = {key: value for key, value in obj.items() if key not in {"$type", "$id"}}

        cls = self._resolve_type(name)
        instance = cls._new(id)

        if instance is None:
            self.error(f"can't instantiate {name}(id={id})")

        self._references[instance.id] = instance
        self._initialize_object(instance, attributes)

        return instance

    def _initialize_object(self, instance: Model, attributes: dict[str, AnyRep] | None) -> None:
        # We want to avoid any Model specific initialization that happens with
        # Slider(...) when reconstituting from JSON, but we do need to perform
        # general HasProps machinery that sets properties, so call it explicitly
        if not instance._initialized:
            from .has_props import HasProps
            HasProps.__init__(instance)

        if attributes is not None:
            decoded_attributes = {key: self._decode(val) for key, val in attributes.items()}
            for key, val in decoded_attributes.items():
                instance._set_from_json(key, val, setter=self._setter)

    def _resolve_type(self, type: str) -> type[Model]:
        from ..model import Model
        cls = Model.model_class_reverse_map.get(type)
        if cls is not None:
            if issubclass(cls, Model):
                return cls
            else:
                self.error(f"object of type '{type}' is not a subclass of 'Model'")
        else:
            if type == "Figure":
                from ..plotting import figure
                return figure # XXX: helps with push_session(). This needs a better resolution scheme
            else:
                self.error(f"can't resolve type '{type}'")

    def error(self, error: str | DeserializationError) -> NoReturn:
        if isinstance(error, str):
            raise DeserializationError(error)
        else:
            raise error

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
