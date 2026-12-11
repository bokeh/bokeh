import type {HasProps, HasPropsClass} from "core/has_props"
import {many} from "core/collections"
import type {Many} from "core/collections"
import * as mixins from "core/property_mixins"
import type * as visuals from "core/visuals"
import * as p from "core/properties"
import {Signal0} from "core/signaling"
import type {Place} from "core/enums"
import {Location, OutputBackend, ResetPolicy} from "core/enums"
import {concat, remove} from "core/util/array"
import {difference} from "core/util/set"
import {isString} from "core/util/types"
import type {LRTB} from "core/util/bbox"

import {LayoutDOM} from "../layouts/layout_dom"
import {Axis} from "../axes/axis"
import {Grid} from "../grids/grid"
import type {GuideRenderer} from "../renderers/guide_renderer"
import {Annotation} from "../annotations/annotation"
import {Title} from "../annotations/title"
import {Toolbar} from "../tools/toolbar"
import {HTML} from "../dom/html"

import type {Glyph} from "../glyphs/glyph"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import {ColumnDataSource} from "../sources/column_data_source"
import {Renderer} from "../renderers/renderer"
import {DataRenderer} from "../renderers/data_renderer"
import {GlyphRenderer} from "../renderers/glyph_renderer"
import type {GlyphRendererWithSource} from "../renderers/glyph_renderer"
import type {ToolAliases} from "../tools/tool"
import type {ToolLike} from "../tools/tool_proxy"
import {Tool} from "../tools/tool"
import "../tools/aliases"
import {StyledElement} from "../ui/styled_element"
import {KeyBinding} from "../ui/key_binding"

import type {PlotView} from "./plot_canvas"
export {PlotView} from "./plot_canvas"
import type {PlotMapping} from "../coordinates/plot_mapping"
import type {CoordinateMapping} from "../coordinates/coordinate_mapping"

export namespace Plot {
  export type Attrs = p.AttrsOf<Props>

  export type Props = LayoutDOM.Props & {
    coordinate_system: p.Property<PlotMapping>

    toolbar: p.Property<Toolbar>
    toolbar_location: p.Property<Location | null>
    toolbar_sticky: p.Property<boolean>
    toolbar_inner: p.Property<boolean>

    frame_width: p.Property<number | null>
    frame_height: p.Property<number | null>
    frame_align: p.Property<boolean | Partial<LRTB<boolean>>>

    title: p.Property<Title | string | null>
    title_location: p.Property<Location | null>

    above: p.Property<(Annotation | Axis | StyledElement)[]>
    below: p.Property<(Annotation | Axis | StyledElement)[]>
    left: p.Property<(Annotation | Axis | StyledElement)[]>
    right: p.Property<(Annotation | Axis | StyledElement)[]>
    center: p.Property<(Annotation | Grid | StyledElement)[]>

    renderers: p.Property<Renderer[]>

    lod_factor: p.Property<number>
    lod_interval: p.Property<number>
    lod_threshold: p.Property<number | null>
    lod_timeout: p.Property<number>

    output_backend: p.Property<OutputBackend>

    min_border: p.Property<number | null>
    min_border_top: p.Property<number | null>
    min_border_left: p.Property<number | null>
    min_border_bottom: p.Property<number | null>
    min_border_right: p.Property<number | null>

    inner_width: p.Property<number>
    inner_height: p.Property<number>
    outer_width: p.Property<number>
    outer_height: p.Property<number>

    reset_policy: p.Property<ResetPolicy>

    hold_render: p.Property<boolean>

    attribution: p.Property<(string | HTML)[]>

    key_bindings: p.Property<KeyBinding[]>
  } & Mixins

  export type Mixins =
    mixins.OutlineLine    &
    mixins.BackgroundFill &
    mixins.BackgroundHatch &
    mixins.BorderLine &
    mixins.BorderFill &
    mixins.BorderHatch

