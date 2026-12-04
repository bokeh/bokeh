import type {Plot} from "../models/plots/plot"
import type {HasProps, HasPropsClass, HasPropsFactory} from "../core/has_props"
import type {Attrs, Data} from "../core/types"
import type {Many} from "../core/collections"
import {many} from "../core/collections"
import type {Value, Field, Vector} from "../core/vectorization"
import {isVectorized} from "../core/vectorization"
import {VectorSpec, UnitsSpec} from "../core/properties"
import {is_equal, Comparator} from "../core/util/eq"
import {includes, uniq_sorted, zip} from "../core/util/array"
import {clone, keys, entries, is_empty, dict} from "../core/util/object"
import {isNumber, isString, isArray, isPlainObject} from "../core/util/types"
import {enumerate} from "core/util/iterator"
import * as nd from "../core/util/ndarray"
import type {Glyph, Renderer} from "./models"
import {ColumnDataSource, ColumnarDataSource, IndexedDataSource, GlyphRenderer, CoordinateMapping} from "./models"
import {Legend} from "../models/annotations/legend"
import {HoverTool} from "../models/tools/inspectors/hover_tool"
import {LegendItem} from "../models/annotations/legend_item"
import type {NamesOf, AuxGlyph} from "./glyph_api"

/** Defer construction of an implicit source until glyph literals become columns. */
export class GlyphSourcePlan {
  constructor(readonly data: Data, readonly finish: (data: Data) => IndexedDataSource) {}
}

const _default_color = "#1f77b4"
const _default_alpha = 1.0

export abstract class GlyphBuilder {
  abstract readonly panels: Plot["panels"]
  abstract readonly renderers: Plot["renderers"]
  abstract readonly toolbar: Plot["toolbar"]
  abstract add_layout: Plot["add_layout"]
  abstract add_renderers(...renderers: Renderer[]): void
  abstract glyph_error(glyph: Glyph, coordinates?: CoordinateMapping | null): string | null

  abstract _first<T extends HasProps>(items: Many<T>, description: string, plural_accessor: string): T

  get legend(): Legend {
    return this._first(this.legends, "legend", "legends")
  }

  get legends(): Many<Legend> {
    return many(this.panels.filter((r) => r instanceof Legend))
  }

  get hover(): HoverTool {
    return this._first(this.hovers, "hover tool", "hovers")
  }

  get hovers(): Many<HoverTool> {
    return many(this.toolbar.tools.filter((tool) => tool instanceof HoverTool))
  }

  _get_or_create_legend(): Legend {
    const {first} = this.legends
    if (first == null) {
      const legend = Legend.create()
      this.add_layout(legend)
      return legend
    } else {
      return first
    }
  }

