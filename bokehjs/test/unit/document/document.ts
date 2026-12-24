import {expect, expect_instanceof, expect_not_null} from "#framework/assertions"
import {trap} from "#framework/util"

import * as sinon from "sinon"

import type {DocJson, Patch} from "@bokehjs/document"
import {Document, DEFAULT_TITLE, documents} from "@bokehjs/document"
import {DocumentTheme} from "@bokehjs/document/theme"
import * as ev from "@bokehjs/document/events"
import {version as js_version} from "@bokehjs/version"
import {default_resolver, register_models} from "@bokehjs/base"
import {ModelResolver} from "@bokehjs/core/resolvers"
import type {HasProps} from "@bokehjs/core/has_props"
import type {Data} from "@bokehjs/core/types"
import {Model} from "@bokehjs/model"
import * as logging from "@bokehjs/core/logging"
import type * as p from "@bokehjs/core/properties"
import {use_theme, with_theme} from "@bokehjs/core/properties"
import {ColumnDataSource, LinearAxis} from "@bokehjs/models"
import {Figure} from "@bokehjs/models/plots/figure"
import {DocumentReady} from "@bokehjs/core/bokeh_events"
import {Slice} from "@bokehjs/core/util/slice"
import {unique_id} from "@bokehjs/core/util/string"
import {BYTE_ORDER} from "@bokehjs/core/util/platform"
import {Float64NDArray} from "@bokehjs/core/util/ndarray"
import {Message} from "@bokehjs/protocol/message"

namespace AnotherModel {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props & {
    bar: p.Property<number>
    line_width: p.Property<number>
  }
}

interface AnotherModel extends AnotherModel.Attrs {}

class AnotherModel extends Model {
  declare properties: AnotherModel.Props

  constructor(attrs?: Partial<AnotherModel.Attrs>) {
    super(attrs)
  }

  static {
    this.define<AnotherModel.Props>(({Float}) => ({
      bar: [ Float, 1 ],
      line_width: [Float, 1],
    }))
  }
}

register_models({AnotherModel})

namespace RequiredThemeModel {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props & {
    line_color: p.Property<string>
  }
}

interface RequiredThemeModel extends RequiredThemeModel.Attrs {}

class RequiredThemeModel extends Model {
  declare properties: RequiredThemeModel.Props

  static {
    this.define<RequiredThemeModel.Props>(({Str}) => ({
      line_color: [Str],
    }))
  }
}

namespace SomeModel {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props & {
    foo: p.Property<number>
    child: p.Property<Model | null>
    children: p.Property<SomeModel[]>
  }
}

interface SomeModel extends SomeModel.Attrs {}

class SomeModel extends Model {
  declare properties: SomeModel.Props

  constructor(attrs?: Partial<SomeModel.Attrs>) {
    super(attrs)
  }

  static {
    this.define<SomeModel.Props>(({Float, Ref, Nullable, List}) => ({
      foo:   [ Float, 2 ],
      child: [ Nullable(Ref(Model)), null ],
      children: [ List(Ref(SomeModel)), [] ],
    }))
  }
}

register_models({SomeModel})

namespace SomeModelWithChildren {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props & {
    children: p.Property<Model[]>
  }
}

interface SomeModelWithChildren extends SomeModelWithChildren.Attrs {}

class SomeModelWithChildren extends Model {
  declare properties: SomeModelWithChildren.Props

  constructor(attrs?: Partial<SomeModelWithChildren.Attrs>) {
    super(attrs)
  }

  static {
    this.define<SomeModelWithChildren.Props>(({List, Ref}) => ({
      children: [ List(Ref(Model)), [] ],
    }))
  }
}

register_models({SomeModelWithChildren})

namespace ModelWithConstructTimeChanges {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props & {
    foo: p.Property<number>
    child: p.Property<Model | null>
  }
}

interface ModelWithConstructTimeChanges extends ModelWithConstructTimeChanges.Attrs {}

class ModelWithConstructTimeChanges extends Model {
  declare properties: ModelWithConstructTimeChanges.Props

  constructor(attrs?: Partial<ModelWithConstructTimeChanges.Attrs>) {
    super(attrs)
  }

  override initialize(): void {
    super.initialize()
    this.foo = 4
    this.child = AnotherModel.create()
  }

  static {
    this.define<ModelWithConstructTimeChanges.Props>(({Float, Ref, Nullable}) => ({
      foo:   [ Float, 2 ],
      child: [ Nullable(Ref(Model)), null ],
    }))
  }
}

register_models({ModelWithConstructTimeChanges})

