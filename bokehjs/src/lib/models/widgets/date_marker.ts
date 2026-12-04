import {Model} from "../../model"
import type * as p from "core/properties"
import type {Color} from "core/types"
import {Or, Tuple, Str, Float, List, Ref, Struct} from "core/kinds"
import type {Infer} from "core/kinds"

export type DateLike = Infer<typeof DateLike>
export const DateLike = Or(Ref(Date), Str, Float)

export type DateLikeList = Infer<typeof DateLikeList>
export const DateLikeList = List(Or(DateLike, Tuple(DateLike, DateLike), Struct({from: DateLike, to: DateLike})))

export namespace DateMarker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    dates:       p.Property<DateLikeList>
    label:       p.Property<string | null>
    color:       p.Property<Color | null>
    css_classes: p.Property<string[]>
  }
}

export interface DateMarker extends DateMarker.Attrs {}

/**
 * Marks dates in pickers' calendars, e.g. holidays or deadlines.
 */
export class DateMarker extends Model {
  declare properties: DateMarker.Props

  static {
    this.define<DateMarker.Props>(({Color, Nullable}) => ({
      dates:       [ DateLikeList, [] ],
      label:       [ Nullable(Str), null ],
      color:       [ Nullable(Color), null ],
      css_classes: [ List(Str), [] ],
    }))
  }
}