  _pop_visuals(cls: HasPropsClass<HasProps>, props: Attrs, prefix: string = "",
      defaults: Attrs = {}, override_defaults: Attrs = {}, generated_colors: Record<string, string> = {}): Attrs {

    const _visual_features = ["line", "fill", "hatch", "text", "global"]

    // Split a property name at its visual feature, which may be included with a prefix,
    // e.g. "line_color" -> ["line", "color"], "background_fill_color" -> ["background_fill", "color"]
    // and "text_line_height" -> ["text", "line_height"]. Other names are split at the first "_".
    const _split_feature_trait = function(ft: string): [string, string] {
      const parts = ft.split("_")
      for (let i = 0; i < parts.length - 1; i++) {
        if (includes(_visual_features, parts[i])) {
          return [parts.slice(0, i + 1).join("_"), parts.slice(i + 1).join("_")]
        }
      }
      const [feature, ...trait] = parts
      return [feature, trait.join("_")]
    }
    const _is_visual = function(ft: string): boolean {
      const [feature, trait] = _split_feature_trait(ft)
      return includes(_visual_features, feature.split("_").at(-1)!) && trait != ""
    }

    defaults = {...defaults}
    const trait_defaults: Attrs = {}

    const props_proxy = dict(props)
    const prototype_props_proxy = dict(cls.prototype._props)
    const defaults_proxy = dict(defaults)
    const trait_defaults_proxy = dict(trait_defaults)
    const override_defaults_proxy = dict(override_defaults)

    if (!trait_defaults_proxy.has("color")) {
      trait_defaults.color = _default_color
    }
    if (!trait_defaults_proxy.has("alpha")) {
      trait_defaults.alpha = _default_alpha
    }

    const result: Attrs = {}
    const traits = new Set<string>()
    for (const pname of keys(cls.prototype._props)) {
      if (_is_visual(pname)) {
        const [feature, trait] = _split_feature_trait(pname)
        // A secondary visual, e.g. "background_fill_color" of the text's bounding box,
        // shouldn't take the color of the primary visual or the default color.
        const is_secondary = !includes(_visual_features, feature)
        const allows_alias = !(is_secondary && trait == "color")
        if (props_proxy.has(prefix + pname)) {
          result[pname] = props[prefix + pname]
          delete props[prefix + pname]
        } else if (allows_alias && !prototype_props_proxy.has(trait) && props_proxy.has(prefix + trait)) {
          result[pname] = props[prefix + trait]
        } else if (override_defaults_proxy.has(trait)) {
          result[pname] = override_defaults[trait]
        } else if (defaults_proxy.has(pname)) {
          result[pname] = defaults[pname]
        } else if (pname == "text_color" || pname == "hatch_color") {
          generated_colors[pname] = "black"
        } else if (allows_alias && trait_defaults_proxy.has(trait)) {
          if (trait == "color") {
            generated_colors[pname] = _default_color
          } else {
            result[pname] = trait_defaults[trait]
          }
        }
        if (!prototype_props_proxy.has(trait)) {
          traits.add(trait)
        }
      }
    }

    for (const name of traits) {
      delete props[prefix + name]
    }

    return result
  }

  _find_uniq_name(data: Map<string, unknown>, name: string): string {
    let i = 1
    while (true) {
      const new_name = `${name}__${i}`
      if (data.has(new_name)) {
        i += 1
      } else {
        return new_name
      }
    }
  }

  _fixup_values(cls: HasPropsClass<HasProps>, data: Map<string, unknown>, attrs: Attrs): Set<string> {
    const unresolved_attrs = new Set<string>()
    const props = dict<HasProps["_props"][string]>(cls.prototype._props)

    for (const [name, value] of entries(attrs)) {
      const prop = props.get(name)
      if (prop != null) {
        if (prop.type.prototype instanceof VectorSpec) {
          if (value != null) {
            if (isArray(value) || nd.is_NDArray(value)) {
              let field
              if (data.has(name)) {
                if (data.get(name) !== value) {
                  field = this._find_uniq_name(data, name)
                  data.set(field, value)
                } else {
                  field = name
                }
              } else {
                field = name
                data.set(field, value)
              }

              attrs[name] = {field}
            } else if (isNumber(value) || isString(value)) { // or Date?
              attrs[name] = {value}
            }
          }

          if (prop.type.prototype instanceof UnitsSpec) {
            const units_attr = `${name}_units`
            const units = attrs[units_attr]
            if (units !== undefined) {
              attrs[name] = {...attrs[name] as any, units}
              unresolved_attrs.delete(units_attr)
              delete attrs[units_attr]
            }
          }
        }
      } else {
        unresolved_attrs.add(name)
      }
    }

    return unresolved_attrs
  }

  _signature(method: string, positional: string[]): string {
    return `the method signature is ${method}(${positional.join(", ")}, args?)`
  }

