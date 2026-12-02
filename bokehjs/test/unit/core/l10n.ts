import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import type {Catalogs} from "@bokehjs/core/l10n"
import {
  Localizer,
  default_localizer,
  locale_chain,
  localizer_of,
  tr,
} from "@bokehjs/core/l10n"
import type {HasProps} from "@bokehjs/core/has_props"
import {build_view} from "@bokehjs/core/build_views"
import {Document} from "@bokehjs/document"
import type {DocumentEvent} from "@bokehjs/document/events"
import {
  Button,
  CheckboxGroup,
  Div,
  Select,
  TextInput,
} from "@bokehjs/models/widgets"
import {CategoricalTickFormatter} from "@bokehjs/models/formatters"
import {Dialog} from "@bokehjs/models/ui/dialog"
import {Span} from "@bokehjs/models/dom"
import {
  Legend,
  Localization,
  Localize,
  Menu,
  MenuItem,
  PanTool,
  SaveTool,
  Title,
} from "@bokehjs/models"

function localized(locale: string, catalogs: Catalogs = {}, ...roots: HasProps[]): Document {
  const doc = new Document()
  doc.config.localization = Localization.create({locale, catalogs})
  for (const root of roots) {
    doc.add_root(root)
  }
  return doc
}

describe("core/l10n module", () => {
  it("should support locale_chain() function", () => {
    expect(locale_chain(["pl-PL"])).to.be.equal(["pl-PL", "pl"])
    expect(locale_chain(["pl-PL", "de", "pl"])).to.be.equal(["pl-PL", "pl", "de"])
  })

  describe("should support Localizer", () => {
    const catalogs = {
      pl: {
        Submit: "Wyślij",
        "my_button.label": "Wyślij formularz",
        "Hello, {name}!": "Cześć, {name}!",
        "{count} points": {one: "{count} punkt", few: "{count} punkty", many: "{count} punktów", other: "{count} punktu"},
      },
      "pl-PL": {
        Submit: "Prześlij",
      },
      de: {
        Cancel: "Abbrechen",
      },
    }

    it("which falls back to message ID", () => {
      const l10n = new Localizer("pl", [], catalogs)
      expect(l10n.translate("Not translated")).to.be.equal("Not translated")
    })

    it("which uses locale chain", () => {
      expect(new Localizer("pl", [], catalogs).translate("Submit")).to.be.equal("Wyślij")
      expect(new Localizer("pl-PL", [], catalogs).translate("Submit")).to.be.equal("Prześlij")
      expect(new Localizer("pl-PL", ["de"], catalogs).translate("Cancel")).to.be.equal("Abbrechen")
    })

    it("which supports scoped keys", () => {
      const l10n = new Localizer("pl", [], catalogs)
      expect(l10n.translate("Submit", {key: "my_button.label"})).to.be.equal("Wyślij formularz")
      expect(l10n.translate("Submit", {key: "other_button.label"})).to.be.equal("Wyślij")
    })

    it("which supports interpolation", () => {
      const l10n = new Localizer("pl", [], catalogs)
      expect(l10n.translate("Hello, {name}!", {args: {name: "Ala"}})).to.be.equal("Cześć, Ala!")
      expect(l10n.translate("Bye, {name}!", {args: {name: "Ala"}})).to.be.equal("Bye, Ala!")
    })

    it("which supports plural forms", () => {
      const l10n = new Localizer("pl", [], catalogs)
      const points = (count: number) => l10n.translate("{count} points", {args: {count}})
      expect(points(1)).to.be.equal("1 punkt")
      expect(points(3)).to.be.equal("3 punkty")
      expect(points(5)).to.be.equal("5 punktów")
      expect(points(22)).to.be.equal("22 punkty")
    })

    it("which supports built-in catalogs", () => {
      const l10n = new Localizer("pl-PL")
      expect(l10n.translate("Pan")).to.be.equal("Przesuwanie")
    })

    it("which prefers user catalogs over built-in catalogs", () => {
      const l10n = new Localizer("pl", [], {pl: {Pan: "Przesuń"}})
      expect(l10n.translate("Pan")).to.be.equal("Przesuń")
    })
  })

  it("should support tr() method", () => {
    const button = Button.create({label: "Submit"})
    const ok = Button.create({label: "Submit", name: "ok"})
    localized("pl", {pl: {Submit: "Wyślij", "ok.label": "OK"}}, button, ok)

    expect(button.tr("Submit")).to.be.equal("Wyślij")
    expect(button.tr(button.properties.label)).to.be.equal("Wyślij")
    expect(button.label).to.be.equal("Submit")
    expect(ok.tr(ok.properties.label)).to.be.equal("OK")

    // nullish values are passed through
    expect(button.tr(null)).to.be.null
    expect(button.tr(undefined)).to.be.undefined
    const nullable: string | null = null
    expect(button.tr(nullable)).to.be.null

    // other non-string values are passed through as well
    expect(button.tr(ok)).to.be.equal(ok)

    // computed values of properties support scoped keys
    expect(ok.tr("Submit", {prop: ok.properties.label})).to.be.equal("OK")
    expect(ok.tr("Submit", {prop: button.properties.label})).to.be.equal("Wyślij")

    // non-string property values are passed through
    const legend = Legend.create({title: null})
    expect(legend.tr(legend.properties.title)).to.be.null

    // property values support interpolation
    const greeting = Button.create({label: "Hello, {name}!"})
    expect(greeting.tr(greeting.properties.label, {args: {name: "Ala"}})).to.be.equal("Hello, Ala!")
  })

  it("should translate tools' internal strings", () => {
    const pan = PanTool.create()
    const pan_x = PanTool.create({dimensions: "width"})
    const move = PanTool.create({description: "Move"})
    const save = SaveTool.create()
    localized("pl", {}, pan, pan_x, move, save)

    expect(pan.tooltip).to.be.equal("Przesuwanie")
    expect(pan_x.tooltip).to.be.equal("Przesuwanie (oś x)")
    expect(move.tooltip).to.be.equal("Move")
    expect(save.tooltip).to.be.equal("Zapisz")
  })

  it("should support Localize transform", () => {
    const catalogs = {pl: {apples: "jabłka", "fruit.pears": "gruszki"}}
    const transform = Localize.create()
    const fruit = Localize.create({context: "fruit"})
    localized("pl", catalogs, transform, fruit)

    expect(transform.v_compute(["apples", "plums", 1])).to.be.equal(["jabłka", "plums", 1])
    expect(fruit.compute("pears")).to.be.equal("gruszki")
  })

  describe("should be per document", () => {
    it("and use the default localizer without a document or localization", () => {
      const detached = PanTool.create()
      const unlocalized = PanTool.create()
      const doc = new Document()
      doc.add_root(unlocalized)
      expect(doc.localizer).to.be.equal(default_localizer)

      // another document being localized doesn't affect any of these
      const pan = PanTool.create()
      localized("pl", {}, pan)
      expect(pan.tooltip).to.be.equal("Przesuwanie")
      expect(detached.tooltip).to.be.equal("Pan")
      expect(unlocalized.tooltip).to.be.equal("Pan")
      expect(localizer_of(detached)).to.be.equal(default_localizer)
      expect(tr(null, "Pan")).to.be.equal("Pan")
    })

    it("and allow documents with different locales", () => {
      const catalogs = {pl: {Sales: "Sprzedaż"}, de: {Sales: "Umsatz"}}
      const pl_title = Title.create({text: "Sales"})
      const de_title = Title.create({text: "Sales"})
      const pl_doc = localized("pl", catalogs, pl_title)
      const de_doc = localized("de", catalogs, de_title)

      expect(pl_title.tr(pl_title.properties.text)).to.be.equal("Sprzedaż")
      expect(de_title.tr(de_title.properties.text)).to.be.equal("Umsatz")

      let pl_changes = 0
      pl_title.properties.text.change.connect(() => pl_changes++)
      let de_changes = 0
      de_title.properties.text.change.connect(() => de_changes++)

      // changing one document's locale refreshes only that document
      const de_localization = de_doc.config.localization
      expect_not_null(de_localization)
      de_localization.locale = "en"
      expect(de_title.tr(de_title.properties.text)).to.be.equal("Sales")
      expect(pl_title.tr(pl_title.properties.text)).to.be.equal("Sprzedaż")
      expect(de_changes).to.be.equal(1)
      expect(pl_changes).to.be.equal(0)
      expect(pl_doc.localizer.locale).to.be.equal("pl")
    })

    it("and update views of different documents independently", async () => {
      const catalogs = {pl: {Submit: "Wyślij"}, de: {Submit: "Senden"}}
      const {view: pl_view, doc: pl_doc} = await display(Button.create({label: "Submit"}), [200, 100])
      const {view: de_view, doc: de_doc} = await display(Button.create({label: "Submit"}), [200, 100])

      pl_doc.config.localization = Localization.create({locale: "pl", catalogs})
      de_doc.config.localization = Localization.create({locale: "de", catalogs})
      await pl_view.ready
      await de_view.ready

      expect(pl_view.button_el.textContent).to.be.equal("Wyślij")
      expect(de_view.button_el.textContent).to.be.equal("Senden")
      expect(pl_view.el.lang).to.be.equal("pl")
      expect(de_view.el.lang).to.be.equal("de")

      de_doc.config.localization = null
      await de_view.ready
      expect(de_view.button_el.textContent).to.be.equal("Submit")
      expect(de_view.el.hasAttribute("lang")).to.be.false
      expect(pl_view.button_el.textContent).to.be.equal("Wyślij")
    })

    it("and resolve views of internal models through their parents", async () => {
      const {view, doc} = await display(Button.create({label: "Submit"}), [200, 100])
      doc.config.localization = Localization.create({locale: "pl", catalogs: {pl: {Submit: "Wyślij"}}})

      // e.g. tool menus are created by their parents and aren't part of any document
      const menu = Menu.create({items: [MenuItem.create({label: "Submit"})]})
      const menu_view = await build_view(menu, {parent: view})
      expect(menu.document).to.be.null
      expect(localizer_of(menu_view)).to.be.equal(doc.localizer)
      expect(menu_view.tr("Submit")).to.be.equal("Wyślij")
      expect(menu.tr("Submit")).to.be.equal("Submit")
      menu_view.remove()
    })
  })

  describe("should integrate with Document", () => {
    it("and refresh localized properties without syncing", () => {
      const doc = new Document()
      const title = Title.create({text: "Sales"})
      const transform = Localize.create()
      doc.add_root(title)
      doc.add_root(transform)

      let text_changes = 0
      let transform_changes = 0
      title.properties.text.change.connect(() => text_changes++)
      transform.change.connect(() => transform_changes++)

      const localization = Localization.create()
      doc.config.localization = localization
      expect(text_changes).to.be.equal(1)

      const events: DocumentEvent[] = []
      doc.on_change((event) => events.push(event))

      localization.catalogs = {pl: {Sales: "Sprzedaż"}}
      localization.locale = "pl"

      expect(text_changes).to.be.equal(3)
      expect(transform_changes).to.be.equal(3)
      expect(title.tr(title.properties.text)).to.be.equal("Sprzedaż")
      expect(title.text).to.be.equal("Sales")

      // changes to the localization itself are synced, but nothing else
      const models = new Set(events.map((event) => "model" in event ? event.model : null))
      expect([...models]).to.be.equal([localization])
    })

    it("and support replacing Localization model", () => {
      const doc = new Document()
      const pan = PanTool.create()
      doc.add_root(pan)
      expect(doc.config.localization).to.be.null
      const localization = Localization.create({locale: "pl"})
      doc.config.localization = localization
      expect(pan.tr("Pan")).to.be.equal("Przesuwanie")
      localization.locale = "en"
      expect(pan.tr("Pan")).to.be.equal("Pan")
      doc.config.localization = Localization.create({locale: "pl-PL"})
      expect(pan.tr("Pan")).to.be.equal("Przesuwanie")
      localization.locale = "pl"  // not connected anymore
      doc.config.localization = null
      expect(pan.tr("Pan")).to.be.equal("Pan")
      expect(doc.localizer).to.be.equal(default_localizer)
    })

    it("and update views on locale change", async () => {
      const input = TextInput.create({title: "Name", description: "Your name"})
      const {view: input_view, doc} = await display(input, [300, 100])
      doc.config.localization = Localization.create({
        locale: "pl",
        catalogs: {pl: {Name: "Imię", "Your name": "Twoje imię"}},
      })
      await input_view.ready
      const label_el = input_view.shadow_el.querySelector("label")
      expect_not_null(label_el)
      expect(label_el.textContent).to.be.equal("ImięTwoje imię")
      const description_el = label_el.querySelector("[title]")
      expect_not_null(description_el)
      expect(description_el.getAttribute("title")).to.be.equal("Twoje imię")
    })

    it("and support scoped keys in views", async () => {
      const input = TextInput.create({name: "login", title: "Name"})
      const {view: input_view, doc} = await display(input, [300, 100])
      doc.config.localization = Localization.create({
        locale: "pl",
        catalogs: {pl: {Name: "Imię", "login.title": "Nazwa użytkownika"}},
      })
      await input_view.ready
      const label_el = input_view.shadow_el.querySelector("label")
      expect_not_null(label_el)
      expect(label_el.textContent).to.be.equal("Nazwa użytkownika")
    })
  })

  describe("should be applied at choke points", () => {
    const catalogs = {pl: {Apples: "Jabłka", Pears: "Gruszki", "Hello!": "Cześć!", Fruits: "Owoce"}}

    it("in Select with translated labels and untranslated values", async () => {
      const select = Select.create({options: ["Apples", ["pears", "Pears"]], value: "Apples"})
      const {view, doc} = await display(select, [300, 100])
      doc.config.localization = Localization.create({locale: "pl", catalogs})
      await view.ready

      const select_el = view.shadow_el.querySelector("select")
      expect_not_null(select_el)
      expect([...select_el.options].map((option) => option.textContent)).to.be.equal(["Jabłka", "Gruszki"])
      select_el.selectedIndex = 1
      select_el.dispatchEvent(new Event("change"))
      expect(select.value).to.be.equal("pears")
    })

    it("in CheckboxGroup", async () => {
      const group = CheckboxGroup.create({labels: ["Apples", "Pears"]})
      const {view, doc} = await display(group, [300, 100])
      doc.config.localization = Localization.create({locale: "pl", catalogs})
      await view.ready
      const labels = [...view.shadow_el.querySelectorAll("label")].map((el) => el.textContent)
      expect(labels).to.be.equal(["Jabłka", "Gruszki"])
    })

    it("in Div", async () => {
      const div = Div.create({text: "Hello!"})
      const {view, doc} = await display(div, [300, 100])
      doc.config.localization = Localization.create({locale: "pl", catalogs})
      await view.ready
      expect(view.shadow_el.textContent).to.be.equal("Cześć!")
    })

    it("in CategoricalTickFormatter, which refreshes on locale change", () => {
      const formatter = CategoricalTickFormatter.create()
      const doc = new Document()
      doc.add_root(formatter)
      let changes = 0
      formatter.change.connect(() => changes++)
      doc.config.localization = Localization.create({locale: "pl", catalogs})
      expect(changes).to.be.equal(1)
      expect(formatter.doFormat(["Apples", "Plums"], {loc: 0})).to.be.equal(["Jabłka", "Plums"])
    })

    it("in DOM elements without duplicating text", async () => {
      const span = Span.create({children: ["Hello!"]})
      const doc = new Document()
      doc.add_root(span)
      const view = await build_view(span, {parent: null})
      view.render()
      const localization = Localization.create({locale: "pl", catalogs})
      doc.config.localization = localization
      await view.ready
      expect(view.el.textContent).to.be.equal("Cześć!")
      localization.locale = "en"
      await view.ready
      expect(view.el.textContent).to.be.equal("Hello!")
      view.remove()
    })

    it("in Dialog, including its controls", async () => {
      const dialog = Dialog.create({title: "Fruits", content: "Apples", visible: false})
      const doc = new Document()
      doc.add_root(dialog)
      const view = await build_view(dialog, {parent: null})
      try {
        dialog.visible = true
        doc.config.localization = Localization.create({locale: "pl", catalogs})
        await view.ready
        const titles = [...view.shadow_el.querySelectorAll("[title]")].map((el) => el.getAttribute("title"))
        expect(titles).to.be.equal(["Przypnij", "Zwiń", "Minimalizuj", "Maksymalizuj", "Zamknij"])
        const text = view.shadow_el.textContent
        expect(text.includes("Owoce")).to.be.true
        expect(text.includes("Jabłka")).to.be.true
      } finally {
        view.remove()
      }
    })
  })
})
