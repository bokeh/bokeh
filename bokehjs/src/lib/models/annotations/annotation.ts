import {Coordinate} from "../coordinates/coordinate"
import {CompositeRenderer, CompositeRendererView} from "../renderers/composite_renderer"
import {logger} from "core/logging"
import type {Size} from "core/layout"
import type {BBox} from "core/util/bbox"
import type {CoordinateUnits} from "core/enums"
import type {CoordinateTransform} from "../coordinates/coordinate_transform"
import * as p from "core/properties"

const {round} = Math

export abstract class AnnotationView extends CompositeRendererView {
  declare model: Annotation

  protected override get coordinate_error(): string | null {
    const problem = super.coordinate_error
    if (problem != null || this.mapping.is_separable || this.uses_plot_coordinate_system) {
      return problem
    }
    // Tool overlays use the frame's Cartesian coordinate context.
    if ([...this.plot_view.tool_views.values()].some((tool) => tool.overlays.includes(this.model))) {
      return null
    }
    const properties: Partial<{[key: string]: p.Property}> = this.model.properties
    for (const prop of this.model) {
      if (prop.attr.endsWith("_units") && prop.get_value() == "data") {
        const coordinate = properties[prop.attr.slice(0, -6)]
        const value = coordinate?.get_value()
        if (value != null && !(value instanceof Coordinate)) {
          return `${prop.attr}='data' is not supported by ${this.mapping.type}`
        }
      }
      if (prop instanceof p.BaseCoordinateSpec) {
        const units = properties[`${prop.attr}_units`]?.get_value() ?? ("units" in prop ? prop.units : "data")
        if (units == "data") {
          return `${prop.attr} in data units is not supported by ${this.mapping.type}`
        }
      }
    }
    return null
  }

  protected get data_error(): string | null {
    return null
  }

  private _reported_data_error = false

  get has_valid_data(): boolean {
    const problem = this.data_error
    if (problem != null) {
      if (!this._reported_data_error) {
        logger.warn(`Skipping ${this.model.type}: ${problem}`)
      }
      this._reported_data_error = true
      return false
    }
    this._reported_data_error = false
    return true
  }

  update_layout?(): void
  after_layout?(): void

  override get bbox(): BBox | undefined {
    return super.bbox ?? this.layout?.bbox
  }

  get_size(): Size {
    if (this.displayed) {
      const {width, height} = this._get_size()
      return {width: round(width), height: round(height)}
    } else {
      return {width: 0, height: 0}
    }
  }

  protected _get_size(): Size {
    throw new Error("not implemented")
  }

  override connect_signals(): void {
    super.connect_signals()

    const p = this.model.properties
    this.on_change(p.visible, () => {
      if (this.layout != null) {
        this.layout.visible = this.model.visible
        this.plot_view.request_layout()
      }
    })
  }

  override get needs_clip(): boolean {
    return this.layout == null // TODO: change this, when center layout is fully implemented
  }
}

export namespace Annotation {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CompositeRenderer.Props

  export type Visuals = CompositeRenderer.Visuals
}

export interface Annotation extends Annotation.Attrs {}

export abstract class Annotation extends CompositeRenderer {
  declare properties: Annotation.Props
  declare __view_type__: AnnotationView

  static {
    this.override<Annotation.Props>({
      level: "annotation",
    })
  }
}

/** Coupled data positions require both coordinates, while screen positions remain independent. */
export function label_coordinate_error(coordinates: CoordinateTransform, x_units: CoordinateUnits, y_units: CoordinateUnits): string | null {
  return !coordinates.is_separable && (x_units == "data") != (y_units == "data")
    ? "Polar labels require both x_units and y_units to be data, or neither" : null
}

export function uses_data_coordinates(x_units: CoordinateUnits, y_units: CoordinateUnits): boolean {
  return x_units == "data" && y_units == "data"
}