  _build_glyph<G extends Glyph>(cls: HasPropsFactory<G>, method: string, positional: NamesOf<G>, args: unknown[],
    overrides: object = {}, alias?: readonly [from: string, to: string]): GlyphRenderer<G> {
    let attrs: Attrs & Partial<AuxGlyph>

    const n_args = args.length
    const n_pos = positional.length

    if (n_args == n_pos || n_args == n_pos + 1) {
      attrs = {}

      for (const [[param, arg], i] of enumerate(zip(positional, args))) {
        if (isPlainObject(arg) && !isVectorized(arg)) {
          throw new Error(`invalid value for '${param}' parameter at position ${i}; ${this._signature(method, positional)}`)
        } else {
          attrs[param] = arg
        }
      }

      if (n_args == n_pos + 1) {
        const opts = args[n_args - 1]
        if (!isPlainObject(opts) || isVectorized(opts)) {
          throw new Error(`expected optional arguments; ${this._signature(method, positional)}`)
        } else {
          attrs = {...attrs, ...args[args.length - 1] as Attrs}
        }
      }
    } else if (n_args == 0) {
      attrs = {}
    } else if (n_args == 1) {
      attrs = {...args[0] as Attrs}
    } else {
      throw new Error(`wrong number of arguments; ${this._signature(method, positional)}`)
    }

    attrs = {...attrs, ...overrides}

    const source = (() => {
      const {source} = attrs
      if (source instanceof GlyphSourcePlan || source instanceof IndexedDataSource) {
        return source
      }
      return source == null ? ColumnDataSource.create() : ColumnDataSource.create({data: source})
    })()
    const data = source instanceof GlyphSourcePlan ? source.data
      : source instanceof ColumnarDataSource ? clone(source.data) : {}
    delete attrs.source

    const {view} = attrs
    delete attrs.view

    const legend = attrs.legend
    delete attrs.legend
    const legend_label = attrs.legend_label
    delete attrs.legend_label
    const legend_field = attrs.legend_field
    delete attrs.legend_field
    const legend_group = attrs.legend_group
    delete attrs.legend_group

    if ([legend, legend_label, legend_field, legend_group].filter((arg) => arg != null).length > 1) {
      throw new Error("only one of legend, legend_label, legend_field, legend_group can be specified")
    }

    const name = attrs.name
    delete attrs.name

    const theme_role = isString(attrs.theme_role) ? attrs.theme_role : null
    delete attrs.theme_role

    const level = attrs.level
    delete attrs.level

    const visible = attrs.visible
    delete attrs.visible

    const x_range_name = attrs.x_range_name
    delete attrs.x_range_name

    const y_range_name = attrs.y_range_name
    delete attrs.y_range_name

    const coordinates = attrs.coordinates
    delete attrs.coordinates

    const data_dict = dict(data)
    const colors: Record<string, string>[] = [{}, {}, {}, {}, {}]
    const glyph_ca = this._pop_visuals(cls, attrs, "", {}, {}, colors[0])
    // Inherit resolved fields even when a source attribute already owns the visual name.
    this._fixup_values(cls, data_dict, glyph_ca)

    const nglyph_ca = this._pop_visuals(cls, attrs, "nonselection_", glyph_ca, {alpha: 0.1}, colors[1])
    const sglyph_ca = this._pop_visuals(cls, attrs, "selection_", glyph_ca, {}, colors[2])
    const hglyph_ca = this._pop_visuals(cls, attrs, "hover_", glyph_ca, {}, colors[3])
    const mglyph_ca = this._pop_visuals(cls, attrs, "muted_", glyph_ca, {alpha: 0.2}, colors[4])

    this._fixup_values(cls, data_dict, nglyph_ca)
    this._fixup_values(cls, data_dict, sglyph_ca)
    this._fixup_values(cls, data_dict, hglyph_ca)
    this._fixup_values(cls, data_dict, mglyph_ca)

    this._fixup_values(cls, data_dict, attrs)
    if (alias != null) {
      const [from, to] = alias
      attrs[to] = attrs[from]
    }

    const index = this.renderers.filter((renderer) => renderer instanceof GlyphRenderer).length
    const _make_glyph = (extra_attrs: Attrs, generated_colors: Record<string, string>) => {
      return cls.create({
        ...attrs, ...extra_attrs,
        ...(!is_empty(generated_colors) ? {generated_colors} : {}),
        ...("line_color" in generated_colors || "fill_color" in generated_colors ? {series_index: index} : {}),
        ...(theme_role != null ? {theme_role} : {}),
      })
    }

    const glyph  = _make_glyph(glyph_ca, colors[0])
    glyph.check_source(source)
    const nglyph = !is_empty(nglyph_ca) ? _make_glyph(nglyph_ca, colors[1]) : "auto"
    const sglyph = !is_empty(sglyph_ca) ? _make_glyph(sglyph_ca, colors[2]) : "auto"
    const hglyph = !is_empty(hglyph_ca) ? _make_glyph(hglyph_ca, colors[3]) : undefined
    const mglyph = !is_empty(mglyph_ca) ? _make_glyph(mglyph_ca, colors[4]) : "auto"

    const problem = this.glyph_error(glyph, coordinates instanceof CoordinateMapping ? coordinates : null)
    if (problem != null) {
      throw new Error(problem)
    }

    const data_source = (() => {
      if (source instanceof GlyphSourcePlan) {
        return source.finish(data)
      }
      if (source instanceof ColumnarDataSource) {
        source.data = data
      } else if (data_dict.size != 0) {
        throw new Error("literal arrays require a ColumnDataSource, use fields with an indexed source")
      }
      return source
    })()

    const glyph_renderer = GlyphRenderer.create({
      data_source,
      view,
      glyph,
      nonselection_glyph: nglyph,
      selection_glyph:    sglyph,
      hover_glyph:        hglyph,
      muted_glyph:        mglyph,
      name,
      theme_role,
      level,
      visible,
      x_range_name,
      y_range_name,
      coordinates,
    })

    if (legend_label != null) {
      this._handle_legend_label(legend_label, this._get_or_create_legend(), glyph_renderer)
    }
    if (legend_field != null) {
      this._handle_legend_field(legend_field, this._get_or_create_legend(), glyph_renderer)
    }
    if (legend_group != null) {
      this._handle_legend_group(legend_group, this._get_or_create_legend(), glyph_renderer)
    }

    this.add_renderers(glyph_renderer)
    return glyph_renderer as GlyphRenderer<G>
  }

