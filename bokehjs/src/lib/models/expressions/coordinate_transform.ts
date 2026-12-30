import {Expression} from "../expressions/expression"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import type {Arrayable, Indices} from "core/types"
import type * as p from "core/properties"

export namespace CoordinateTransform {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Expression.Props
}

export interface CoordinateTransform extends CoordinateTransform.Attrs {}

type CoordinateType = Arrayable<number> | Arrayable<number>[]

export abstract class CoordinateTransform extends Expression<{x: CoordinateType, y: CoordinateType}> {
  declare properties: CoordinateTransform.Props

  get x(): XComponent {
    return XComponent.create({transform: this})
  }

  get y(): YComponent {
    return YComponent.create({transform: this})
  }
}

export namespace XYComponent {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Expression.Props & {
    transform: p.Property<CoordinateTransform>
  }
}

export interface XYComponent extends XYComponent.Attrs {}

export abstract class XYComponent extends Expression {
  declare properties: XYComponent.Props

  static {
    this.define<XYComponent.Props>(({Ref}) => ({
      transform: [ Ref(CoordinateTransform) ],
    }))
  }

  override connect_signals(): void {
    super.connect_signals()
    // A component reads the transform's result, so follow the transform's changes.
    // Replacing `transform` itself is handled by Expression.connect_signals().
    this.on_transitive_change(this.properties.transform, () => {
      this._result.clear()
      this.change.emit()
    }, {on_replace: null})
  }
}

export namespace XComponent {
  export type Attrs = p.AttrsOf<Props>
  export type Props = XYComponent.Props
}

export interface XComponent extends XComponent.Attrs {}

export class XComponent extends XYComponent {
  declare properties: XComponent.Props

  protected _v_compute(source: IndexedDataSource, indices?: Indices): CoordinateType {
    return this.transform.v_compute(source, indices).x
  }
}

export namespace YComponent {
  export type Attrs = p.AttrsOf<Props>
  export type Props = XYComponent.Props
}

export interface YComponent extends YComponent.Attrs {}

export class YComponent extends XYComponent {
  declare properties: YComponent.Props

  protected _v_compute(source: IndexedDataSource, indices?: Indices): CoordinateType {
    return this.transform.v_compute(source, indices).y
  }
}
