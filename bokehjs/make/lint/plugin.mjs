// Custom oxlint (ESLint compatible) rules for BokehJS.

import path from "node:path"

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

/**
 * Enforce BokehJS' type queries from `core/util/types` (`isNumber()`,
 * `isString()`, etc.), instead of `typeof value == "number"`, etc.
 *
 * `typeof value == "object"` is reported as well, suggesting `isPlainObject()`
 * when the same check excludes arrays (e.g. `!Array.isArray(value)`), or
 * `isObject()` otherwise. This isn't fixable, because neither is an exact
 * equivalent (`typeof null == "object"` and `isObject()` accepts functions),
 * so the intent needs to be decided case by case.
 *
 * `Array.isArray()` is reported as well, requiring `isArray()` instead.
 *
 * `typeof` checks for `"undefined"` and `"bigint"` are allowed, as well as
 * `typeof` of possibly undeclared globals (e.g. `typeof require == "function"`),
 * where calling a function would throw.
 *
 * The fix is applied to the whole file at once, adding missing imports
 * and skipping names that resolve to other bindings.
 */
const type_queries = {
  meta: {
    type: "suggestion",
    fixable: "code",
    messages: {
      typeof: "Use `{{query}}()` from `core/util/types` instead of `typeof ... {{operator}} \"{{type}}\"`.",
      array: "Use `isArray()` from `core/util/types` instead of `Array.isArray()`.",
      object: "Use `{{query}}()` from `core/util/types` instead of `typeof ... {{operator}} \"object\"`{{reason}}.",
    },
    schema: [],
  },
  create(context) {
    const {sourceCode} = context

    const queries = new Map([
      ["boolean", "isBoolean"],
      ["number", "isNumber"],
      ["string", "isString"],
      ["symbol", "isSymbol"],
      ["function", "isFunction"],
    ])

    const filename = context.physicalFilename ?? context.filename
    const is_test = /(^|\/)test\//.test(filename)

    const is_types_module = (source) => {
      if (source.startsWith(".")) {
        return path.resolve(path.dirname(filename), source).endsWith(`${path.sep}src${path.sep}lib${path.sep}core${path.sep}util${path.sep}types`)
      } else {
        return source == "core/util/types" || source == "@bokehjs/core/util/types"
      }
    }

    // Follow the file's import style, i.e. relative imports if all of them are relative.
    const types_module_path = (imports) => {
      if (is_test) {
        return "@bokehjs/core/util/types"
      }
      const lib_dir = filename.match(/^(.*\/src\/lib)\//)?.[1]
      if (lib_dir != null && imports.length != 0 && imports.every((node) => node.source.value.startsWith("."))) {
        const relative = path.relative(path.dirname(filename), path.join(lib_dir, "core", "util", "types"))
        return relative.startsWith(".") ? relative : `./${relative}`
      }
      return "core/util/types"
    }

    const find_ref = (id) => {
      for (let scope = sourceCode.getScope(id); scope != null; scope = scope.upper) {
        const ref = scope.references.find((ref) => ref.identifier == id)
        if (ref != null) {
          return ref
        }
      }
      return null
    }

    const is_ambient = (def) => {
      for (let node = def.node; node != null; node = node.parent) {
        if (node.declare === true) {
          return true
        }
      }
      return false
    }

    // Would evaluating `id` throw, if the global it refers to doesn't exist at runtime?
    const is_maybe_undeclared = (id) => {
      const variable = find_ref(id)?.resolved
      return variable == null || variable.defs.length == 0 || variable.defs.every(is_ambient)
    }

    // Does `name` at `node` refer to the type query imported from `core/util/types` (or nothing)?
    const resolves_to_query = (node, name) => {
      for (let scope = sourceCode.getScope(node); scope != null; scope = scope.upper) {
        const variable = scope.set.get(name)
        if (variable != null && variable.defs.length != 0) {
          return variable.defs.every((def) => def.type == "ImportBinding" && is_types_module(def.parent.source.value) &&
            def.node.type == "ImportSpecifier" && (def.node.imported.name ?? def.node.imported.value) == name)
        }
      }
      return true
    }

    const unparen = (expr) => {
      while (expr.type == "ParenthesizedExpression" || expr.type == "TSNonNullExpression") {
        expr = expr.expression
      }
      return expr
    }

    const same = (a, b) => sourceCode.getText(unparen(a)) == sourceCode.getText(unparen(b))

    // Operands of the `&&` (or `||` if negated) chain that `node` belongs to.
    const chain_operands = (node, negated) => {
      const op = negated ? "||" : "&&"
      let top = node
      while (unparen_parent(top)?.type == "LogicalExpression" && unparen_parent(top).operator == op) {
        top = unparen_parent(top)
      }
      const operands = []
      const collect = (expr) => {
        expr = unparen(expr)
        if (expr.type == "LogicalExpression" && expr.operator == op) {
          collect(expr.left)
          collect(expr.right)
        } else {
          operands.push(expr)
        }
      }
      collect(top)
      return operands
    }

    function unparen_parent(node) {
      let {parent} = node
      while (parent?.type == "ParenthesizedExpression") {
        parent = parent.parent
      }
      return parent
    }

    // `Array.isArray(arg)` or `isArray(arg)`, possibly prefixed with `!`.
    const is_array_check = (expr, arg, negated) => {
      expr = unparen(expr)
      if (negated) {
        if (expr.type != "UnaryExpression" || expr.operator != "!") {
          return false
        }
        expr = unparen(expr.argument)
      }
      if (expr.type != "CallExpression" || expr.arguments.length != 1 || !same(expr.arguments[0], arg)) {
        return false
      }
      const {callee} = expr
      return (callee.type == "Identifier" && callee.name == "isArray") ||
        (callee.type == "MemberExpression" && !callee.computed && callee.object.type == "Identifier" &&
         callee.object.name == "Array" && callee.property.name == "isArray")
    }

    // `arg != null` (or `arg == null` if negated), also with `!==`/`===` and `null` on either side.
    const is_null_check = (expr, arg, negated) => {
      expr = unparen(expr)
      if (expr.type != "BinaryExpression" || !(negated ? ["==", "==="] : ["!=", "!=="]).includes(expr.operator)) {
        return false
      }
      const is_null = (e) => e.type == "Literal" && e.value === null && e.raw == "null"
      return (is_null(expr.right) && same(expr.left, arg)) || (is_null(expr.left) && same(expr.right, arg))
    }

    const problems = []

    return {
      MemberExpression(node) {
        const {object, property} = node
        if (node.computed || node.optional || object.type != "Identifier" || object.name != "Array" ||
            property.type != "Identifier" || property.name != "isArray") {
          return
        }
        // Only the global `Array`, not a local binding shadowing it.
        const variable = find_ref(object)?.resolved
        if (variable != null && variable.defs.length != 0) {
          return
        }
        const query = "isArray"
        const fixable = resolves_to_query(node, query)
        problems.push({node, messageId: "array", query, replacement: query, fixable})
      },
      BinaryExpression(node) {
        const {operator, left, right} = node
        if (!["==", "===", "!=", "!=="].includes(operator)) {
          return
        }

        const is_typeof = (expr) => expr.type == "UnaryExpression" && expr.operator == "typeof"
        const is_literal = (expr) => expr.type == "Literal" && typeof expr.value == "string"

        const [unary, literal] = is_typeof(left) && is_literal(right) ? [left, right] : (is_typeof(right) && is_literal(left) ? [right, left] : [])
        if (unary == null) {
          return
        }

        const type = literal.value
        const query = queries.get(type)
        if (query == null && type != "object") {
          return
        }

        const {argument} = unary
        if (argument.type == "Identifier" && is_maybe_undeclared(argument)) {
          return
        }

        const negated = operator.startsWith("!")

        if (type == "object") {
          const operands = chain_operands(node, negated)
          const plain = operands.some((expr) => is_array_check(expr, argument, !negated))
          const null_checked = operands.some((expr) => is_null_check(expr, argument, negated))
          const reason = plain ? " (arrays are excluded)" : (null_checked ? "" : " (note that `typeof null == \"object\"`)")
          problems.push({node, messageId: "object", query: plain ? "isPlainObject" : "isObject", type, operator, reason, fixable: false})
          return
        }

        const fixable = resolves_to_query(node, query)
        const replacement = `${negated ? "!" : ""}${query}(${sourceCode.getText(argument)})`
        problems.push({node, query, type, operator, replacement, fixable})
      },
      "Program:exit"(program) {
        if (problems.length == 0) {
          return
        }

        const fixable = problems.filter((problem) => problem.fixable)
        const imports = program.body.filter((node) => node.type == "ImportDeclaration")
        const types_import = imports.find((node) => node.importKind != "type" && is_types_module(node.source.value) &&
          node.specifiers.every((spec) => spec.type == "ImportSpecifier"))
        const imported = new Set(types_import?.specifiers.map((spec) => spec.imported.name ?? spec.imported.value) ?? [])
        const required = [...new Set(fixable.map((problem) => problem.query))].filter((query) => !imported.has(query))

        const fixer_fn = (fixer) => {
          const result = []

          for (const {node, replacement} of fixable) {
            result.push(fixer.replaceText(node, replacement))
          }

          if (required.length != 0) {
            if (types_import != null) {
              const {specifiers} = types_import
              const names = [...specifiers.map((spec) => sourceCode.getText(spec)), ...required]
              const first = specifiers.at(0)
              const last = specifiers.at(-1)
              const {text} = sourceCode
              const open = text.lastIndexOf("{", first?.range[0] ?? types_import.source.range[0])
              const close = text.indexOf("}", last?.range[1] ?? open)
              const multiline = text.slice(open, close).includes("\n")
              const list = multiline ? `{\n${names.map((name) => `  ${name},\n`).join("")}}` : `{${names.join(", ")}}`
              result.push(fixer.replaceTextRange([open, close + 1], list))
            } else {
              const names = required.sort((a, b) => a.localeCompare(b, "en", {sensitivity: "base"}))
              const stmt = `import {${names.join(", ")}} from "${types_module_path(imports)}"`
              const last_import = imports.at(-1)
              if (last_import != null) {
                result.push(fixer.insertTextAfter(last_import, `\n${stmt}`))
              } else {
                result.push(fixer.insertTextBefore(program.body[0], `${stmt}\n\n`))
              }
            }
          }

          return result
        }

        // Attach the (whole file) fix to the first fixable problem only.
        let fix_used = false
        for (const problem of problems) {
          const {node, messageId = "typeof", query, type, operator, reason} = problem
          let fix = undefined
          if (problem.fixable && !fix_used) {
            fix_used = true
            fix = fixer_fn
          }
          context.report({node, messageId, data: {query, type, operator, reason}, fix})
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
    "type-queries": type_queries,
  },
}