describe("Document", () => {
  let date_stub: sinon.SinonStub

  before_each(() => {
    date_stub = sinon.stub(Date, "now")
    date_stub.onCall(0).returns(5)
    date_stub.onCall(1).returns(10)
    date_stub.onCall(2).returns(12)
    date_stub.onCall(3).returns(15)
    date_stub.onCall(4).returns(18)
  })

  after_each(() => {
    date_stub.restore()
  })

  it("should be constructable", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
  })

  it("should be constructable with roots", () => {
    const child = AnotherModel.create()
    const root = SomeModel.create({child})
    const doc = new Document({roots: [root]})
    expect(doc.roots().length).to.be.equal(1)
    expect(doc.all_models.size).to.be.equal(4)
    expect(doc.all_models).to.be.equal(new Set([root, child, doc.config, doc.config.notifications!]))
  })

  it("resolves document theme variants without making defaults explicit", () => {
    const plot = Figure.create()
    const doc = new Document({roots: [plot]})
    doc.theme = new DocumentTheme({
      attrs: {Plot: {background_fill_color: "#eeeeee"}},
      variants: {
        light: {attrs: {Plot: {background_fill_color: "#fefefe"}}},
        dark: {attrs: {Plot: {background_fill_color: "#111111"}}},
      },
    })
    doc.config.color_scheme = "dark"
    expect(plot.background_fill_color).to.be.equal("#111111")
    expect(plot.properties.background_fill_color.dirty).to.be.false

    const json = doc.to_json()
    expect(json.theme?.variants?.dark?.attrs?.Plot.background_fill_color).to.be.equal("#111111")
    const copy = Document.from_json(json)
    const copied_plot = copy.roots()[0] as Figure
    expect(copied_plot.background_fill_color).to.be.equal("#111111")
    expect(copied_plot.properties.background_fill_color.dirty).to.be.false

    copy.config.color_scheme = "light"
    copy.config.contrast = "high"
    expect(copied_plot.background_fill_color).to.be.equal("#fefefe")
    copied_plot.background_fill_color = "#123456"
    copy.config.color_scheme = "dark"
    expect(copied_plot.background_fill_color).to.be.equal("#123456")
  })

  it("uses theme roles for instances of the same class", () => {
    const volume = AnotherModel.create({theme_role: "volume-palette", name: "volume-model"})
    const variance = AnotherModel.create({theme_role: "variance-palette"})
    const named_only = AnotherModel.create({name: "volume-palette"})
    const doc = new Document({roots: [volume, variance, named_only]})
    doc.theme = new DocumentTheme({
      roles: {"volume-palette": {line_width: 21}, "variance-palette": {line_width: 42}},
      variants: {
        light: {roles: {"volume-palette": {line_width: 25}}},
        dark: {roles: {"volume-palette": {line_width: 85}, "variance-palette": {line_width: 90}}},
      },
    })
    expect(volume.line_width).to.be.equal(25)
    expect(variance.line_width).to.be.equal(42)
    expect(named_only.line_width).to.be.equal(1)
    doc.config.color_scheme = "dark"
    expect(volume.line_width).to.be.equal(85)
    expect(variance.line_width).to.be.equal(90)
    variance.line_width = 50
    doc.config.color_scheme = "light"
    expect(volume.line_width).to.be.equal(25)
    expect(variance.line_width).to.be.equal(50)
  })

  it("resolves viewer, document, mount, and frontend choices without syncing ambient state", () => {
    const doc = new Document({theme: "caliber"})
    const config = doc.to_json().config
    doc.set_host_appearance({color_scheme: "dark", contrast: "high"}, "frontend")
    expect(doc.appearance).to.be.equal({color_scheme: "dark", contrast: "high"})
    doc.set_host_appearance({color_scheme: "light", contrast: "normal"})
    expect(doc.appearance).to.be.equal({color_scheme: "light", contrast: "normal"})
    doc.set_appearance({color_scheme: "dark", contrast: "high"})
    expect(doc.appearance).to.be.equal({color_scheme: "dark", contrast: "high"})
    expect(doc.to_json().config).to.be.equal(config)

    // A document's explicit scheme takes precedence over the host.
    doc.config.color_scheme = "light"
    doc.config.contrast = "normal"
    doc.set_host_appearance({color_scheme: "dark", contrast: "high"})
    expect(doc.appearance).to.be.equal({color_scheme: "dark", contrast: "high"})
    doc.set_appearance({})
    expect(doc.appearance).to.be.equal({color_scheme: "light", contrast: "normal"})
  })

  it("selects contrast independently of light and dark", () => {
    const axis = LinearAxis.create()
    const plot = Figure.create({below: [axis]})
    const doc = new Document({roots: [plot]})
    doc.theme = new DocumentTheme({
      attrs: {Axis: {major_tick_in: 3, major_tick_out: 9}},
      variants: {
        light: {attrs: {Plot: {background_fill_color: "#fefefe"}}},
        dark: {attrs: {Plot: {background_fill_color: "#20262b", border_fill_color: "#161a24"}}},
        "light-high": {extends: "light", attrs: {Plot: {background_fill_color: "#ffffff"}}},
        "dark-high": {extends: "dark", attrs: {Plot: {background_fill_color: "#000000"}}},
      },
    })
    expect(plot.background_fill_color).to.be.equal("#fefefe")
    expect(axis.major_tick_in).to.be.equal(3)
    doc.config.contrast = "high"
    expect(plot.background_fill_color).to.be.equal("#ffffff")
    doc.config.color_scheme = "dark"
    expect(plot.background_fill_color).to.be.equal("#000000")
    expect(plot.border_fill_color).to.be.equal("#161a24")
    expect(axis.major_tick_in).to.be.equal(3)
    expect(axis.major_tick_out).to.be.equal(9)
    doc.config.contrast = "normal"
    expect(plot.background_fill_color).to.be.equal("#20262b")
    plot.background_fill_color = "#123456"
    doc.config.contrast = "high"
    expect(plot.background_fill_color).to.be.equal("#123456")
    const copy = Document.from_json(doc.to_json())
    expect(copy.config.contrast).to.be.equal("high")
    expect(copy.theme.json.variants?.["dark-high"]?.extends).to.be.equal("dark")
    expect(copy.theme.json.variants?.["dark-high"]?.attrs?.Plot.background_fill_color).to.be.equal("#000000")
  })

  it("uses the declared parent for variant properties, roles, and tokens", () => {
    const plot = Figure.create({theme_role: "chart"})
    const theme = new DocumentTheme({
      attrs: {Plot: {border_fill_color: "#cccccc"}},
      variants: {
        light: {attrs: {Plot: {border_fill_color: "#eeeeee"}}, roles: {chart: {outline_line_color: "#333333"}}, tokens: {"muted-text": "#444444"}},
        dark: {attrs: {Plot: {border_fill_color: "#222222"}}},
        "dark-high": {extends: "light", attrs: {Plot: {background_fill_color: "#000000"}}},
        "light-high": {attrs: {Plot: {background_fill_color: "#ffffff"}}},
      },
    })
    const doc = new Document({roots: [plot], theme})
    doc.config.color_scheme = "dark"
    doc.config.contrast = "high"
    expect(plot.border_fill_color).to.be.equal("#eeeeee")
    expect(plot.outline_line_color).to.be.equal("#333333")
    expect(theme.tokens(doc.appearance)["muted-text"]).to.be.equal("#444444")

    doc.config.color_scheme = "light"
    expect(plot.border_fill_color).to.be.equal("#cccccc")
    expect(theme.tokens(doc.appearance)["muted-text"]).to.be.undefined
  })

  it("rejects inheritance on ordinary variants and missing parents", () => {
    const message = "only higher-contrast variants can extend an existing light or dark variant"
    expect(() => new DocumentTheme({variants: {light: {}, dark: {extends: "light"}}})).to.throw(Error, message)
    expect(() => new DocumentTheme({variants: {"dark-high": {extends: "dark"}}})).to.throw(Error, message)
  })

  it("applies a role default when constructing a model under a theme", () => {
    const theme = new DocumentTheme({roles: {"volume-role": {bar: 27}}})
    const model = with_theme(theme, () => AnotherModel.create({theme_role: "volume-role"}))
    expect(model.bar).to.be.equal(27)
    expect(model.properties.bar.dirty).to.be.false
  })

  it("uses a dark plot palette for the default theme", () => {
    const plot = Figure.create()
    const doc = new Document({roots: [plot]})
    doc.config.color_scheme = "dark"
    expect(plot.background_fill_color).to.be.equal("#242b34")
    doc.config.color_scheme = "light"
    expect(plot.background_fill_color).to.be.equal("#ffffff")
  })

  it("lets the browser choose the scheme for each built-in theme family", () => {
    const system_scheme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
    for (const theme of ["default", "minimal", "caliber", "carbon", "plum"] as const) {
      const doc = new Document({theme})
      expect(doc.config.color_scheme).to.be.equal("system")
      expect(doc.appearance.color_scheme).to.be.equal(system_scheme)
      doc.config.color_scheme = system_scheme == "dark" ? "light" : "dark"
      expect(doc.appearance.color_scheme).to.be.equal(doc.config.color_scheme)
      doc.destroy()
    }
  })

  it("keeps legacy plot colors under either browser scheme", () => {
    const axis = LinearAxis.create()
    const plot = Figure.create({below: [axis]})
    const doc = new Document({roots: [plot], theme: new DocumentTheme({attrs: {figure: {background_fill_color: "white"}}})})
    const default_labels = axis.major_label_text_color
    doc.config.color_scheme = "dark"
    doc.config.contrast = "high"
    expect(plot.background_fill_color).to.be.equal("white")
    expect(axis.major_label_text_color).to.be.equal(default_labels)
  })

  it("constructs document configuration from a common theme value", () => {
    const doc = Document.from_json({
      version: js_version,
      theme: {attrs: {DocumentConfig: {color_scheme: "dark"}}},
      config: {$type: "DocumentConfig", $id: "themed-config"},
      roots: [],
    })
    expect(doc.config.color_scheme).to.be.equal("dark")
  })

  it("applies a changed theme to document configuration", () => {
    const doc = new Document()
    doc.theme = new DocumentTheme({attrs: {DocumentConfig: {color_scheme: "dark"}}})
    expect(doc.config.color_scheme).to.be.equal("dark")
    doc.config.color_scheme = "light"
    doc.theme = new DocumentTheme({attrs: {DocumentConfig: {color_scheme: "dark"}}})
    expect(doc.config.color_scheme).to.be.equal("light")
  })

  it("preserves global theme defaults when the document has no override", () => {
    use_theme(new DocumentTheme({attrs: {AnotherModel: {line_width: 3}}}))
    const model = (() => {
      try {
        return AnotherModel.create()
      } finally {
        use_theme()
      }
    })()
    const doc = new Document({roots: [model]})
    expect(model.line_width).to.be.equal(3)

    doc.theme = new DocumentTheme({attrs: {AnotherModel: {line_width: 5}}})
    expect(model.line_width).to.be.equal(5)

    doc.theme = new DocumentTheme()
    expect(model.line_width).to.be.equal(3)
    doc.destroy()
  })

  it("constructs a model whose required value comes from a theme variant", () => {
    const model = RequiredThemeModel.create()
    const doc = new Document({roots: [model]})
    doc.theme = new DocumentTheme({
      variants: {
        light: {attrs: {RequiredThemeModel: {line_color: "light"}}},
        dark: {attrs: {RequiredThemeModel: {line_color: "dark"}}},
      },
    })
    doc.config.color_scheme = "dark"
    const copy = Document.from_json(doc.to_json(), {resolver: new ModelResolver(default_resolver, [RequiredThemeModel])})
    const copied_model = copy.roots()[0] as RequiredThemeModel
    expect(copied_model.line_color).to.be.equal("dark")
    expect(copied_model.properties.line_color.dirty).to.be.false
    copy.config.color_scheme = "light"
    expect(copied_model.line_color).to.be.equal("light")
  })

  it("constructs a required themed value when a server patch adds a root", () => {
    const doc = new Document({resolver: new ModelResolver(default_resolver, [RequiredThemeModel])})
    doc.config.color_scheme = "dark"
    doc.apply_json_patch({
      events: [
        {kind: "ThemeChanged", theme: {variants: {dark: {attrs: {RequiredThemeModel: {line_color: "dark"}}}}}},
        {kind: "RootAdded", model: {$type: "RequiredThemeModel", $id: "required-theme-root"}},
      ],
    })
    expect((doc.roots()[0] as RequiredThemeModel).line_color).to.be.equal("dark")
  })

  it("applies server theme patches without freezing themed values", () => {
    const plot = Figure.create()
    const doc = new Document({roots: [plot]})
    doc.config.color_scheme = "dark"
    doc.apply_json_patch({
      events: [
        {kind: "ThemeChanged", theme: {variants: {dark: {attrs: {Plot: {background_fill_color: "#111111"}}}}}},
        {kind: "ModelChanged", model: plot.ref(), attr: "background_fill_color", new: "#ffffff", themed: true},
      ],
    })
    expect(plot.background_fill_color).to.be.equal("#111111")
    expect(plot.properties.background_fill_color.dirty).to.be.false
  })

  it("synchronizes a client theme change as a document patch", () => {
    const plot = Figure.create()
    const doc = new Document({roots: [plot]})
    const peer = Document.from_json(doc.to_json())
    const events: ev.DocumentChangedEvent[] = []
    doc.on_change((event) => {
      if (event instanceof ev.DocumentChangedEvent) {
        events.push(event)
      }
    })
    doc.theme = new DocumentTheme({variants: {dark: {attrs: {Plot: {background_fill_color: "#112233"}}}}})
    expect(events.length).to.be.equal(1)
    expect(events[0]).to.be.instanceof(ev.ThemeChangedEvent)
    peer.apply_json_patch(doc.create_json_patch(events))
    peer.config.color_scheme = "dark"
    expect((peer.roots()[0] as Figure).background_fill_color).to.be.equal("#112233")
  })

  it("has working add_root", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    d.add_root(AnotherModel.create())
    expect(d.roots().length).to.be.equal(1)
  })

  it("manages noting interactivity periods", () => {
    const d = new Document()
    expect((d as any)._interactive_plot).to.be.null
    expect((d as any)._interactive_timestamp).to.be.null
    expect(d.interactive_duration()).to.be.equal(-1)

    const m1 = SomeModel.create()
    const m2 = AnotherModel.create()

    d.interactive_start(m1)  // first stub value 10
    expect((d as any)._interactive_plot.id).to.be.equal(m1.id)
    expect((d as any)._interactive_timestamp).to.be.equal(10)
    expect(d.interactive_duration()).to.be.equal(2) // second stub value 12

    d.interactive_start(m2)  // third stub value 15
    expect((d as any)._interactive_plot.id).to.be.equal(m1.id)
    expect((d as any)._interactive_timestamp).to.be.equal(15)
    expect(d.interactive_duration()).to.be.equal(3) // second stub value 18

    d.interactive_stop()
    expect((d as any)._interactive_plot).to.be.null
    expect((d as any)._interactive_timestamp).to.be.null
    expect(d.interactive_duration()).to.be.equal(-1)
  })

  it("has working set_title", () => {
    const d = new Document()
    expect(d.title()).to.be.equal("Bokeh Application")
    d.set_title("Foo")
    expect(d.title()).to.be.equal("Foo")
  })

  it("tracks all_models", () => {
    const d = new Document({recompute_timeout: NaN})
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)
    const m = SomeModel.create()
    const m2 = AnotherModel.create()
    m.child = m2
    expect(m.child).to.be.equal(m2)
    d.add_root(m)
    expect(d.roots().length).to.be.equal(1)
    expect(d.all_models.size).to.be.equal(4)

    m.child = null
    expect(d.all_models.size).to.be.equal(3)
    m.child = m2
    expect(d.all_models.size).to.be.equal(4)
    d.remove_root(m)
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)
  })

  it("tracks all_models with list property", () => {
    const d = new Document({recompute_timeout: NaN})
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)
    const m = SomeModelWithChildren.create()
    const m2 = AnotherModel.create()
    m.children = [m2]
    expect(m.children).to.be.equal([ m2 ])
    // check that we get the right all_models on initial add_root
    d.add_root(m)
    expect(d.roots().length).to.be.equal(1)
    expect(d.all_models.size).to.be.equal(4)

    // check that removing children list drops the models beneath it
    m.children = []
    expect(d.all_models.size).to.be.equal(3)

    // check that adding children back re-adds the models
    m.children = [m2]
    expect(d.all_models.size).to.be.equal(4)

    // check that removing root removes the models
    d.remove_root(m)
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)
  })

  it("tracks shared models nested in column data across replacements", () => {
    const source = ColumnDataSource.create({data: {values: [[1, 2, 3]]}})
    const model = AnotherModel.create()
    const doc = new Document({roots: [source]})
    let restored: Document | undefined
    try {
      source.data = {values: [[1, model, model]]}
      expect(model.document).to.be.identical(doc)
      expect(doc.get_model_by_id(model.id)).to.be.identical(model)

      restored = Document.from_json(doc.to_static_json())
      const [copy] = restored.roots()
      expect_instanceof(copy, ColumnDataSource)
      const [row] = copy.get_array<unknown[]>("values")
      expect_instanceof(row[1], AnotherModel)
      expect(row[2]).to.be.identical(row[1])

      doc.freeze_all_models(() => {
        source.data = {values: [[1, 2, 3]]}
      })
      expect(model.document).to.be.null
      expect(doc.get_model_by_id(model.id)).to.be.null
    } finally {
      restored?.destroy()
      doc.destroy()
    }
  })

  it("prunes all_models within recompute_timeout when updated continuously", () => {
    const clock = sinon.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]})
    try {
      const d = new Document({recompute_timeout: 1000})
      const m = SomeModelWithChildren.create()
      d.add_root(m)
      expect(d.all_models.size).to.be.equal(3)

      // Each update makes the previous child unreachable. Updating more often
      // than recompute_timeout must not defer pruning indefinitely.
      const first_child = AnotherModel.create()
      m.children = [first_child]
      clock.tick(500)
      for (let i = 0; i < 9; i++) {
        m.children = [AnotherModel.create()]
        clock.tick(500)
      }

      expect(d.all_models.size).to.be.equal(4)
      expect(first_child.document).to.be.null
    } finally {
      clock.restore()
    }
  })

  it("tracks all_models with list property where list elements have a child", () => {
    const d = new Document({recompute_timeout: NaN})
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)
    const m = SomeModelWithChildren.create()
    const m3 = AnotherModel.create()
    const m2 = SomeModel.create({child: m3})
    m.children = [m2]
    expect(m.children).to.be.equal([m2])

    // check that we get the right all_models on initial add_root
    d.add_root(m)
    expect(d.roots().length).to.be.equal(1)
    expect(d.all_models.size).to.be.equal(5)

    // check that removing children list drops the models beneath it
    m.children = []
    expect(d.all_models.size).to.be.equal(3)

    // check that adding children back re-adds the models
    m.children = [m2]
    expect(d.all_models.size).to.be.equal(5)

    // check that removing root removes the models
    d.remove_root(m)
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)
  })

  it("lets us get_model_by_id", () => {
    const d = new Document()
    const m = SomeModel.create()
    const m2 = AnotherModel.create()
    m.child = m2
    d.add_root(m)
    expect(d.get_model_by_id(m.id)).to.be.equal(m)
    expect(d.get_model_by_id(m2.id)).to.be.equal(m2)
    expect(d.get_model_by_id("invalidid")).to.be.null
  })

  it("lets us get_model_by_name", () => {
    const d = new Document()
    const m0 = SomeModel.create({name: "foo"})
    const m1 = AnotherModel.create({name: "bar"})
    m0.child = m1
    d.add_root(m0)
    expect_not_null(m0.name)
    expect_not_null(m1.name)
    expect(d.get_model_by_name(m0.name)).to.be.equal(m0)
    expect(d.get_model_by_name(m1.name)).to.be.equal(m1)
    expect(d.get_model_by_name("invalidid")).to.be.null
  })

  it("lets us get_model_by_name after changing name", () => {
    const d = new Document()
    const m = SomeModel.create({name: "foo"})
    d.add_root(m)
    expect(d.get_model_by_name("foo")).to.be.equal(m)
    expect(d.get_model_by_name("bar")).to.be.null
    m.name = "bar"
    expect(d.get_model_by_name("foo")).to.be.null
    expect(d.get_model_by_name("bar")).to.be.equal(m)
  })

  it("throws on get_model_by_name with duplicate name", () => {
    const d = new Document()
    const m = SomeModel.create({name: "foo"})
    const m2 = AnotherModel.create({name: "foo"})
    d.add_root(m)
    d.add_root(m2)
    expect(() => d.get_model_by_name("foo")).to.throw(Error, /Multiple models/)
  })

  it("can have all_models with multiple references", () => {
    const d = new Document({recompute_timeout: NaN})
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)

    const root1 = SomeModel.create()
    const root2 = SomeModel.create()
    const child1 = AnotherModel.create()
    root1.child = child1
    root2.child = child1
    d.add_root(root1)
    d.add_root(root2)
    expect(d.roots().length).to.be.equal(2)
    expect(d.all_models.size).to.be.equal(5)

    root1.child = null
    expect(d.all_models.size).to.be.equal(5)

    root2.child = null
    expect(d.all_models.size).to.be.equal(4)

    root1.child = child1
    expect(d.all_models.size).to.be.equal(5)

    root2.child = child1
    expect(d.all_models.size).to.be.equal(5)

    d.remove_root(root1)
    expect(d.all_models.size).to.be.equal(4)

    d.remove_root(root2)
    expect(d.all_models.size).to.be.equal(2)
  })

  it("can have all_models with cycles", () => {
    const d = new Document({recompute_timeout: NaN})
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)

    const root1 = SomeModel.create()
    const root2 = SomeModel.create()
    const child1 = SomeModel.create()
    root1.child = child1
    root2.child = child1
    child1.child = root1
    d.add_root(root1)
    d.add_root(root2)
    expect(d.roots().length).to.be.equal(2)
    expect(d.all_models.size).to.be.equal(5)

    root1.child = null
    expect(d.all_models.size).to.be.equal(5)

    root2.child = null
    expect(d.all_models.size).to.be.equal(4)

    root1.child = child1
    expect(d.all_models.size).to.be.equal(5)
  })

  it("can have all_models with cycles through lists", () => {
    const d = new Document({recompute_timeout: NaN})
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)

    const root1 = SomeModelWithChildren.create()
    const root2 = SomeModelWithChildren.create()
    const child1 = SomeModelWithChildren.create()
    root1.children = [child1]
    root2.children = [child1]
    child1.children = [root1]
    d.add_root(root1)
    d.add_root(root2)
    expect(d.roots().length).to.be.equal(2)
    expect(d.all_models.size).to.be.equal(5)

    root1.children = []
    expect(d.all_models.size).to.be.equal(5)

    root2.children = []
    expect(d.all_models.size).to.be.equal(4)

    root1.children = [child1]
    expect(d.all_models.size).to.be.equal(5)
  })

  it("can notify on ready", () => {
    const doc = new Document()

    let signals = 0
    doc.idle.connect(() => signals += 1)

    const events: ev.DocumentEvent[] = []
    doc.on_change((event) => events.push(event))

    const root = SomeModelWithChildren.create()
    doc.add_root(root)
    doc.notify_idle(root)

    expect(signals).to.be.equal(1)
    expect(events).to.be.equal([
      new ev.RootAddedEvent(doc, root),
      new ev.MessageSentEvent(doc, "bokeh_event", new DocumentReady()),
    ])
  })

  it("can notify on changes", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)

    const m = AnotherModel.create()

    d.add_root(m)
    expect(d.roots().length).to.be.equal(1)
    expect(m.bar).to.be.equal(1)

    const events: ev.DocumentEvent[] = []
    d.on_change((event) => events.push(event))

    m.bar = 42
    expect(events.length).to.be.equal(1)
    expect(events[0]).to.be.instanceof(ev.ModelChangedEvent)
    const event = events[0] as ev.ModelChangedEvent
    expect(event.document).to.be.equal(d)
    expect(event.model).to.be.equal(m)
    expect(event.attr).to.be.equal("bar")
    expect(event.value).to.be.equal(42)
  })

  it("notifies only on actual changes", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)

    const m = AnotherModel.create()

    d.add_root(m)
    expect(d.roots().length).to.be.equal(1)

    const events: ev.DocumentEvent[] = []
    d.on_change((event) => events.push(event))

    expect(m.bar).to.be.equal(1)
    m.bar = 1
    expect(events.length).to.be.equal(0)
  })

  it("can notify on changes in batches", () => {
    const d = new Document()
    const m = SomeModel.create()
    d.add_root(m)

    const events0: ev.DocumentEvent[] = []
    const events1: ev.DocumentChangedEvent[] = []

    d.on_change((event) => events0.push(event), true)
    d.on_change((event) => events1.push(event), false)

    m.setv({foo: 3, child: SomeModel.create()})

    expect(events0.length).to.be.equal(1)
    expect(events1.length).to.be.equal(2)

    const [batch] = events0
    expect_instanceof(batch, ev.DocumentEventBatch)
    expect(batch.events.length).to.be.equal(2)
  })

  it("can remove notification changes", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)

    const m = AnotherModel.create()

    d.add_root(m)
    expect(d.roots().length).to.be.equal(1)
    expect(m.bar).to.be.equal(1)

    const events: ev.DocumentEvent[] = []
    const listener = (event: ev.DocumentEvent) => events.push(event)
    d.on_change(listener)

    m.bar = 42

    expect(events.length).to.be.equal(1)
    expect(events[0]).to.be.instanceof(ev.ModelChangedEvent)
    const event0 = events[0] as ev.ModelChangedEvent
    expect(event0.value).to.be.equal(42)

    d.remove_on_change(listener)
    m.bar = 43

    expect(events.length).to.be.equal(1)
  })

  it("should notify on roots change", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)

    const events: ev.DocumentEvent[] = []
    d.on_change((event) => events.push(event))

    const m = AnotherModel.create({bar: 1})
    d.add_root(m)
    expect(d.roots().length).to.be.equal(1)
    expect(events.length).to.be.equal(1)
    expect(events[0]).to.be.instanceof(ev.RootAddedEvent)
    const event0 = events[0] as ev.RootAddedEvent
    expect(event0.model).to.be.equal(m)

    const m2 = AnotherModel.create({bar: 2})
    d.add_root(m2)
    expect(d.roots().length).to.be.equal(2)
    expect(events.length).to.be.equal(2)
    expect(events[1]).to.be.instanceof(ev.RootAddedEvent)
    const event1 = events[1] as ev.RootAddedEvent
    expect(event1.model).to.be.equal(m2)

    d.remove_root(m)
    expect(d.roots().length).to.be.equal(1)
    expect(events.length).to.be.equal(3)
    expect(events[2]).to.be.instanceof(ev.RootRemovedEvent)
    const event2 = events[2] as ev.RootRemovedEvent
    expect(event2.model).to.be.equal(m)

    d.remove_root(m2)
    expect(d.roots().length).to.be.equal(0)
    expect(events.length).to.be.equal(4)
    expect(events[3]).to.be.instanceof(ev.RootRemovedEvent)
    const event3 = events[3] as ev.RootRemovedEvent
    expect(event3.model).to.be.equal(m2)
  })

  it("should notify on title change", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    expect(d.title()).to.be.equal(DEFAULT_TITLE)

    const events: ev.DocumentEvent[] = []
    d.on_change((event) => events.push(event))

    d.set_title("Foo")
    expect(d.title()).to.be.equal("Foo")
    expect(events.length).to.be.equal(1)
    expect(events[0]).to.be.instanceof(ev.TitleChangedEvent)
    const event = events[0] as ev.TitleChangedEvent
    expect(event.document).to.be.equal(d)
    expect(event.title).to.be.equal("Foo")
  })

  it("can clear", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    expect(d.title()).to.be.equal(DEFAULT_TITLE)
    d.add_root(AnotherModel.create())
    d.add_root(AnotherModel.create())
    d.set_title("Foo")
    expect(d.roots().length).to.be.equal(2)
    expect(d.title()).to.be.equal("Foo")
    d.clear()
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(0)
    // does not reset title
    expect(d.title()).to.be.equal("Foo")
  })

  it("throws on destructive move of itself", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    expect(d.title()).to.be.equal(DEFAULT_TITLE)
    d.add_root(AnotherModel.create())
    d.add_root(AnotherModel.create())
    d.set_title("Foo")
    expect(d.roots().length).to.be.equal(2)
    expect(d.title()).to.be.equal("Foo")
    expect(() => d.destructively_move(d)).to.throw(Error, "Attempted to overwrite a document with itself")
  })

  it("can destructively move", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    expect(d.title()).to.be.equal(DEFAULT_TITLE)
    d.add_root(AnotherModel.create())
    d.add_root(AnotherModel.create())
    d.set_title("Foo")
    expect(d.roots().length).to.be.equal(2)
    expect(d.title()).to.be.equal("Foo")

    const d2 = new Document()
    expect(d2.roots().length).to.be.equal(0)
    expect(d2.title()).to.be.equal(DEFAULT_TITLE)
    d2.add_root(SomeModel.create())
    d2.set_title("Bar")
    expect(d2.roots().length).to.be.equal(1)
    expect(d2.title()).to.be.equal("Bar")

    d2.destructively_move(d)
    expect(d.roots().length).to.be.equal(1)
    expect(d.roots()[0]).to.be.instanceof(SomeModel)
    const root0 = d.roots()[0] as SomeModel
    expect(root0.foo).to.be.equal(2)
    expect(d.title()).to.be.equal("Bar")

    expect(d2.roots().length).to.be.equal(0)
  })

  it("checks for versions matching", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    const root1 = SomeModel.create()
    d.add_root(root1)
    expect(d.roots().length).to.be.equal(1)
    d.set_title("Foo")

    const original = logging.set_log_level("warn")
    try {
      const json = d.to_json_string()
      const parsed = JSON.parse(json)
      parsed.version = js_version.replace(/-dev\./, ".dev").replace(/-rc\./, "rc")
      const out0 = trap(() => Document.from_json_string(JSON.stringify(parsed)))
      expect(out0.warn).to.be.equal("")

      parsed.version = "0.0.1"
      const out1 = trap(() => Document.from_json_string(JSON.stringify(parsed)))
      expect(out1.warn).to.be.equal(`[bokeh ${js_version}] Bokeh/BokehJS version mismatch: new document using Bokeh ${parsed.version} and BokehJS ${js_version}\n`)

      const py_version = js_version.replace(/-.*/, "")
      parsed.version = `${py_version}rc123`
      const out2 = trap(() => Document.from_json_string(JSON.stringify(parsed)))
      expect(out2.warn).to.be.equal(`[bokeh ${js_version}] Bokeh/BokehJS version mismatch: new document using Bokeh ${parsed.version} and BokehJS ${js_version}\n`)

      parsed.version = `${py_version}.dev123`
      const out3 = trap(() => Document.from_json_string(JSON.stringify(parsed)))
      expect(out3.warn).to.be.equal(`[bokeh ${js_version}] Bokeh/BokehJS version mismatch: new document using Bokeh ${parsed.version} and BokehJS ${js_version}\n`)

      parsed.version = `${py_version}rc123+4.ffaa11dd`
      const out4 = trap(() => Document.from_json_string(JSON.stringify(parsed)))
      expect(out4.warn).to.be.equal(`[bokeh ${js_version}] Bokeh/BokehJS version mismatch: new document using Bokeh ${parsed.version} and BokehJS ${js_version}\n`)

      parsed.version = `${py_version}.dev123+4.ffaa11dd`
      const out5 = trap(() => Document.from_json_string(JSON.stringify(parsed)))
      expect(out5.warn).to.be.equal(`[bokeh ${js_version}] Bokeh/BokehJS version mismatch: new document using Bokeh ${parsed.version} and BokehJS ${js_version}\n`)
    } finally {
      logging.set_log_level(original)
    }
  })

  it("can serialize with one model in it", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    const root1 = SomeModel.create()
    d.add_root(root1)
    expect(d.roots().length).to.be.equal(1)
    d.set_title("Foo")

    const json = d.to_json_string()
    const parsed = JSON.parse(json)
    expect("$id" in parsed.roots[0]).to.be.true
    parsed.version = js_version
    const copy = Document.from_json_string(JSON.stringify(parsed))

    expect(copy.roots().length).to.be.equal(1)
    expect(copy.roots()[0]).to.be.instanceof(SomeModel)
    expect(copy.title()).to.be.equal("Foo")
  })

  it("keeps arrays inline for JSON strings and sends them separately for binary snapshots", () => {
    const doc = new Document()
    const values = new Float64NDArray([1.25, -2.5, 3.75])
    doc.add_root(ColumnDataSource.create({data: {values}}))

    const copy = Document.from_json_string(doc.to_json_string())
    const [source] = copy.roots()
    expect_instanceof(source, ColumnDataSource)
    expect(source.data.values).to.be.equal(values)

    const message = Message.create("RECONSTRUCT-DOC", {doc: doc.to_json(true, true)})
    const original = values.buffer.slice(0)
    values[0] = 99
    const frames: unknown[] = []
    message.send({send(frame) { frames.push(frame) }})
    expect(frames.length).to.be.equal(2)
    expect(frames[1]).to.be.equal(original)
  })

  it("captures only the visible elements of a typed array view", () => {
    const doc = new Document()
    const backing = new Float64Array([101, 1, 2, 102])
    doc.add_root(ColumnDataSource.create({data: {x: backing.subarray(1, 3)}}))

    const message = Message.create("RECONSTRUCT-DOC", {doc: doc.to_json(true, true)})
    backing[1] = 99
    const frames: unknown[] = []
    message.send({send(frame) { frames.push(frame) }})
    expect([...new Float64Array(frames[1] as ArrayBuffer)]).to.be.equal([1, 2])
  })

  it("can replace from JSON with binary buffers", () => {
    const doc = new Document()
    doc.add_root(AnotherModel.create())

    const buffer_id = unique_id()
    const values = new Float64Array([1.25, -2.5, 3.75])
    const json: DocJson = {
      version: js_version,
      title: "binary replacement",
      roots: [{
        $type: "ColumnDataSource",
        $id: unique_id(),
        data: {
          type: "map",
          entries: [["values", {
            type: "ndarray",
            array: {type: "bytes", data: {id: buffer_id}},
            order: BYTE_ORDER,
            dtype: "float64",
            shape: [values.length],
          }]],
        },
      }],
    }

    doc.replace_with_json(json, new Map([[buffer_id, values.buffer]]))

    expect(doc.title()).to.be.equal("binary replacement")
    expect(doc.roots().length).to.be.equal(1)
    const [root] = doc.roots()
    expect_instanceof(root, ColumnDataSource)
    expect(root.data.values).to.be.instanceof(Float64NDArray)
    expect(root.data.values).to.be.equal(values)
  })

  it("can serialize with minimal model IDs", () => {
    const d = new Document()
    const root = SomeModel.create({foo: 10})
    d.add_root(root)

    const json = d._to_json(false, "minimal")
    expect("$id" in json.config!).to.be.false
    expect("$id" in json.roots[0]).to.be.false

    const copy = Document.from_json(json)
    expect(copy.roots().length).to.be.equal(1)
    expect(copy.roots()[0]).to.be.instanceof(SomeModel)
    const copy_root = copy.roots()[0] as SomeModel
    expect(copy_root.foo).to.be.equal(10)
  })

  it("preserves shared identity with minimal model IDs", () => {
    const d = new Document()
    const shared = SomeModel.create({foo: 10})
    const root0 = SomeModel.create({foo: 20, child: shared})
    const root1 = SomeModel.create({foo: 30, child: shared})
    d.add_root(root0)
    d.add_root(root1)

    const json = d._to_json(false, "minimal")
    expect("$id" in json.roots[0]).to.be.false
    expect("$id" in json.roots[1]).to.be.false
    expect((json.roots[0] as any).child).to.be.equal({$type: "SomeModel", $id: shared.id, foo: 10})
    expect((json.roots[1] as any).child).to.be.equal({$ref: shared.id})

    const copy = Document.from_json(json)
    const copy_root0 = copy.roots()[0] as SomeModel
    const copy_root1 = copy.roots()[1] as SomeModel
    expect(copy_root0.child).to.be.equal(copy_root1.child)
  })

  it("omits minimal IDs for ancestors of cycles", () => {
    const d = new Document()
    const child0 = SomeModel.create({foo: 10})
    const child1 = SomeModel.create({foo: 20, child: child0})
    child0.child = child1
    const root = SomeModel.create({foo: 30, child: child0})
    d.add_root(root)

    const json = d._to_json(false, "minimal")
    expect("$id" in json.roots[0]).to.be.false
    const child0_rep: any = (json.roots[0] as any).child
    expect(child0_rep.$id).to.be.equal(child0.id)
    expect(child0_rep.child.$id).to.be.equal(child1.id)
    expect(child0_rep.child.child).to.be.equal({$ref: child0.id})
  })

  it("can serialize excluding defaults", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    const root1 = SomeModel.create()
    root1.name = "foo"
    d.add_root(root1)
    expect(d.roots().length).to.be.equal(1)

    const json = d.to_json_string(false)
    const parsed = JSON.parse(json)
    parsed.version = js_version
    const copy = Document.from_json_string(JSON.stringify(parsed))

    expect(copy.roots().length).to.be.equal(1)
    const model0 = copy.roots()[0]
    expect(model0).to.be.instanceof(SomeModel)
    expect_instanceof(model0, SomeModel)
    expect(model0.name).to.be.equal("foo")

    // be sure defaults were NOT included
    const attrs0 = parsed.roots[0]
    expect("tags" in attrs0).to.be.false
    expect("foo" in attrs0).to.be.false
    expect("child" in attrs0).to.be.false
    // this should be included, non-default
    expect("name" in attrs0).to.be.true

    // double-check different results if we do include_defaults
    const parsed_with_defaults = JSON.parse(d.to_json_string(true))
    const attrs1 = parsed_with_defaults.roots[0]
    //expect('tags' in attrs1).to.be.true
    expect("foo" in attrs1).to.be.true
    expect("child" in attrs1).to.be.true
    expect("name" in attrs1).to.be.true
  })

  // TODO copy the following tests from test_document.py here
  // TODO(havocp) test_serialization_more_models

  it("can patch an integer property", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)

    const root1 = SomeModel.create({foo: 42})
    const root2 = SomeModel.create({foo: 43})
    const child1 = SomeModel.create({foo: 44})
    root1.child = child1
    root2.child = child1
    d.add_root(root1)
    d.add_root(root2)
    expect(d.roots().length).to.be.equal(2)

    const event1 = new ev.ModelChangedEvent(d, root1, "foo", 57)
    const patch1 = d.create_json_patch([event1])
    d.apply_json_patch(patch1)

    expect(root1.foo).to.be.equal(57)

    const event2 = new ev.ModelChangedEvent(d, child1, "foo", 67)
    const patch2 = d.create_json_patch([event2])
    d.apply_json_patch(patch2)

    expect(child1.foo).to.be.equal(67)
  })

  it("can patch a reference property", () => {
    const d = new Document({recompute_timeout: NaN})
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)

    const root1 = SomeModel.create({foo: 42})
    const root2 = SomeModel.create({foo: 43})
    const child1 = SomeModel.create({foo: 44})
    const child2 = SomeModel.create({foo: 45})
    const child3 = SomeModel.create({foo: 46, child: child2})
    root1.child = child1
    root2.child = child1
    d.add_root(root1)
    d.add_root(root2)
    expect(d.roots().length).to.be.equal(2)

    // Can't simply d.all_models.has(child), because though
    // model identity is preserved, object identity is not.
    const ids = (models: Set<HasProps>) => new Set([...models].map((m) => m.id))

    expect(ids(d.all_models).has(child1.id)).to.be.true
    expect(ids(d.all_models).has(child2.id)).to.be.false
    expect(ids(d.all_models).has(child2.id)).to.be.false

    const event1 = new ev.ModelChangedEvent(d, root1, "child", child3)
    const patch1 = d.create_json_patch([event1])
    d.apply_json_patch(patch1)

    expect(root1.child.id).to.be.equal(child3.id)
    expect_instanceof(root1.child, SomeModel)
    const root1_child0 = root1.child
    expect(root1_child0.child?.id).to.be.equal(child2.id)
    expect(ids(d.all_models).has(child1.id)).to.be.true
    expect(ids(d.all_models).has(child2.id)).to.be.true
    expect(ids(d.all_models).has(child3.id)).to.be.true

    // put it back how it was before
    const event2 = new ev.ModelChangedEvent(d, root1, "child", child1)
    const patch2 = d.create_json_patch([event2])
    d.apply_json_patch(patch2)

    expect(root1.child.id).to.be.equal(child1.id)
    expect_instanceof(root1.child, SomeModel)
    const root1_child1 = root1.child
    expect(root1_child1.child).to.be.null
    expect(ids(d.all_models).has(child1.id)).to.be.true
    expect(ids(d.all_models).has(child2.id)).to.be.false
    expect(ids(d.all_models).has(child3.id)).to.be.false
  })

  it("can patch two properties at once", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)

    const root1 = SomeModel.create({foo: 42})
    const child1 = SomeModel.create({foo: 43})
    root1.child = child1
    d.add_root(root1)
    expect(d.roots().length).to.be.equal(1)

    const child2 = SomeModel.create({foo: 44})

    const event1 = new ev.ModelChangedEvent(d, root1, "foo", 57)
    const event2 = new ev.ModelChangedEvent(d, root1, "child", child2)
    const patch1 = d.create_json_patch([event1, event2])
    d.apply_json_patch(patch1)

    expect(root1.foo).to.be.equal(57)
    expect(root1.child).to.be.instanceof(SomeModel)
    const root1_child0 = root1.child as SomeModel
    expect(root1_child0.foo).to.be.equal(44)
  })

  it("sets proper document on models added during patching", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)

    const root1 = SomeModel.create({foo: 42})
    const child1 = SomeModel.create({foo: 44})
    d.add_root(root1)
    expect(d.roots().length).to.be.equal(1)

    // can't create copy of doc here like other test. Testing explicitly that
    // doc attach happens when *not* creating a new document (i.e only patching)
    // Testing only for/against null .document is not the strongest test but it
    // should suffice.

    expect(root1.document?.roots().length).to.be.equal(1)
    expect(root1.child).to.be.null

    const event1 = new ev.ModelChangedEvent(d, root1, "child", child1)
    const patch1 = d.create_json_patch([event1])
    d.apply_json_patch(patch1)

    expect(root1.document?.roots().length).to.be.equal(1)
    expect(root1.child?.document?.roots().length).to.be.equal(1)
  })

  it("sets proper document on models added during construction", () => {
    const d = new Document()
    expect(d.roots().length).to.be.equal(0)
    expect(d.all_models.size).to.be.equal(2)

    const root1 = ModelWithConstructTimeChanges.create()
    // change it so it doesn't match what initialize() does
    root1.foo = 3
    root1.child = null
    d.add_root(root1)

    const json = d.to_json_string()
    const parsed = JSON.parse(json)
    parsed.version = js_version
    const copy = Document.from_json_string(JSON.stringify(parsed))

    const root1_copy = copy.get_model_by_id(root1.id) as ModelWithConstructTimeChanges

    expect(root1.foo).to.be.equal(3)
    expect(root1.child).to.be.null

    // when unpacking the copy, initialize() was supposed to overwrite
    // what we unpacked.
    expect(root1_copy.foo).to.be.equal(4)
    expect(root1_copy.child).to.be.instanceof(AnotherModel)
    expect(root1_copy.document).to.be.equal(copy)
    expect(root1_copy.child?.document).to.be.equal(copy)
  })

  it("can detect changes during model initialization", () => {
    const doc_json = {
      version: js_version,
      title: "Bokeh Application",
      roots: [{
        $type: "ModelWithConstructTimeChanges",
        $id: "j0",
        foo: 3,
      }],
    }

    const events: ev.DocumentEvent[] = []
    const doc = Document.from_json(doc_json, {events})

    expect(doc.roots().length).to.be.equal(1)
    expect(events.length).to.be.equal(2)

    const [root0] = doc.roots()
    expect_instanceof(root0, ModelWithConstructTimeChanges)
    expect(root0.foo).to.be.equal(4)
    expect(root0.child).to.be.instanceof(AnotherModel)
  })

  it("destroys a partially deserialized document when a later root fails", () => {
    const documents_before = documents.length
    const doc_json = {
      version: js_version,
      roots: [
        {$type: "SomeModel", $id: "valid"},
        {$type: "MissingModel", $id: "invalid"},
      ],
    }

    expect(() => Document.from_json(doc_json)).to.throw(Error, /could not resolve type 'MissingModel'/)
    expect(documents.length).to.be.equal(documents_before)
  })

  it("computes minimal patch for objects referencing known objects", () => {
    const events: ev.DocumentChangedEvent[] = []

    const doc = new Document()
    doc.on_change((event) => events.push(event))

    expect(doc.roots().length).to.be.equal(0)
    expect(doc.all_models.size).to.be.equal(2)

    const child = SomeModel.create()
    const root = SomeModel.create({child})
    doc.add_root(root)

    const patch0 = doc.create_json_patch(events)
    expect(patch0).to.be.equal({
      events: [{
        kind: "RootAdded",
        model: {
          $type: "SomeModel",
          $id: root.id,
          child: {
            $type: "SomeModel",
            $id: child.id,
          },
        },
      }],
    })

    const obj = SomeModel.create({foo: 11})
    const event = new ev.MessageSentEvent(doc, "ping", {model: root, companion_model: obj})
    const patch1 = doc.create_json_patch([event])

    expect(patch1).to.be.equal({
      events: [{
        kind: "MessageSent",
        msg_type: "ping",
        msg_data: {
          type: "map",
          entries: [
            ["model", {id: root.id}],
            ["companion_model", {
              $type: "SomeModel",
              $id: obj.id,
              foo: 11,
            }],
          ],
        },
      }],
    })
  })

  describe("doesn't boomerang events", () => {
    it("when adding a new root", () => {
      const doc = new Document()

      const events: ev.DocumentEvent[] = []
      doc.on_change((event) => events.push(event))

      const model0 = SomeModel.create({foo: 127})
      const event = new ev.RootAddedEvent(doc, model0)
      const patch = doc.create_json_patch([event])
      doc.apply_json_patch(patch)

      expect(events.filter((e) => e.sync).length).to.be.equal(0)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(doc.roots().length).to.be.equal(1)

      const model1 = SomeModel.create({foo: 128})
      doc.add_root(model1)

      expect(events.filter((e) => e.sync).length).to.be.equal(1)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(doc.roots().length).to.be.equal(2)
    })

    it("when removing a root", () => {
      const doc = new Document()

      const model0 = SomeModel.create({foo: 127})
      const model1 = SomeModel.create({foo: 128})
      doc.add_root(model0)
      doc.add_root(model1)
      expect(doc.roots().length).to.be.equal(2)

      const events: ev.DocumentEvent[] = []
      doc.on_change((event) => events.push(event))

      const event = new ev.RootRemovedEvent(doc, model0)
      const patch = doc.create_json_patch([event])
      doc.apply_json_patch(patch)

      expect(events.filter((e) => e.sync).length).to.be.equal(0)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(doc.roots().length).to.be.equal(1)

      doc.remove_root(model1)

      expect(events.filter((e) => e.sync).length).to.be.equal(1)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(doc.roots().length).to.be.equal(0)
    })

    it("when changing a title", () => {
      const doc = new Document()

      const events: ev.DocumentEvent[] = []
      doc.on_change((event) => events.push(event))

      expect(doc.title()).to.be.equal(DEFAULT_TITLE)

      const event = new ev.TitleChangedEvent(doc, "some title")
      const patch = doc.create_json_patch([event])
      doc.apply_json_patch(patch)

      expect(events.filter((e) => e.sync).length).to.be.equal(0)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(doc.title()).to.be.equal("some title")

      doc.set_title("other title")

      expect(events.filter((e) => e.sync).length).to.be.equal(1)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(doc.title()).to.be.equal("other title")
    })

    it("when modifying a model", () => {
      const doc = new Document()

      const model = SomeModel.create({foo: 127})
      doc.add_root(model)

      const events: ev.DocumentEvent[] = []
      doc.on_change((event) => events.push(event))

      expect(doc.title()).to.be.equal(DEFAULT_TITLE)

      const event = new ev.ModelChangedEvent(doc, model, "foo", 128)
      const patch = doc.create_json_patch([event])
      doc.apply_json_patch(patch)

      expect(events.filter((e) => e.sync).length).to.be.equal(0)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(model.foo).to.be.equal(128)

      model.foo = 129

      expect(events.filter((e) => e.sync).length).to.be.equal(1)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(model.foo).to.be.equal(129)
    })

    it("when changing column data", () => {
      const doc = new Document()

      const source = ColumnDataSource.create({data: {col0: [1, 2, 3]}})
      doc.add_root(source)

      const events: ev.DocumentEvent[] = []
      doc.on_change((event) => events.push(event))

      const event = new ev.ColumnDataChangedEvent(doc, source, "data", {col1: [4, 5, 6]})
      const patch = doc.create_json_patch([event])
      doc.apply_json_patch(patch)

      expect(events.filter((e) => e.sync).length).to.be.equal(0)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(source.data).to.be.equal({col1: [4, 5, 6]})
    })

    it("when changing selected columns from an object", () => {
      const doc = new Document()
      const source = ColumnDataSource.create({data: {col0: [1, 2, 3], col1: [4, 5, 6]}})
      doc.add_root(source)
      const events: ev.DocumentEvent[] = []
      doc.on_change(event => events.push(event))
      const data = {col1: [7, 8, 9]}
      const event = new ev.ColumnDataChangedEvent(doc, source, "data", data, ["col1"])

      doc.apply_json_patch(doc.create_json_patch([event]))

      expect(source.get_column("col0")).to.be.equal([1, 2, 3])
      expect(source.get_column("col1")).to.be.equal([7, 8, 9])
      expect(events.length).to.be.equal(1)
      expect(events[0].sync).to.be.false
    })

    it("when changing selected columns from a Map", () => {
      const doc = new Document()
      const source = ColumnDataSource.create({data: {col0: [1, 2, 3], col1: [4, 5, 6]}})
      doc.add_root(source)
      const events: ev.DocumentEvent[] = []
      doc.on_change(event => events.push(event))
      const data = new Map([["col1", [7, 8, 9]]])
      const event = new ev.ColumnDataChangedEvent(doc, source, "data", data, ["col1"])

      doc.apply_json_patch(doc.create_json_patch([event]))

      expect(source.get_column("col0")).to.be.equal([1, 2, 3])
      expect(source.get_column("col1")).to.be.equal([7, 8, 9])
      expect(events.length).to.be.equal(1)
      expect(events[0].sync).to.be.false
    })

    it("when applying column events to a property named records on an ordinary model", () => {
      class ColumnModel extends Model {
        static {
          this.define<{records: p.Property<Data | null>}>(({Nullable, Dict, Arrayable, Unknown}) => ({
            records: [ Nullable(Dict(Arrayable(Unknown))), null ],
          }))
        }
      }
      const model = ColumnModel.create()
      const doc = new Document({roots: [model]})
      const events: ev.DocumentEvent[] = []
      doc.on_change(event => events.push(event))
      for (const event of [
        new ev.ColumnDataChangedEvent(doc, model, "records", {v: [2, 3]}),
        new ev.ColumnsStreamedEvent(doc, model, "records", {v: [4]}),
        new ev.ColumnsPatchedEvent(doc, model, "records", {v: [[0, 5]]}),
      ]) {
        doc.apply_json_patch(doc.create_json_patch([event]))
      }
      expect(model.property("records").get_value()).to.be.equal({v: [5, 3, 4]})
      expect(events.length).to.be.equal(3)
      expect(events.every(event => !event.sync)).to.be.true
    })

    it("when streaming to a column", () => {
      const doc = new Document()

      const source = ColumnDataSource.create({data: {col0: [1, 2, 3]}})
      doc.add_root(source)

      const events: ev.DocumentEvent[] = []
      doc.on_change((event) => events.push(event))

      const event = new ev.ColumnsStreamedEvent(doc, source, "data", {col0: [4, 5, 6]})
      const patch = doc.create_json_patch([event])
      doc.apply_json_patch(patch)

      expect(events.filter((e) => e.sync).length).to.be.equal(0)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(source.data).to.be.equal({col0: [1, 2, 3, 4, 5, 6]})

      source.stream({col0: [7, 8, 9]})

      expect(events.filter((e) => e.sync).length).to.be.equal(1)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(source.data).to.be.equal({col0: [1, 2, 3, 4, 5, 6, 7, 8, 9]})
    })

    it("when patching a column", () => {
      const doc = new Document()

      const source = ColumnDataSource.create({data: {col0: [1, 2, 3, 4, 5, 6]}})
      doc.add_root(source)

      const events: ev.DocumentEvent[] = []
      doc.on_change((event) => events.push(event))

      const event = new ev.ColumnsPatchedEvent(doc, source, "data", {col0: [[new Slice({start: 1, stop: 3}), [20, 30]]]})
      const patch = doc.create_json_patch([event])
      doc.apply_json_patch(patch)

      expect(events.filter((e) => e.sync).length).to.be.equal(0)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(source.data).to.be.equal({col0: [1, 20, 30, 4, 5, 6]})

      source.patch({col0: [[new Slice({start: 3, stop: 5}), [40, 50]]]})

      expect(events.filter((e) => e.sync).length).to.be.equal(1)
      expect(events.filter((e) => !e.sync).length).to.be.equal(1)
      expect(source.data).to.be.equal({col0: [1, 20, 30, 40, 50, 6]})
    })
  })

  it("can patch already known references (issue #13611)", () => {
    const child5_id = unique_id()
    const child4 = SomeModel.create({foo: 104})
    const child3 = SomeModel.create({foo: 103})
    const child2 = SomeModel.create({foo: 102, children: [child3, child4]})
    const child1 = SomeModel.create({foo: 101})
    const root = SomeModel.create({foo: 100, children: [child1, child2]})

    const updates = {
      root_foo: 0,
      root_children: 0,
      child1_foo: 0,
      child1_children: 0,
      child2_foo: 0,
      child2_children: 0,
      child3_foo: 0,
      child3_children: 0,
      child4_foo: 0,
      child4_children: 0,
    }

    root.on_change(root.properties.foo, () => updates.root_foo += 1)
    root.on_change(root.properties.children, () => updates.root_children += 1)
    child1.on_change(child1.properties.foo, () => updates.child1_foo += 1)
    child1.on_change(child1.properties.children, () => updates.child1_children += 1)
    child2.on_change(child2.properties.foo, () => updates.child2_foo += 1)
    child2.on_change(child2.properties.children, () => updates.child2_children += 1)
    child3.on_change(child3.properties.foo, () => updates.child3_foo += 1)
    child3.on_change(child3.properties.children, () => updates.child3_children += 1)
    child4.on_change(child4.properties.foo, () => updates.child4_foo += 1)
    child4.on_change(child4.properties.children, () => updates.child4_children += 1)

    const doc = new Document()
    doc.add_root(root)

    expect(doc.all_models).to.be.equal(new Set([root, child1, child2, child3, child4, doc.config, doc.config.notifications!]))

    const patch1: Patch = {
      events: [
        {
          kind: "ModelChanged",
          model: root.ref(),
          attr: "foo",
          new: 200,
        },
        {
          kind: "ModelChanged",
          model: root.ref(),
          attr: "children",
          new: [
            child1.ref(),
            {
              $type: "SomeModel",
              $id: child2.id,
              foo: 202,
              children: [
                {
                  $type: "SomeModel",
                  $id: child3.id,
                  foo: 203,
                  children: [
                    {
                      $type: "SomeModel",
                      $id: child5_id,
                      foo: 205,
                    },
                  ],
                },
                child4.ref(),
              ],
            },
          ],
        },
      ],
    }
    doc.apply_json_patch(patch1)

    expect(root.foo).to.be.equal(200)
    expect(root.children).to.be.equal([child1, child2])

    expect(child1.foo).to.be.equal(101)
    expect(child1.children).to.be.equal([])

    expect(child2.foo).to.be.equal(202)
    expect(child2.children).to.be.equal([child3, child4])

    expect(child3.foo).to.be.equal(203)
    expect(child3.children.length).to.be.equal(1)
    const [child5] = child3.children

    expect(child4.foo).to.be.equal(104)
    expect(child4.children).to.be.equal([])

    expect(child5.id).to.be.equal(child5_id)
    expect(child5.foo).to.be.equal(205)
    expect(child5.children).to.be.equal([])

    expect(updates).to.be.equal({
      root_foo: 1,
      root_children: 0,   // same value
      child1_foo: 0,      // no change
      child1_children: 0, // no change
      child2_foo: 1,
      child2_children: 0, // same value
      child3_foo: 1,
      child3_children: 1,
      child4_foo: 0,      // no change
      child4_children: 0, // no change
    })
  })
})