  export type Visuals = visuals.Visuals & {
    outline_line: visuals.Line
    background_fill: visuals.Fill
    background_hatch: visuals.Hatch
    border_line: visuals.Line
    border_fill: visuals.Fill
    border_hatch: visuals.Hatch
  }
}

export interface Plot extends Plot.Attrs {}

export abstract class Plot extends LayoutDOM {
  declare properties: Plot.Props
  declare __view_type__: PlotView

  readonly use_map: boolean = false

  readonly reset = new Signal0(this, "reset")

  static {
    this.mixins<Plot.Mixins>([
      ["outline_",    mixins.Line],
      ["background_", mixins.Fill],
      ["background_", mixins.Hatch],
      ["border_",     mixins.Line],
      ["border_",     mixins.Fill],
      ["border_",     mixins.Hatch],
    ])

    this.define<Plot.Props>(({Bool, Float, List, Null, Nullable, Opt, Or, Ref, Str, Struct}) => ({
      toolbar:           [ Ref(Toolbar), () => Toolbar.create() ],
      toolbar_location:  [ Nullable(Location), "right" ],
      toolbar_sticky:    [ Bool, true ],
      toolbar_inner:     [ Bool, false ],

      frame_width:       [ Nullable(Float), null ],
      frame_height:      [ Nullable(Float), null ],
      frame_align:       [ Or(Bool, Struct({left: Opt(Bool), right: Opt(Bool), top: Opt(Bool), bottom: Opt(Bool)})), true ],

      // revise this when https://github.com/microsoft/TypeScript/pull/42425 is merged
      title:             [ Or(Ref(Title), Str, Null), "", {
        convert: (title) => isString(title) ? Title.create({text: title}) : title,
      }],
      title_location:    [ Nullable(Location), "above" ],

      above:             [ List(Or(Ref(Annotation), Ref(Axis), Ref(StyledElement))), [] ],
      below:             [ List(Or(Ref(Annotation), Ref(Axis), Ref(StyledElement))), [] ],
      left:              [ List(Or(Ref(Annotation), Ref(Axis), Ref(StyledElement))), [] ],
      right:             [ List(Or(Ref(Annotation), Ref(Axis), Ref(StyledElement))), [] ],
      center:            [ List(Or(Ref(Annotation), Ref(Grid), Ref(StyledElement))), [] ],

      renderers:         [ List(Ref(Renderer)), [] ],

      lod_factor:        [ Float, 10 ],
      lod_interval:      [ Float, 300 ],
      lod_threshold:     [ Nullable(Float), 2000 ],
      lod_timeout:       [ Float, 500 ],

      output_backend:    [ OutputBackend, "canvas" ],

      min_border:        [ Nullable(Float), 5 ],
      min_border_top:    [ Nullable(Float), null ],
      min_border_left:   [ Nullable(Float), null ],
      min_border_bottom: [ Nullable(Float), null ],
      min_border_right:  [ Nullable(Float), null ],

      inner_width:       [ Float, p.unset, {readonly: true} ],
      inner_height:      [ Float, p.unset, {readonly: true} ],
      outer_width:       [ Float, p.unset, {readonly: true} ],
      outer_height:      [ Float, p.unset, {readonly: true} ],

      reset_policy:      [ ResetPolicy, "standard" ],

      hold_render:       [ Bool, false ],

      attribution:       [ List(Or(Str, Ref(HTML))), [] ],

      key_bindings:      [ List(Ref(KeyBinding)), [] ],
    }))

    this.override<Plot.Props>({
      width: 600,
      height: 600,
      outline_line_color: "#e5e5e5",
      border_line_color: null,
      border_fill_color: "#ffffff",
      background_fill_color: "#ffffff",
      context_menu: "auto",
    })
  }

  add_layout(renderer: Annotation | GuideRenderer | StyledElement, side: Place = "center"): void {
    this.remove_layout(renderer)

    const renderers = this.properties[side].get_value()
    this[side] = [...renderers, renderer]
  }

