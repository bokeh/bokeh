#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from abc import abstractmethod
from typing import (
    TYPE_CHECKING,
    Any,
    Callable,
    Literal,
    Mapping,
    Self,
    Sequence,
    Unpack,
    overload,
)

import numpy as np
import numpy.typing as npt

if TYPE_CHECKING:
    import pandas as pd
    from narwhals.stable.v1.typing import IntoDataFrame
    from pandas.core.groupby import GroupBy

from .._types import JSON
from ..core.property.container import Seq
from ..core.types import PathLike
from ..geometry import SupportsGeoInterface
from ..model.model import Model, _ModelInit
from .callbacks import CustomJS
from .filters import Filter
from .selections import Selection, SelectionPolicy

__all__ = (
    "AjaxDataSource",
    "ColumnarDataSource",
    "ColumnDataSource",
    "DataSource",
    "GeoJSONDataSource",
    "GeometryDataSource",

    "GraphDataSource",
    "IndexedDataSource",
    "IndexedSubset",
    "MeshDataSource",
    "RecordDataSource",
    "ServerSentDataSource",
    "WebDataSource",
)

type DataDict = dict[str, Sequence[Any] | npt.NDArray[Any] | pd.Series[Any] | pd.Index[Any]]  # pyright: ignore[reportInvalidTypeArguments]

# Mappings are covariant in values, unlike dicts, e.g. dict[str, list[int]] is a DataDictArg.
type DataDictArg = Mapping[str, Sequence[Any] | npt.NDArray[Any] | pd.Series[Any] | pd.Index[Any]]  # pyright: ignore[reportInvalidTypeArguments]

type DataDictLike = DataDict | pd.DataFrame | GroupBy[Any]

type Index = int | slice | tuple[int | slice, ...]

type Patches = Mapping[str, Sequence[tuple[Index, Any]]]

class _DataSourceInit(_ModelInit, total=False):
    pass

class DataSource(Model):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_DataSourceInit]) -> None: ...

class _IndexedDataSourceInit(_DataSourceInit, total=False):
    selected: Selection
    selection_policy: SelectionPolicy

class IndexedDataSource(DataSource):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_IndexedDataSourceInit]) -> None: ...

    selected: Selection = ...
    selection_policy: SelectionPolicy = ...

class _RecordDataSourceInit(_IndexedDataSourceInit, total=False):
    records: Sequence[dict[str, Any]]

class RecordDataSource(IndexedDataSource):
    def __init__(self, **kwargs: Unpack[_RecordDataSourceInit]) -> None: ...

    @property
    def records(self) -> list[dict[str, Any]]: ...
    @records.setter
    def records(self, records: Sequence[dict[str, Any]]) -> None: ...

    @classmethod
    def from_jsonl(cls, path: PathLike) -> Self: ...
    @classmethod
    def from_csv(cls, path: PathLike, *, converters: Mapping[str, Callable[[str], Any]] | None = ...,
                 delimiter: str = ...) -> Self: ...

class _ColumnarDataSourceInit(_IndexedDataSourceInit, total=False):
    default_values: dict[str, Any]

class ColumnarDataSource(IndexedDataSource):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_ColumnarDataSourceInit]) -> None: ...

    default_values: dict[str, Any] = ...

class _ColumnDataSourceInit(_ColumnarDataSourceInit, total=False):
    data: DataDictLike

class ColumnDataSource(ColumnarDataSource):
    @overload
    def __init__(self, **kwargs: Unpack[_ColumnDataSourceInit]) -> None: ...
    @overload
    def __init__(self, data: DataDictLike, /, **kwargs: Unpack[_ColumnDataSourceInit]) -> None: ...

    @property
    def data(self) -> DataDict: ...
    @data.setter
    def data(self, data: DataDictLike) -> None: ...

    @property
    def column_names(self) -> list[str]: ...

    @property
    def length(self) -> int: ...

    @classmethod
    def from_df(cls, data: pd.DataFrame) -> DataDict: ...

    @classmethod
    def from_groupby(cls, data: GroupBy[Any]) -> DataDict: ...

    def to_df(self) -> pd.DataFrame: ...

    def add(self, data: Sequence[Any], name: str | None = ...) -> str: ...

    def remove(self, name: str) -> None: ...

    def stream(self, new_data: DataDictArg, rollover: int | None = ...) -> None: ...

    def patch(self, patches: Patches) -> None: ...

Geometry = dict[str, Any]
type _GeometryInput = Mapping[str, Any] | SupportsGeoInterface
GeometryData = DataDict

class _GeometryDataSourceInit(_IndexedDataSourceInit, total=False):
    geometries: Sequence[_GeometryInput | None]
    data: GeometryData
    crs: str | None

