// Custom oxlint (ESLint compatible) rules for BokehJS.

/**
 * Enforce `const {min, max, ...} = Math` at module level, instead of
 * `Math.min()`, `Math.max()`, etc., and instead of destructuring `Math`
 * inside functions, methods and other nested scopes.
 *
 * Computed accesses (`Math[name]`) and passing `Math` around as a value
 * are allowed.
 *
 * The fix is applied to the whole file at once and only to names that
 * can't clash with other bindings or references of the same name.
 */
const math_destructuring = {
  meta: {
    type: "suggestion",
    fixable: "code",
    messages: {
      member: "Use `{{name}}` destructured from `Math` at module level instead of `Math.{{name}}`.",
      nested: "Destructure `Math` at module level, not in a nested scope.",
      multiple: "Merge this with the previous module level destructuring of `Math`.",
    },
    schema: [],
  },
  create(context) {
    const {sourceCode} = context

    const is_math = (node) => node?.type == "Identifier" && node.name == "Math"

    const is_top_level = (decl) => {
      const {parent} = decl
      return parent.type == "Program" || (parent.type == "ExportNamedDeclaration" && parent.parent.type == "Program")
    }

    const key_name = (prop) => {
      if (prop.type != "Property" || prop.computed) {
        return null
      }
      const {key} = prop
      return key.type == "Identifier" ? key.name : (key.type == "Literal" ? String(key.value) : null)
    }

    // Are all properties of the pattern plain `{name}` (no renames, defaults or rest)?
    const is_simple = (pattern) => {
      return pattern.properties.every((prop) => prop.type == "Property" && prop.shorthand && prop.value.type == "Identifier")
    }

    const is_math_destructuring = (def) => {
      const {node} = def
      return def.type == "Variable" && node.type == "VariableDeclarator" && node.id.type == "ObjectPattern" && is_math(node.init)
    }

    return {
      "Program:exit"(program) {
        // Avoid (lazily built) scope analysis in files that can't have any problems.
        if (!sourceCode.text.includes("Math")) {
          return
        }

        const {scopeManager} = sourceCode
        const global_scope = scopeManager.globalScope

        // References to the global `Math`, either unresolved or resolved to an implicit (lib) global.
        const math_refs = [
          ...global_scope.through.filter((ref) => ref.identifier.name == "Math"),
          ...(global_scope.set.get("Math")?.defs.length === 0 ? global_scope.set.get("Math").references : []),
        ]

        const members = []    // Math.name
        const nested = []     // const {...} = Math (in nested scopes)
        const top_level = []  // const {...} = Math (at module level)

        for (const ref of math_refs) {
          const id = ref.identifier
          const {parent} = id
          if (parent.type == "MemberExpression" && parent.object == id && !parent.computed && parent.property.type == "Identifier") {
            members.push(parent)
          } else if (parent.type == "VariableDeclarator" && parent.init == id && parent.id.type == "ObjectPattern") {
            const decl = parent.parent
            if (is_top_level(decl)) {
              top_level.push(parent)
            } else {
              nested.push(parent)
            }
          }
        }

        if (members.length == 0 && nested.length == 0 && top_level.length <= 1) {
          return
        }

        const is_math_binding = (variable) => variable.defs.every(is_math_destructuring)

        // Can `name` be bound at module level, without changing the meaning of existing code?
        const is_free_at_module = (() => {
          const cache = new Map()
          return (name) => {
            let free = cache.get(name)
            if (free === undefined) {
              free = !global_scope.through.some((ref) => ref.identifier.name == name)
              for (const scope of [global_scope, ...global_scope.childScopes.filter((scope) => scope.type == "module")]) {
                const variable = scope.set.get(name)
                if (variable == null) {
                  continue
                }
                // An implicit global (e.g. from lib.d.ts) can be shadowed if it's not used.
                if (variable.defs.length == 0 ? variable.references.length != 0 : !is_math_binding(variable)) {
                  free = false
                }
              }
              cache.set(name, free)
            }
            return free
          }
        })()

        // Would a bare `name` at `node` resolve to the module level destructuring of `Math`?
        const resolves_to_math = (node, name) => {
          for (let scope = sourceCode.getScope(node); scope != null; scope = scope.upper) {
            if (scope.type == "module" || scope.type == "global") {
              break
            }
            const variable = scope.set.get(name)
            if (variable != null && !is_math_binding(variable)) {
              return false
            }
          }
          return is_free_at_module(name)
        }

        // `Math.name` is allowed where `name` is already taken (e.g. `const max = range.max`).
        const reported_members = members.filter((member) => resolves_to_math(member, member.property.name))
        const reported_nested = nested.filter((declarator) => {
          const pattern = declarator.id
          return !is_simple(pattern) || pattern.properties.every((prop) => resolves_to_math(declarator.parent, key_name(prop)))
        })

        const [primary, ...extra] = top_level
        const primary_simple = primary == null || is_simple(primary.id)
        const existing = new Set(primary?.id.properties.map(key_name) ?? [])
        const required = new Set()

        const fixable_members = new Set()
        if (primary_simple) {
          for (const member of reported_members) {
            fixable_members.add(member)
            const {name} = member.property
            if (!existing.has(name)) {
              required.add(name)
            }
          }
        }

        const fixable_nested = new Set()
        if (primary_simple) {
          for (const declarator of reported_nested) {
            const decl = declarator.parent
            const pattern = declarator.id
            if (decl.declarations.length == 1 && is_simple(pattern)) {
              fixable_nested.add(declarator)
              for (const prop of pattern.properties) {
                const name = key_name(prop)
                if (!existing.has(name)) {
                  required.add(name)
                }
              }
            }
          }
        }

        const fixer_fn = (fixer) => {
          const result = []

          for (const member of fixable_members) {
            result.push(fixer.replaceText(member, member.property.name))
          }

          const {text} = sourceCode
          for (const declarator of fixable_nested) {
            const decl = declarator.parent
            let [start, end] = decl.range
            const line_start = text.lastIndexOf("\n", start - 1) + 1
            if (/^[ \t]*$/.test(text.slice(line_start, start))) {
              start = line_start
              const newline = text.indexOf("\n", end)
              if (newline != -1 && /^[ \t;]*$/.test(text.slice(end, newline))) {
                end = newline + 1
                // Don't leave a blank line after `{` or a double blank line behind.
                const prev_line = text.slice(text.lastIndexOf("\n", start - 2) + 1, start - 1)
                const next_newline = text.indexOf("\n", end)
                const next_line = next_newline != -1 ? text.slice(end, next_newline) : null
                if (next_line != null && /^[ \t]*$/.test(next_line) && /(^[ \t]*|\{[ \t]*)$/.test(prev_line)) {
                  end = next_newline + 1
                }
              }
            }
            result.push(fixer.removeRange([start, end]))
          }

          if (required.size != 0) {
            const new_names = [...required].sort((a, b) => a.localeCompare(b, "en", {sensitivity: "base"}))
            if (primary != null) {
              const names = [...existing, ...new_names]
              result.push(fixer.replaceText(primary.id, `{${names.join(", ")}}`))
            } else {
              const stmt = `const {${new_names.join(", ")}} = Math`
              const imports = program.body.filter((node) => node.type == "ImportDeclaration")
              const last_import = imports.at(-1)
              if (last_import != null) {
                result.push(fixer.insertTextAfter(last_import, `\n\n${stmt}`))
              } else {
                const first = program.body[0]
                result.push(fixer.insertTextBefore(first, `${stmt}\n\n`))
              }
            }
          }

          return result
        }

        // Attach the (whole file) fix to the first fixable problem only.
        let fix_used = fixable_members.size == 0 && fixable_nested.size == 0
        const take_fix = (fixable) => {
          if (fixable && !fix_used) {
            fix_used = true
            return fixer_fn
          }
          return undefined
        }

        const problems = [
          ...reported_members.map((node) => ({node, messageId: "member", data: {name: node.property.name}, fixable: fixable_members.has(node)})),
          ...reported_nested.map((node) => ({node: node.parent, messageId: "nested", fixable: fixable_nested.has(node)})),
          ...extra.map((node) => ({node: node.parent, messageId: "multiple", fixable: false})),
        ].sort((a, b) => a.node.range[0] - b.node.range[0])

        for (const {node, messageId, data, fixable} of problems) {
          context.report({node, messageId, data, fix: take_fix(fixable)})
        }
      },
    }
  },
}

export default {
  meta: {
    name: "bokeh",
  },
  rules: {
    "math-destructuring": math_destructuring,
  },
}