  _update_legend(legend_item_label: Vector<string>, glyph_renderer: GlyphRenderer): void {
    const legend = this._get_or_create_legend()
    let added = false
    for (const item of legend.items) {
      if (item.label != null && is_equal(item.label, legend_item_label)) {
        // XXX: remove this when vectorable properties are refined
        const label = item.label as Value<string> | Field
        if ("value" in label) {
          item.renderers.push(glyph_renderer)
          added = true
          break
        }
        if ("field" in label && glyph_renderer.data_source == item.renderers[0].data_source) {
          item.renderers.push(glyph_renderer)
          added = true
          break
        }
      }
    }
    if (!added) {
      const new_item = LegendItem.create({label: legend_item_label, renderers: [glyph_renderer]})
      legend.items.push(new_item)
    }
  }

  protected _handle_legend_label(value: string, legend: Legend, glyph_renderer: GlyphRenderer): void {
    const label = {value}
    const item = this._find_legend_item(label, legend)
    if (item != null) {
      item.renderers.push(glyph_renderer)
    } else {
      const new_item = LegendItem.create({label, renderers: [glyph_renderer]})
      legend.items.push(new_item)
    }
  }

  protected _handle_legend_field(field: string, legend: Legend, glyph_renderer: GlyphRenderer): void {
    const label = {field}
    const item = this._find_legend_item(label, legend)
    if (item != null) {
      item.renderers.push(glyph_renderer)
    } else {
      const new_item = LegendItem.create({label, renderers: [glyph_renderer]})
      legend.items.push(new_item)
    }
  }

  protected _handle_legend_group(name: string, legend: Legend, glyph_renderer: GlyphRenderer): void {
    const column = glyph_renderer.data_source.get_field(name)
    if (column == null) {
      throw new Error(`column to be grouped does not exist in glyph data source: ${name}`)
    }
    const values = uniq_sorted(column) // #15475
    for (const value of values) {
      const label = {value: `${value}`}
      const index = column.indexOf(value)
      const new_item = LegendItem.create({label, renderers: [glyph_renderer], index})
      legend.items.push(new_item)
    }
  }

  protected _find_legend_item(label: Vector<string>, legend: Legend): LegendItem | null {
    const cmp = new Comparator()
    for (const item of legend.items) {
      if (cmp.eq(item.label, label)) {
        return item
      }
    }
    return null
  }
}

export type GlyphBuilderAPI = Omit<GlyphBuilder,
  "panels" | "renderers" | "toolbar" | "add_layout" | "add_renderers" | "_first" | "glyph_error"
>