class GeometryDataSource(IndexedDataSource):
    @overload
    def __init__(self, **kwargs: Unpack[_GeometryDataSourceInit]) -> None: ...
    @overload
    def __init__(self, data: Any, /, **kwargs: Unpack[_GeometryDataSourceInit]) -> None: ...

    # Ingestion normalizes interface objects to mappings before they are read.
    geometries: Seq[Geometry | None, _GeometryInput | None] = ...
    data: GeometryData = ...
    crs: str | None = ...

    @classmethod
    def from_xy(cls, x: Sequence[Any] | npt.NDArray[Any], y: Sequence[Any] | npt.NDArray[Any], *, data: Mapping[str, Any] | None = ...) -> GeometryDataSource: ...

    @property
    def column_names(self) -> list[str]: ...

    @property
    def length(self) -> int: ...

    def add(self, data: Sequence[Any] | npt.NDArray[Any], name: str) -> str: ...
    def replace(self, data: Any) -> None: ...
    def stream(self, new_data: Any, rollover: int | None = None) -> None: ...
    def patch(self, patches: Patches) -> None: ...


type GraphNodes = IndexedDataSource | DataDictLike | Mapping[Any, Any] | Sequence[Any]
type GraphEdges = IndexedDataSource | DataDictLike | Mapping[str, Sequence[Any]] | Sequence[Any]

class _GraphDataSourceInit(_DataSourceInit, total=False):
    graph: Any
    nodes: GraphNodes | None
    edges: GraphEdges | None

class GraphDataSource(DataSource):
    @overload
    def __init__(self, **kwargs: Unpack[_GraphDataSourceInit]) -> None: ...
    @overload
    def __init__(self, graph: Any, /, **kwargs: Unpack[_GraphDataSourceInit]) -> None: ...

    nodes: IndexedDataSource = ...
    edges: IndexedDataSource = ...

type MeshVertices = IndexedDataSource | DataDictArg | Sequence[Sequence[float]] | npt.NDArray[Any] | IntoDataFrame
type MeshVertexID = int | np.integer[Any] | str
type MeshConnectivity = Sequence[MeshVertexID] | npt.NDArray[Any]
type MeshCellRecord = Mapping[str, Any] | tuple[MeshConnectivity, Mapping[str, Any]]
type MeshCells = (
    IndexedDataSource | DataDictArg | Sequence[MeshVertexID] |
    Sequence[MeshConnectivity | MeshCellRecord] | npt.NDArray[Any] | IntoDataFrame
)

MESH_VIRTUAL_FIELDS: tuple[str, ...]

class _MeshDataSourceInit(_IndexedDataSourceInit, total=False):
    vertices: MeshVertices
    cells: MeshCells
    connectivity_field: str
    vertex_id_field: str | None
    invalid_references: Literal["error", "omit"]
    x_field: str
    y_field: str
    z_field: str

class MeshDataSource(IndexedDataSource):
    def __init__(self, **kwargs: Unpack[_MeshDataSourceInit]) -> None: ...

    vertices: IndexedDataSource = ...
    cells: IndexedDataSource = ...
    connectivity_field: str = ...
    vertex_id_field: str | None = ...
    invalid_references: Literal["error", "omit"] = ...
    x_field: str = ...
    y_field: str = ...
    z_field: str = ...

    @property
    def length(self) -> int: ...

class _IndexedSubsetInit(_ModelInit, total=False):
    filter: Filter

class IndexedSubset(Model):
    def __init__(self, **kwargs: Unpack[_IndexedSubsetInit]) -> None: ...

    filter: Filter = ...

class _GeoJSONDataSourceInit(_ColumnarDataSourceInit, total=False):
    geojson: JSON

class GeoJSONDataSource(ColumnarDataSource):
    def __init__(self, **kwargs: Unpack[_GeoJSONDataSourceInit]) -> None: ...

    geojson: JSON = ...

class _WebDataSourceInit(_ColumnDataSourceInit, total=False):
    adapter: CustomJS | None
    max_size: int | None
    mode: Literal["replace", "append"]
    data_url: str

class WebDataSource(ColumnDataSource):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_WebDataSourceInit]) -> None: ...

    adapter: CustomJS | None = ...
    max_size: int | None = ...
    mode: Literal["replace", "append"] = ...
    data_url: str = ...

class _ServerSentDataSourceInit(_WebDataSourceInit, total=False):
    ...

class ServerSentDataSource(WebDataSource):
    def __init__(self, **kwargs: Unpack[_ServerSentDataSourceInit]) -> None: ...

class _AjaxDataSourceInit(_WebDataSourceInit, total=False):
    polling_interval: int | None
    method: Literal["POST", "GET"]
    if_modified: bool
    content_type: str
    http_headers: dict[str, str]

class AjaxDataSource(WebDataSource):
    def __init__(self, **kwargs: Unpack[_AjaxDataSourceInit]) -> None: ...

    polling_interval: int | None = ...
    method: Literal["POST", "GET"] = ...
    if_modified: bool = ...
    content_type: str = ...
    http_headers: dict[str, str] = ...
