import {expect} from "#framework/assertions"

import type {KeyCombination} from "@bokehjs/core/keyboard"
import {
  KeyCombination as KeyCombinationKind,
  KeySequence,
  format,
  format_aria,
  format_keys,
  is_reserved,
  is_valid_sequence,
  matches,
  parse,
  resolve,
  try_parse,
  unparse,
} from "@bokehjs/core/keyboard"

describe("core/keyboard module", () => {
  const none = {mod: false, ctrl: false, shift: false, alt: false, meta: false}

  describe("should support parse()", () => {
    it("which parses plain keys", () => {
      expect(parse("s")).to.be.equal({key: "s", modifiers: none})
      expect(parse("ArrowLeft")).to.be.equal({key: "ArrowLeft", modifiers: none})
    })

    it("which treats Space as an alias of the space character", () => {
      expect(parse("Space")).to.be.equal({key: " ", modifiers: none})
      expect(parse("Ctrl+Space")).to.be.equal(parse("Ctrl+ "))
    })

    it("which parses modifiers, including Mod and Meta, in any order", () => {
      expect(parse("Ctrl+s")).to.be.equal({key: "s", modifiers: {...none, ctrl: true}})
      expect(parse("Meta+s")).to.be.equal({key: "s", modifiers: {...none, meta: true}})
      expect(parse("Mod+s")).to.be.equal({key: "s", modifiers: {...none, mod: true}})
      expect(parse("Alt+Ctrl+s")).to.be.equal(parse("Ctrl+Alt+s"))
    })

    it("which parses the + key", () => {
      expect(parse("+")).to.be.equal({key: "+", modifiers: {...none, shift: true}})
      expect(parse("Ctrl++")).to.be.equal({key: "+", modifiers: {...none, ctrl: true, shift: true}})
    })

    it("which implies Shift for upper-like keys", () => {
      expect(parse("S")).to.be.equal({key: "S", modifiers: {...none, shift: true}})
      expect(parse("Meta+:")).to.be.equal({key: ":", modifiers: {...none, shift: true, meta: true}})
    })

    it("which rejects invalid key combinations", () => {
      for (const key_combination of ["", "Ctrl+", "ctrl+s", "Ctrl+Ctrl+s", "Hyper+s", "Ctrl+nope", "Ctrl"]) {
        expect(try_parse(key_combination)).to.be.null
        expect(() => parse(key_combination)).to.throw(Error)
      }
    })
  })

  describe("should support resolve()", () => {
    it("which resolves Mod to Meta on macOS and to Ctrl elsewhere", () => {
      const none = {ctrl: false, shift: false, alt: false, meta: false}
      expect(resolve(parse("Mod+s"), true)).to.be.equal({key: "s", modifiers: {...none, meta: true}})
      expect(resolve(parse("Mod+s"), false)).to.be.equal({key: "s", modifiers: {...none, ctrl: true}})
    })
  })

  describe("should support unparse()", () => {
    it("which emits modifiers in canonical order", () => {
      const modifiers = {ctrl: true, shift: true, alt: true, meta: true}
      expect(unparse({key: "s", modifiers})).to.be.equal("Ctrl+Shift+Alt+Meta+s")
      const none = {ctrl: false, shift: false, alt: false, meta: false}
      expect(unparse({key: "S", modifiers: {...none, shift: true}})).to.be.equal("S")
      expect(unparse({key: " ", modifiers: {...none, ctrl: true}})).to.be.equal("Ctrl+Space")
    })
  })

  describe("should support KeyCombination kind", () => {
    it("which accepts valid key combinations only", () => {
      expect(KeyCombinationKind.valid("Mod+Shift+ArrowLeft")).to.be.true
      expect(KeyCombinationKind.valid("Ctrl++")).to.be.true
      expect(KeyCombinationKind.valid("ctrl+s")).to.be.false
      expect(KeyCombinationKind.valid(1)).to.be.false
    })
  })

  describe("should support matches()", () => {
    function keydown(init: KeyboardEventInit): KeyboardEvent {
      return new KeyboardEvent("keydown", init)
    }

    it("which matches letters on the typed key, regardless of case", () => {
      expect(matches(keydown({key: "s", code: "KeyS", ctrlKey: true}), "Ctrl+s", false)).to.be.true
      expect(matches(keydown({key: "S", code: "KeyS", ctrlKey: true}), "Ctrl+s", false)).to.be.true
      expect(matches(keydown({key: "S", code: "KeyS", ctrlKey: true, shiftKey: true}), "Ctrl+s", false)).to.be.false
      const ctrl_shift_s = keydown({key: "S", code: "KeyS", ctrlKey: true, shiftKey: true})
      expect(matches(ctrl_shift_s, "Ctrl+Shift+s", false)).to.be.true
      expect(matches(keydown({key: "S", code: "KeyS", shiftKey: true}), "S", false)).to.be.true
      // AZERTY: the A key is where Q is on QWERTY
      expect(matches(keydown({key: "a", code: "KeyQ", ctrlKey: true}), "Ctrl+a", false)).to.be.true
    })

    it("which matches letters and digits on the physical key if a different character is typed", () => {
      // Russian layout
      expect(matches(keydown({key: "ы", code: "KeyS", ctrlKey: true}), "Ctrl+s", false)).to.be.true
      // Option+C types "ç" on macOS
      expect(matches(keydown({key: "ç", code: "KeyC", altKey: true}), "Alt+c", true)).to.be.true
      const shift_alt_1 = keydown({key: "!", code: "Digit1", shiftKey: true, altKey: true})
      expect(matches(shift_alt_1, "Shift+Alt+1", false)).to.be.true
    })

    it("which matches other printable keys regardless of Shift", () => {
      expect(matches(keydown({key: "+", code: "Equal", shiftKey: true}), "+", false)).to.be.true
      expect(matches(keydown({key: "+", code: "BracketRight"}), "+", false)).to.be.true
      expect(matches(keydown({key: "+", code: "Equal", shiftKey: true, ctrlKey: true}), "+", false)).to.be.false
    })

    it("which matches named keys with exact modifiers", () => {
      expect(matches(keydown({key: "ArrowLeft"}), "ArrowLeft", false)).to.be.true
      expect(matches(keydown({key: "ArrowLeft", shiftKey: true}), "ArrowLeft", false)).to.be.false
      expect(matches(keydown({key: " "}), "Space", false)).to.be.true
    })

    it("which resolves Mod for the platform", () => {
      const ctrl_s = keydown({key: "s", code: "KeyS", ctrlKey: true})
      const meta_s = keydown({key: "s", code: "KeyS", metaKey: true})
      expect(matches(ctrl_s, "Mod+s", false)).to.be.true
      expect(matches(meta_s, "Mod+s", false)).to.be.false
      expect(matches(ctrl_s, "Mod+s", true)).to.be.false
      expect(matches(meta_s, "Mod+s", true)).to.be.true
    })

    it("which doesn't treat right Alt (AltGr) as a modifier", () => {
      // AltGr+C types "ć" in Polish and is reported with Ctrl and Alt on Windows
      const event = keydown({key: "ć", code: "KeyC", ctrlKey: true, altKey: true, modifierAltGraph: true})
      expect(matches(event, "Ctrl+Alt+c", false)).to.be.false
      expect(matches(event, "Alt+c", false)).to.be.false
    })
  })

  describe("should support formatting", () => {
    it("which formats with Mod by default", () => {
      expect(format_keys("Mod+Shift+s")).to.be.equal(["Mod", "Shift", "S"])
      expect(format("Mod+Shift+s")).to.be.equal("Mod+Shift+S")
      expect(format("S")).to.be.equal("Shift+S")
      expect(format("?")).to.be.equal("?")
      expect(format("Ctrl+Space")).to.be.equal("Ctrl+Space")
    })

    it("which formats with platform specific names", () => {
      expect(format("Mod+Shift+Alt+s", {platform_specific: true, mac: false})).to.be.equal("Ctrl+Shift+Alt+S")
      expect(format("Mod+Shift+Alt+s", {platform_specific: true, mac: true})).to.be.equal("⌥⇧⌘S")
      expect(format("Ctrl+Mod+s", {platform_specific: true, mac: true})).to.be.equal("⌃⌘S")
    })

    it("which formats for aria-keyshortcuts", () => {
      expect(format_aria("Mod+Shift+s", false)).to.be.equal("Control+Shift+S")
      expect(format_aria("Shift+Alt+Meta+s", true)).to.be.equal("Shift+Alt+Meta+S")
    })
  })

  describe("should support is_reserved()", () => {
    it("which recognizes key combinations that browsers don't pass to pages", () => {
      expect(is_reserved("Mod+w", false)).to.be.true
      expect(is_reserved("Ctrl+w", false)).to.be.true
      expect(is_reserved("Ctrl+w", true)).to.be.false
      expect(is_reserved("Meta+w", true)).to.be.true
      expect(is_reserved("Mod+q", true)).to.be.true
      expect(is_reserved("Mod+s", false)).to.be.false
    })
  })

  describe("should support key sequences", () => {
    it("which start with a key combination with a non-Shift modifier", () => {
      const valid = (keys: KeyCombination[]) => is_valid_sequence(keys)
      expect(valid(["g"])).to.be.true
      expect(valid(["Ctrl+g", "g"])).to.be.true
      expect(valid(["Mod+g", "g"])).to.be.true
      expect(valid(["Alt+g", "g", "h"])).to.be.true
      expect(valid(["Meta+g", "G"])).to.be.true
      expect(valid(["g", "g"])).to.be.false
      expect(valid(["Shift+g", "g"])).to.be.false
      expect(valid(["G", "g"])).to.be.false
    })

    it("which are validated by the KeySequence kind", () => {
      expect(KeySequence.valid(["Mod+a", "p"])).to.be.true
      expect(KeySequence.valid(["p"])).to.be.true
      expect(KeySequence.valid(["a", "p"])).to.be.false
      expect(KeySequence.valid(["Mod+a", "nope"])).to.be.false
    })
  })
})