  remove_layout(renderer: Annotation | GuideRenderer | StyledElement): void {
    remove(this.left, renderer)
    remove(this.right, renderer)
    remove(this.above, renderer)
    remove(this.below, renderer)
    remove(this.center, renderer)
  }

  get data_renderers(): DataRenderer[] {
    return this.renderers.filter((r) => r instanceof DataRenderer)
  }

  add_renderers(...renderers: Renderer[]): void {
    this.renderers = [...this.renderers, ...renderers]
  }

  coordinates_error(_coordinates: CoordinateMapping | null): string | null {
    return null
  }

  glyph_error(glyph: Glyph, coordinates: CoordinateMapping | null = null): string | null {
    const mapping = coordinates?.get_mapping(this.coordinate_system) ?? this.coordinate_system
    return this.coordinates_error(coordinates) ?? glyph.coordinate_error(mapping)
  }

  add_glyph<BaseGlyph extends Glyph>(glyph: BaseGlyph, source?: ColumnDataSource,
    attrs?: Partial<GlyphRenderer.Attrs<BaseGlyph>>): GlyphRendererWithSource<BaseGlyph, ColumnDataSource>
  add_glyph<BaseGlyph extends Glyph, Source extends IndexedDataSource>(glyph: BaseGlyph, source: Source,
    attrs?: Partial<GlyphRenderer.Attrs<BaseGlyph>>): GlyphRendererWithSource<BaseGlyph, Source>
  add_glyph<BaseGlyph extends Glyph>(glyph: BaseGlyph, source: IndexedDataSource = ColumnDataSource.create(),
      attrs: Partial<GlyphRenderer.Attrs<BaseGlyph>> = {}): GlyphRenderer<BaseGlyph> {
    const problem = this.glyph_error(glyph, attrs.coordinates ?? null)
    if (problem != null) {
      throw new Error(problem)
    }
    const renderer = GlyphRenderer.create({...attrs, data_source: source, glyph})
    this.add_renderers(renderer)
    return renderer
  }

  validate_tool(tool: ToolLike<Tool>): void {
    if (tool instanceof Tool) {
      const problem = tool.coordinate_error(this.coordinate_system)
      if (problem != null) {
        throw new Error(problem)
      }
    } else {
      for (const child of tool.tools) {
        this.validate_tool(child)
      }
    }
  }

  add_tools(...tools: (Tool | keyof ToolAliases)[]): void {
    const computed_tools = tools.map((tool) => tool instanceof Tool ? tool : Tool.from_string(tool))
    for (const tool of computed_tools) {
      this.validate_tool(tool)
    }
    this.toolbar.tools = [...this.toolbar.tools, ...computed_tools]
  }

  remove_tools(...tools: Tool[]): void {
    this.toolbar.tools = [...difference(new Set(this.toolbar.tools), new Set(tools))]
  }

  _guides<T extends Renderer>(cls: HasPropsClass<T>, ...names: ("renderers" | "above" | "below" | "left" | "right" | "center")[]): Many<T> {
    const sources = names.length == 0 ? [this.renderers, this.panels] : names.map((name) => this[name])
    return many([...new Set(sources.flat())].filter((renderer): renderer is T => renderer instanceof cls))
  }

  protected _first<T extends HasProps>(items: Many<T>, description: string, plural_accessor: string): T {
    const {first} = items
    if (first == null) {
      throw new Error(`This plot has no ${description}. Use plot.${plural_accessor} to access the collection, including when it is empty.`)
    }
    return first
  }

  get panels(): (Annotation | Axis | Grid | StyledElement)[] {
    return [...this.side_panels, ...this.center]
  }

  get side_panels(): (Annotation | Axis | StyledElement)[] {
    const {above, below, left, right} = this
    return concat([above, below, left, right])
  }
}
