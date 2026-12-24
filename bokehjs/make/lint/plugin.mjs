// Custom oxlint (ESLint compatible) rules for BokehJS.

import path from "node:path"

// Is `source` (an import's module specifier) the BokehJS module `name`, e.g. `core/util/types`?
const is_lib_module = (filename, source, name) => {
  if (source.startsWith(".")) {
    const module_path = path.sep + path.join("src", "lib", ...name.split("/"))
    return path.resolve(path.dirname(filename), source).endsWith(module_path)
  } else {
    return source == name || source == `@bokehjs/${name}`
  }
}

// The module specifier to import BokehJS module `name` with, following the file's import style.
const lib_module_path = (filename, imports, name) => {
  // Module specifiers use `/` on all platforms, so work with POSIX paths.
  filename = filename.split(path.sep).join(path.posix.sep)
  if (/(^|\/)test\//.test(filename)) {
    return `@bokehjs/${name}`
  }
  const lib_dir = filename.match(/^(.*\/src\/lib)\//)?.[1]
  if (lib_dir != null && imports.length != 0 && imports.every((node) => node.source.value.startsWith("."))) {
    const relative = path.posix.relative(path.posix.dirname(filename), path.posix.join(lib_dir, ...name.split("/")))
    return relative.startsWith(".") ? relative : `./${relative}`
  }
  return name
}

// Does `name` at `node` refer to the binding imported from BokehJS module `module` (or nothing)?
const resolves_to_import = (sourceCode, filename, node, name, module) => {
  for (let scope = sourceCode.getScope(node); scope != null; scope = scope.upper) {
    const variable = scope.set.get(name)
    if (variable != null && variable.defs.length != 0) {
      return variable.defs.every((def) => def.type == "ImportBinding" && is_lib_module(filename, def.parent.source.value, module) &&
        def.node.type == "ImportSpecifier" && (def.node.imported.name ?? def.node.imported.value) == name)
    }
  }
  return true
}

// Fixes importing `names` from BokehJS module `module`, extending an existing import if possible.
const import_fixes = (fixer, sourceCode, filename, program, module, names) => {
  const imports = program.body.filter((node) => node.type == "ImportDeclaration")
  const existing = imports.find((node) => node.importKind != "type" && is_lib_module(filename, node.source.value, module) &&
    node.specifiers.every((spec) => spec.type == "ImportSpecifier"))
  const imported = new Set(existing?.specifiers.map((spec) => spec.imported.name ?? spec.imported.value) ?? [])
  const required = [...new Set(names)].filter((name) => !imported.has(name))
  if (required.length == 0) {
    return []
  }
  if (existing != null) {
    const {specifiers} = existing
    const all = [...specifiers.map((spec) => sourceCode.getText(spec)), ...required]
    const first = specifiers.at(0)
    const last = specifiers.at(-1)
    const {text} = sourceCode
    const open = text.lastIndexOf("{", first?.range[0] ?? existing.source.range[0])
    const close = text.indexOf("}", last?.range[1] ?? open)
    const multiline = text.slice(open, close).includes("\n")
    const list = multiline ? `{\n${all.map((name) => `  ${name},\n`).join("")}}` : `{${all.join(", ")}}`
    return [fixer.replaceTextRange([open, close + 1], list)]
  } else {
    const sorted = required.sort((a, b) => a.localeCompare(b, "en", {sensitivity: "base"}))
    const stmt = `import {${sorted.join(", ")}} from "${lib_module_path(filename, imports, module)}"`
    const last_import = imports.at(-1)
    if (last_import != null) {
      return [fixer.insertTextAfter(last_import, `\n${stmt}`)]
    } else {
      return [fixer.insertTextBefore(program.body[0], `${stmt}\n\n`)]
    }
  }
}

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

    const resolves_to_query = (node, name) => resolves_to_import(sourceCode, filename, node, name, "core/util/types")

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

        const fixer_fn = (fixer) => [
          ...fixable.map(({node, replacement}) => fixer.replaceText(node, replacement)),
          ...import_fixes(fixer, sourceCode, filename, program, "core/util/types", fixable.map((problem) => problem.query)),
        ]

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

/**
 * Enforce the structure of BokehJS model definitions:
 *
 *   export namespace MyModel {
 *     export type Attrs = p.AttrsOf<Props>
 *     export type Props = Base.Props & {...}
 *   }
 *
 *   export interface MyModel extends MyModel.Attrs {}
 *
 *   export class MyModel extends Base {
 *     declare properties: MyModel.Props
 *     declare __view_type__: MyModelView
 *
 *     static {
 *       this.prototype.default_view = MyModelView
 *       this.define<MyModel.Props>(...)
 *     }
 *   }
 *
 * A class is considered a model if it extends `HasProps`, `Model` or
 * `DataModel`, a model class in the same module, or if it has any model
 * specific features (e.g. `declare properties` or `this.define()`).
 *
 * Additionally, in `this.define()`, `this.internal()` and `this.override()`:
 *
 *   - calls that don't define anything are disallowed, e.g. `this.define({})`,
 *   - kinds must be used if requested, i.e. `this.define({...})` instead of
 *     `this.define(() => ({...}))` or `this.define(({}) => ({...}))` (fixable),
 *   - requested kinds must be sorted, e.g. `({Bool, Float, Str}) => ...`,
 *     also when destructured from a named parameter (fixable).
 */
const model_structure = {
  meta: {
    type: "problem",
    messages: {
      namespace: "Model `{{name}}` requires `export namespace {{name}}` with `Attrs` and `Props` types.",
      attrs: "`{{name}}.Attrs` must be defined as `p.AttrsOf<Props>`.",
      props: "`{{name}}.Props` must extend `{{base}}.Props`, e.g. `export type Props = {{base}}.Props & {...}`.",
      visuals: "`{{name}}.Visuals` must extend `{{base}}.Visuals`, not `{{actual}}`.",
      interface: "Model `{{name}}` requires `export interface {{name}} extends {{name}}.Attrs {}`.",
      interface_attrs: "Interface `{{name}}` must extend `{{name}}.Attrs`.",
      order: "Model `{{name}}` must be defined in order: namespace, interface and class.",
      export: "`{{kind}} {{name}}` must be exported, like class `{{name}}`.",
      properties: "Model `{{name}}` requires `declare properties: {{name}}.Props`.",
      view_type: "Model `{{name}}` sets `default_view = {{view}}`, so it requires `declare __view_type__: {{view}}`.",
      view_model: "View `{{view}}` of model `{{name}}` requires `declare model: {{name}}`.",
      type_arg: "`this.{{method}}<{{actual}}>()` in model `{{name}}` must refer to `{{name}}.{{member}}`.",
      empty: "`this.{{method}}()` in model `{{name}}` doesn't define anything. Remove it.",
      no_kinds: "`this.{{method}}()` in model `{{name}}` doesn't use kinds. Pass an object instead, i.e. `this.{{method}}({...})`.",
      kinds_order: "Kinds in `this.{{method}}()` in model `{{name}}` must be sorted, i.e. `{{expected}}`.",
    },
    fixable: "code",
    schema: [],
  },
  create(context) {
    const roots = new Set(["HasProps", "Model", "DataModel"])
    const model_methods = new Set(["define", "internal", "mixins", "override"])

    const unwrap = (node) => node?.type == "ExportNamedDeclaration" ? node.declaration : node
    const is_exported = (node) => node.parent?.type == "ExportNamedDeclaration"

    // `A.B` for a type reference (without type arguments), `A` for an identifier.
    const entity_name = (node) => {
      if (node == null) {
        return null
      }
      switch (node.type) {
        case "Identifier": return node.name
        case "ThisExpression": return "this"
        case "TSQualifiedName": {
          const left = entity_name(node.left)
          return left != null ? `${left}.${node.right.name}` : null
        }
        case "TSTypeReference": return entity_name(node.typeName)
        case "TSInterfaceHeritage":
        case "TSClassImplements": return entity_name(node.expression)
        case "MemberExpression": {
          const object = entity_name(node.object)
          return object != null && !node.computed ? `${object}.${node.property.name}` : null
        }
        default: return null
      }
    }

    const unparen_type = (node) => {
      while (node?.type == "TSParenthesizedType") {
        node = node.typeAnnotation
      }
      return node
    }

    // The first operand of an intersection type, or the type itself.
    const first_operand = (type) => {
      type = unparen_type(type)
      return type?.type == "TSIntersectionType" ? unparen_type(type.types[0]) : type
    }

    // `Base.Member`, `Base.Member<...>` or `Omit<Base.Member, ...>` (and other utility types).
    const refers_to = (type, expected) => {
      type = first_operand(type)
      if (type?.type != "TSTypeReference") {
        return false
      }
      if (entity_name(type) == expected) {
        return true
      }
      const [arg] = type.typeArguments?.params ?? []
      return ["Omit", "Pick", "Partial", "Required"].includes(entity_name(type)) && arg != null && refers_to(arg, expected)
    }

    const type_text = (node) => context.sourceCode.getText(node)

    const {sourceCode} = context
    const compare_names = (a, b) => a.localeCompare(b, "en", {sensitivity: "base"})

    // The object of definitions, either passed directly or returned from `(kinds) => ({...})`.
    const definitions = (arg) => {
      if (arg?.type == "ObjectExpression") {
        return arg
      }
      if (arg?.type == "ArrowFunctionExpression" && arg.body.type == "ObjectExpression") {
        return arg.body
      }
      return null
    }

    // Destructuring patterns of kinds, i.e. `({A, B}) => ...` or `(kinds) => { const {A, B} = kinds; ... }`.
    const kinds_patterns = (fn) => {
      const [param] = fn.params
      if (param?.type == "ObjectPattern") {
        return [param]
      }
      if (param?.type == "Identifier" && fn.body.type == "BlockStatement") {
        return fn.body.body
          .filter((stmt) => stmt.type == "VariableDeclaration")
          .flatMap((stmt) => stmt.declarations)
          .filter((decl) => decl.id.type == "ObjectPattern" && decl.init?.type == "Identifier" && decl.init.name == param.name)
          .map((decl) => decl.id)
      }
      return []
    }

    const check_definitions = (call, report) => {
      const method = call.callee.property.name
      if (method == "mixins") {
        return
      }
      const [arg] = call.arguments
      const defs = definitions(arg)
      if (defs != null && defs.properties.length == 0) {
        report(call, "empty", {method})
        return
      }
      if (arg?.type != "ArrowFunctionExpression") {
        return
      }
      const [param] = arg.params
      if (param == null || (param.type == "ObjectPattern" && param.properties.length == 0)) {
        const fix = arg.body.type == "ObjectExpression" ? (fixer) => fixer.replaceText(arg, sourceCode.getText(arg.body)) : null
        report(param ?? arg, "no_kinds", {method}, fix)
        return
      }
      for (const pattern of kinds_patterns(arg)) {
        const {properties} = pattern
        const names = properties.map((prop) => prop.type == "Property" && !prop.computed ? (prop.key.name ?? prop.key.value) : null)
        if (names.includes(null) || names.length < 2) {
          continue
        }
        const sorted = [...names].sort(compare_names)
        if (names.every((name, i) => name == sorted[i])) {
          continue
        }
        const first = properties.at(0)
        const last = properties.at(-1)
        const range = [first.range[0], last.range[1]]
        const text = sourceCode.text.slice(...range)
        const simple = properties.every((prop) => prop.shorthand) && !text.includes("\n") && sourceCode.getCommentsInside(pattern).length == 0
        const fix = simple ? (fixer) => fixer.replaceTextRange(range, sorted.join(", ")) : null
        report(pattern, "kinds_order", {method, expected: `{${sorted.join(", ")}}`}, fix)
      }
    }

    return {
      Program(program) {
        const classes = new Map()
        const namespaces = new Map()
        const interfaces = new Map()

        for (const [index, stmt] of program.body.entries()) {
          const decl = unwrap(stmt)
          if (decl == null) {
            continue
          }
          const entry = {decl, index, exported: is_exported(decl)}
          if (decl.type == "ClassDeclaration" && decl.id != null) {
            classes.set(decl.id.name, entry)
          } else if (decl.type == "TSModuleDeclaration" && decl.id.type == "Identifier" && decl.kind == "namespace") {
            namespaces.set(decl.id.name, entry)
          } else if (decl.type == "TSInterfaceDeclaration") {
            interfaces.set(decl.id.name, entry)
          }
        }

        const base_name = (cls) => cls.superClass?.type == "Identifier" ? cls.superClass.name : null

        const members = (cls) => cls.body.body
        const declared = (cls, name) => members(cls).find((member) => member.type == "PropertyDefinition" && member.declare &&
          !member.computed && member.key.type == "Identifier" && member.key.name == name)
        const static_statements = (cls) => members(cls).filter((member) => member.type == "StaticBlock").flatMap((block) => block.body)

        // `this.method<...>(...)` calls in static blocks.
        const model_calls = (cls) => {
          const calls = []
          for (const stmt of static_statements(cls)) {
            const expr = stmt.type == "ExpressionStatement" ? stmt.expression : null
            if (expr?.type == "CallExpression" && expr.callee.type == "MemberExpression" && expr.callee.object.type == "ThisExpression" &&
                !expr.callee.computed && model_methods.has(expr.callee.property.name)) {
              calls.push(expr)
            }
          }
          return calls
        }

        // `this.prototype.default_view = View`
        const default_view = (cls) => {
          for (const stmt of static_statements(cls)) {
            const expr = stmt.type == "ExpressionStatement" ? stmt.expression : null
            if (expr?.type == "AssignmentExpression" && entity_name(expr.left) == "this.prototype.default_view" && expr.right.type == "Identifier") {
              return expr.right
            }
          }
          return null
        }

        const has_model_features = (name, cls) => {
          return declared(cls, "properties") != null || model_calls(cls).length != 0 || namespaces.has(name) ||
            interfaces.get(name)?.decl.extends.some((heritage) => entity_name(heritage)?.endsWith(".Attrs")) === true
        }

        const is_model = (() => {
          const cache = new Map()
          const visit = (name, seen) => {
            if (cache.has(name)) {
              return cache.get(name)
            }
            const cls = classes.get(name)?.decl
            if (cls == null || seen.has(name)) {
              return false
            }
            seen.add(name)
            const base = base_name(cls)
            const result = base != null && (roots.has(base) || visit(base, seen) || has_model_features(name, cls))
            cache.set(name, result)
            return result
          }
          return (name) => visit(name, new Set())
        })()

        for (const [name, {decl: cls, index, exported}] of classes) {
          const base = base_name(cls)
          if (base == null || !is_model(name)) {
            continue
          }

          const report = (node, messageId, data = {}, fix = null) => context.report({node, messageId, data: {name, base, ...data}, fix})

          // namespace
          const ns = namespaces.get(name)
          if (ns == null) {
            report(cls.id, "namespace")
          } else {
            const types = new Map()
            if (ns.decl.body?.type == "TSModuleBlock") {
              for (const stmt of ns.decl.body.body) {
                const decl = unwrap(stmt)
                if (decl?.type == "TSTypeAliasDeclaration") {
                  types.set(decl.id.name, decl)
                }
              }
            }

            const attrs = types.get("Attrs")
            if (attrs == null || entity_name(attrs.typeAnnotation) != "p.AttrsOf" ||
                entity_name(attrs.typeAnnotation.typeArguments?.params[0]) != "Props") {
              report(attrs ?? ns.decl.id, "attrs")
            }

            const props = types.get("Props")
            if (props == null || !refers_to(props.typeAnnotation, `${base}.Props`)) {
              report(props ?? ns.decl.id, "props")
            }

            // Only references to other models' `Visuals` can be verified.
            const visuals = types.get("Visuals")
            if (visuals != null) {
              const first = first_operand(visuals.typeAnnotation)
              const actual = first?.type == "TSTypeReference" ? entity_name(first) : null
              if (actual != null && /^[A-Z]\w*\.Visuals$/.test(actual) && actual != `${base}.Visuals`) {
                report(first, "visuals", {actual})
              }
            }

            if (exported && !ns.exported) {
              report(ns.decl.id, "export", {kind: "namespace"})
            }
          }

          // interface
          const iface = interfaces.get(name)
          if (iface == null) {
            report(cls.id, "interface")
          } else {
            if (!iface.decl.extends.some((heritage) => entity_name(heritage) == `${name}.Attrs`)) {
              report(iface.decl.id, "interface_attrs")
            }
            if (exported && !iface.exported) {
              report(iface.decl.id, "export", {kind: "interface"})
            }
          }

          // order
          if (ns != null && iface != null && !(ns.index < iface.index && iface.index < index)) {
            report(cls.id, "order")
          }

          // declare properties: Model.Props
          const properties = declared(cls, "properties")
          if (properties == null || !refers_to(properties.typeAnnotation?.typeAnnotation, `${name}.Props`)) {
            report(properties ?? cls.id, "properties")
          }

          // this.define<Model.Props>(...), etc.
          for (const call of model_calls(cls)) {
            for (const arg of call.typeArguments?.params ?? []) {
              const actual = entity_name(first_operand(arg))
              const match = actual?.match(/^([A-Z]\w*)\.(Props|Mixins|Internal|Visuals)$/)
              if (match != null && match[1] != name) {
                report(arg, "type_arg", {method: call.callee.property.name, actual: type_text(arg), member: match[2]})
              }
            }
            check_definitions(call, report)
          }

          // default_view and __view_type__
          const view = default_view(cls)
          if (view != null) {
            const view_type = declared(cls, "__view_type__")
            if (entity_name(view_type?.typeAnnotation?.typeAnnotation) != view.name) {
              report(view_type ?? cls.id, "view_type", {view: view.name})
            }
            const view_cls = classes.get(view.name)?.decl
            if (view_cls != null) {
              const model = declared(view_cls, "model")
              if (entity_name(model?.typeAnnotation?.typeAnnotation) != name) {
                report(model ?? view_cls.id, "view_model", {view: view.name})
              }
            }
          }
        }
      },
    }
  },
}

const unparen = (expr) => {
  while (expr.type == "ParenthesizedExpression" || expr.type == "TSNonNullExpression" || expr.type == "TSAsExpression") {
    expr = expr.expression
  }
  return expr
}

const is_function = (node) => {
  return node.type == "FunctionDeclaration" || node.type == "FunctionExpression" || node.type == "ArrowFunctionExpression"
}

// Is `expr` a side effect free reference, like `x`, `this.x` or `a.b[0]`?
const is_reference = (expr) => {
  expr = unparen(expr)
  switch (expr.type) {
    case "Identifier":
    case "ThisExpression":
      return true
    case "MemberExpression":
      return !expr.optional && is_reference(expr.object) &&
        (!expr.computed || expr.property.type == "Literal" || is_reference(expr.property))
    default:
      return false
  }
}

// Root identifier of a reference (`a` in `a.b[0]`), or `null` for `this.*`.
const reference_root = (expr) => {
  expr = unparen(expr)
  while (expr.type == "MemberExpression") {
    expr = unparen(expr.object)
  }
  return expr.type == "Identifier" ? expr : null
}

// Calls `visit(node, parent)` for each node under `node`, not descending into `skip(node)` nodes.
const walk = (node, visit, skip = () => false) => {
  const visit_node = (child, parent) => {
    if (child == null || typeof child.type != "string") {
      return
    }
    visit(child, parent)
    if (!skip(child)) {
      walk_children(child)
    }
  }
  const walk_children = (node) => {
    for (const key in node) {
      if (key == "parent" || key == "range" || key == "loc") {
        continue
      }
      const value = node[key]
      if (Array.isArray(value)) {
        for (const item of value) {
          visit_node(item, node)
        }
      } else if (value != null && typeof value == "object") {
        visit_node(value, node)
      }
    }
  }
  walk_children(node)
}

// Is `node` written to (assigned, updated, deleted or a destructuring target)?
const is_written = (node) => {
  let child = node
  let {parent} = node
  while (parent?.type == "ParenthesizedExpression" || parent?.type == "TSNonNullExpression" || parent?.type == "TSAsExpression") {
    child = parent
    parent = parent.parent
  }
  switch (parent?.type) {
    case "AssignmentExpression":
      return parent.left == child
    case "UpdateExpression":
      return true
    case "UnaryExpression":
      return parent.operator == "delete"
    case "ForInStatement":
    case "ForOfStatement":
      return parent.left == child
    case "ArrayPattern":
    case "RestElement":
    case "AssignmentPattern":
      return true
    case "Property":
      return parent.value == child && parent.parent?.type == "ObjectPattern"
    default:
      return false
  }
}

// Methods that change arrays, typed arrays, sets and maps in place.
const mutators = new Set(["push", "pop", "shift", "unshift", "splice", "fill", "copyWithin", "reverse", "sort", "set", "add", "delete", "clear"])

/**
 * Disallow messages of `assert()`, `assert_debug()` and `assert_not_null()`
 * from `core/util/assert` that need to be computed, e.g. template literals
 * with substitutions, concatenations or function calls.
 *
 * Arguments are evaluated before the call, so the message is computed even
 * when the assertion holds, which is costly in hot paths. Use an explicit
 * `if (...) { throw new AssertionError(...) }` instead.
 *
 * Literals, template literals without substitutions and plain references
 * (e.g. `message` or `this.message`) are allowed.
 */
const assert_message = {
  meta: {
    type: "problem",
    messages: {
      computed: "The message of `{{name}}()` is computed even when the assertion holds. Use `if ({{condition}}) { throw new AssertionError(...) }` instead.",
    },
    schema: [],
  },
  create(context) {
    const {sourceCode} = context
    const filename = context.physicalFilename ?? context.filename
    const functions = new Set(["assert", "assert_debug", "assert_not_null"])

    const imported_name = (id) => {
      for (let scope = sourceCode.getScope(id); scope != null; scope = scope.upper) {
        const variable = scope.set.get(id.name)
        if (variable != null) {
          const [def] = variable.defs
          if (variable.defs.length != 1 || def.type != "ImportBinding" || def.node.type != "ImportSpecifier" ||
              !is_lib_module(filename, def.parent.source.value, "core/util/assert")) {
            return null
          }
          return def.node.imported.name ?? def.node.imported.value
        }
      }
      return null
    }

    const is_cheap = (expr) => {
      expr = unparen(expr)
      return (expr.type == "Literal") || (expr.type == "TemplateLiteral" && expr.expressions.length == 0) || is_reference(expr)
    }

    return {
      CallExpression(node) {
        const {callee, arguments: args} = node
        if (callee.type != "Identifier" || args.length < 2 || args[1].type == "SpreadElement" || is_cheap(args[1])) {
          return
        }
        const name = imported_name(callee)
        if (name == null || !functions.has(name)) {
          return
        }
        const condition = name == "assert_not_null" ? "value == null" : "!condition"
        context.report({node: args[1], messageId: "computed", data: {name: callee.name, condition}})
      },
    }
  },
}

/**
 * Enforce caching of the length of the iterated collection in `for` loops,
 * i.e. `for (let i = 0, n = xs.length; i < n; i++)` instead of
 * `for (let i = 0; i < xs.length; i++)`, which evaluates `xs.length`
 * on every iteration.
 *
 * All reads of `ref.length` in the loop's test are considered, regardless of
 * the shape of the test (e.g. `i + 1 < xs.length`, `i < xs.length - 1` or
 * `i < xs.length && !done`), where `ref` is a side effect free reference
 * (e.g. `xs` or `this.xs`). Reads that the test may skip (e.g. the right
 * side of `&&`) are ignored if the test refers to `ref` or any part of it
 * elsewhere, e.g. `obj != null && i < obj.xs.length` or
 * `j < m && i < xss[j].length`, because the guard may be needed. Loops
 * that (visibly) change the collection or the reference are skipped, e.g.
 * loops that call `xs.push()` or assign to `xs`. Changes by other means
 * (e.g. indirectly through a method call) aren't detected, as such code
 * isn't acceptable in the codebase anyway.
 *
 * The fix appends `n = ref.length` to the loop's `let` declaration, if
 * `n` (or `n_<index>` otherwise) isn't used in the enclosing function. Tests
 * that read lengths of multiple collections have to be fixed manually.
 */
const loop_length = {
  meta: {
    type: "suggestion",
    fixable: "code",
    messages: {
      length: "`{{ref}}.length` is evaluated on every iteration. Cache it, e.g. `for (let {{index}} = ..., {{n}} = {{ref}}.length; ...; ...)`.",
    },
    schema: [],
  },
  create(context) {
    const {sourceCode} = context

    const text = (node) => sourceCode.getText(unparen(node))

    // Does `loop` (visibly) change `ref` or the collection it refers to?
    const is_changed = (loop, ref) => {
      const ref_text = text(ref)
      // `xs`, `this.xs`, `this` in `this.xs`, etc.
      const prefixes = new Set()
      for (let expr = unparen(ref); ; expr = unparen(expr.object)) {
        prefixes.add(text(expr))
        if (expr.type != "MemberExpression") {
          break
        }
      }
      // References used as indices, e.g. `i` in `xs[i].length` or `state.row` in `xs[state.row].length`.
      for (const part of parts(ref)) {
        prefixes.add(part)
      }
      let changed = false
      walk(loop, (node) => {
        if (changed) {
          return
        }
        if ((node.type == "Identifier" || node.type == "MemberExpression") && is_written(node)) {
          const written = text(node)
          // Writes to `xs`, `this.xs`, `xs.length` or `this`.
          if (prefixes.has(written) || written == `${ref_text}.length`) {
            changed = true
          }
        } else if (node.type == "CallExpression") {
          const callee = unparen(node.callee)
          if (callee.type == "MemberExpression" && !callee.computed && callee.property.type == "Identifier" &&
              mutators.has(callee.property.name) && text(callee.object) == ref_text) {
            changed = true
          }
        }
      })
      return changed
    }

    const is_property_name = (node, parent) => {
      return parent?.type == "MemberExpression" && parent.property == node && !parent.computed
    }

    // Texts of all references that `ref` consists of, e.g. `xs[state.row]`, `xs`,
    // `state.row` and `state` in `xs[state.row]`, excluding `this`.
    const parts = (ref) => {
      const result = new Set([text(ref)])
      walk(ref, (node, parent) => {
        if ((node.type == "Identifier" && !is_property_name(node, parent)) || node.type == "MemberExpression") {
          result.add(text(node))
        }
      })
      return result
    }

    // May `node` not be evaluated when `test` is evaluated, e.g. the right side of `&&`?
    const is_conditional = (node, test) => {
      for (let child = node, parent = node.parent; child != test && parent != null; child = parent, parent = parent.parent) {
        if ((parent.type == "LogicalExpression" && parent.right == child) ||
            (parent.type == "ConditionalExpression" && parent.test != child)) {
          return true
        }
      }
      return false
    }

    const contains = (outer, inner) => outer.range[0] <= inner.range[0] && inner.range[1] <= outer.range[1]

    // Does `test` refer to `ref` or any part of it, outside of `reads`?
    const is_guarded = (test, ref, reads) => {
      const names = parts(ref)
      let guarded = false
      const visit = (node, parent) => {
        if (guarded || !((node.type == "Identifier" && !is_property_name(node, parent)) || node.type == "MemberExpression")) {
          return
        }
        if (names.has(text(node)) && !reads.some((read) => contains(read, node))) {
          guarded = true
        }
      }
      visit(test, test.parent)
      walk(test, visit)
      return guarded
    }

    // Reads of `ref.length` in the loop's test, grouped by `ref`.
    const length_reads = (test) => {
      const reads = new Map()
      const visit = (node) => {
        if (node.type == "MemberExpression") {
          if (!node.computed && !node.optional && node.property.name == "length" && is_reference(node.object) && !is_written(node)) {
            const key = text(node.object)
            reads.set(key, [...(reads.get(key) ?? []), node])
          }
        }
      }
      visit(test)
      if (!is_function(test)) {
        walk(test, visit, is_function)
      }
      // Hoisting a read that may be skipped is safe only if nothing in the test guards it.
      return [...reads.values()].filter((nodes) => {
        return !nodes.some((node) => is_conditional(node, test)) || !is_guarded(test, nodes[0].object, nodes)
      })
    }

    const enclosing_function = (node) => {
      for (let parent = node.parent; parent != null; parent = parent.parent) {
        if (is_function(parent)) {
          return parent
        }
      }
      return sourceCode.ast
    }

    const identifiers = new Map()
    const used_identifiers = (fn) => {
      let names = identifiers.get(fn)
      if (names == null) {
        names = new Set(sourceCode.getTokens(fn).filter((token) => token.type == "Identifier").map((token) => token.value))
        identifiers.set(fn, names)
      }
      return names
    }

    // Names introduced by fixes, per loop.
    const introduced = new Map()

    return {
      ForStatement(node) {
        const {init, test} = node
        if (test == null) {
          return
        }
        const reads = length_reads(test).filter(([length]) => !is_changed(node, length.object))
        if (reads.length == 0) {
          return
        }

        const declared = init?.type == "VariableDeclaration" ? init.declarations[0].id : null
        const index = declared?.type == "Identifier" ? declared.name : "i"

        let n = "n"
        let fix = null
        if (init?.type == "VariableDeclaration" && init.kind == "let" && reads.length == 1) {
          const [lengths] = reads
          const used = used_identifiers(enclosing_function(node))
          const taken = (name) => {
            if (used.has(name)) {
              return true
            }
            for (let parent = node.parent; parent != null && !is_function(parent); parent = parent.parent) {
              if (introduced.get(parent) == name) {
                return true
              }
            }
            return false
          }
          const name = ["n", `n_${index}`].find((name) => !taken(name))
          if (name != null) {
            n = name
            introduced.set(node, name)
            fix = (fixer) => [
              fixer.insertTextAfter(init, `, ${name} = ${text(lengths[0])}`),
              ...lengths.map((length) => fixer.replaceText(length, name)),
            ]
          }
        }

        for (const [length] of reads) {
          context.report({
            node: length,
            messageId: "length",
            data: {ref: text(length.object), index, n},
            fix,
          })
        }
      },
    }
  },
}

/**
 * Disallow reading the same indexed element (e.g. `xs[i]`), where `i` is
 * the index of the enclosing `for` loop, many times in the loop's body.
 * Read it once into a local, e.g. `const xi = xs[i]`, instead.
 *
 * Loops that write to the collection (e.g. `xs[j] = ...` or `xs.splice()`),
 * to the reference itself or to the index in the body are skipped. Reads in
 * nested functions aren't counted.
 *
 * Options: `{min: number}`, the number of reads to report (default: 3).
 */
const repeated_index = {
  meta: {
    type: "suggestion",
    messages: {
      repeated: "`{{element}}` is read {{count}} times in this loop. Read it once, e.g. `const {{local}} = {{element}}`.",
    },
    schema: [{
      type: "object",
      properties: {
        min: {type: "integer", minimum: 2},
      },
      additionalProperties: false,
    }],
  },
  create(context) {
    const {sourceCode} = context
    const min = context.options[0]?.min ?? 3

    const text = (node) => sourceCode.getText(unparen(node))

    const declared_indices = (init) => {
      if (init?.type == "VariableDeclaration") {
        return init.declarations.map((decl) => decl.id).filter((id) => id.type == "Identifier").map((id) => id.name)
      } else if (init?.type == "AssignmentExpression" && init.left.type == "Identifier") {
        return [init.left.name]
      } else {
        return []
      }
    }

    const local_name = (element) => {
      const root = reference_root(element.object)
      const base = root != null ? root.name : "value"
      const index = unparen(element.property).name
      return base.length == 1 && index.length == 1 ? `${base}${index}` : `${base}_${index}`
    }

    return {
      ForStatement(node) {
        const indices = new Set(declared_indices(node.init))
        if (indices.size == 0) {
          return
        }

        const reads = new Map()          // "xs[i]" -> [nodes]
        const written = new Set()        // "xs", "this.xs", ... (written as a whole or by element)
        const written_indices = new Set()


        walk(node.body, (child) => {
          if (child.type == "Identifier" && indices.has(child.name) && is_written(child)) {
            written_indices.add(child.name)
          } else if (child.type == "CallExpression") {
            const callee = unparen(child.callee)
            if (callee.type == "MemberExpression" && !callee.computed && callee.property.type == "Identifier" &&
                mutators.has(callee.property.name)) {
              written.add(text(callee.object))
            }
          } else if (child.type == "MemberExpression") {
            if (is_written(child)) {
              // Element writes (`xs[...] = ...`) change `xs`, other writes (`this.xs = ...`) change `this.xs`.
              written.add(text(child.computed ? child.object : child))
              return
            }
            const property = unparen(child.property)
            if (child.computed && !child.optional && property.type == "Identifier" && indices.has(property.name) &&
                is_reference(child.object)) {
              const key = text(child)
              const nodes = reads.get(key)
              if (nodes != null) {
                nodes.push(child)
              } else {
                reads.set(key, [child])
              }
            }
          }
        }, is_function)

        for (const [key, nodes] of reads) {
          const [first] = nodes
          const property = unparen(first.property).name
          if (nodes.length < min || written_indices.has(property)) {
            continue
          }
          // A write to the collection or to any of its prefixes (e.g. `this.xs = ...` for `this.xs.ys[i]`).
          const object = text(first.object)
          if ([...written].some((target) => object == target || object.startsWith(`${target}.`) || object.startsWith(`${target}[`))) {
            continue
          }
          context.report({
            node: first,
            messageId: "repeated",
            data: {element: key, count: nodes.length, local: local_name(first)},
          })
        }
      },
    }
  },
}

/**
 * Enforce `sort()` and `sorted()` from `core/util/array` for sorting
 * numbers or strings in their natural order, i.e. `.sort()` without a
 * comparator or with `(a, b) => a - b`:
 *
 *   - `xs.sort()` as a statement becomes `sort(xs)` (in place, returns
 *     nothing),
 *   - `xs.sort()` whose result is used becomes `sorted(xs)` (a copy),
 *   - `[...xs].sort()`, `xs.slice().sort()` and `Array.from(xs).sort()`
 *     become `sorted(xs)` (a copy).
 *
 * Code that uses both the result and the array sorted in place is out of
 * scope, as relying on the mutation there is unclear anyway. Sorting with
 * other comparators is allowed.
 *
 * The fix is applied to the whole file at once, adding missing imports
 * and skipping names that resolve to other bindings.
 */
const natural_sort = {
  meta: {
    type: "suggestion",
    fixable: "code",
    messages: {
      sort: "Use `sort()` from `core/util/array` to sort in natural order in place.",
      sorted: "Use `sorted()` from `core/util/array` to get a copy sorted in natural order.",
    },
    schema: [],
  },
  create(context) {
    const {sourceCode} = context
    const filename = context.physicalFilename ?? context.filename

    const is_identifier = (node, name) => node?.type == "Identifier" && (name == null || node.name == name)

    // `(a, b) => a - b` or `function(a, b) { return a - b }`
    const is_natural_comparator = (fn) => {
      if (fn.type != "ArrowFunctionExpression" && fn.type != "FunctionExpression") {
        return false
      }
      const [a, b] = fn.params
      if (fn.params.length != 2 || !is_identifier(a) || !is_identifier(b)) {
        return false
      }
      let {body} = fn
      if (body.type == "BlockStatement") {
        const [stmt] = body.body
        if (body.body.length != 1 || stmt.type != "ReturnStatement" || stmt.argument == null) {
          return false
        }
        body = stmt.argument
      }
      body = unparen(body)
      return body.type == "BinaryExpression" && body.operator == "-" &&
        is_identifier(unparen(body.left), a.name) && is_identifier(unparen(body.right), b.name)
    }

    const is_global_array = (node) => {
      if (!is_identifier(node, "Array")) {
        return false
      }
      for (let scope = sourceCode.getScope(node); scope != null; scope = scope.upper) {
        const variable = scope.set.get("Array")
        if (variable != null && variable.defs.length != 0) {
          return false
        }
      }
      return true
    }

    // `xs` of `[...xs]`, `xs.slice()` or `Array.from(xs)`, otherwise `null`.
    const copied = (expr) => {
      expr = unparen(expr)
      if (expr.type == "ArrayExpression" && expr.elements.length == 1 && expr.elements[0]?.type == "SpreadElement") {
        return expr.elements[0].argument
      }
      if (expr.type == "CallExpression" && !expr.optional && expr.callee.type == "MemberExpression" &&
          !expr.callee.computed && !expr.callee.optional) {
        const {object, property} = expr.callee
        if (property.name == "slice" && expr.arguments.length == 0) {
          return object
        }
        if (property.name == "from" && is_global_array(object) && expr.arguments.length == 1 &&
            expr.arguments[0].type != "SpreadElement") {
          return expr.arguments[0]
        }
      }
      return null
    }

    const problems = []

    return {
      CallExpression(node) {
        const {callee, arguments: args} = node
        if (node.optional || callee.type != "MemberExpression" || callee.computed || callee.optional ||
            callee.property.name != "sort" || callee.object.type == "ThisExpression" || callee.object.type == "Super") {
          return
        }
        if (!(args.length == 0 || (args.length == 1 && is_natural_comparator(args[0])))) {
          return
        }
        // `sort()` returns nothing, so use it only when the result isn't used.
        const source = copied(callee.object)
        const query = source != null || node.parent.type != "ExpressionStatement" ? "sorted" : "sort"
        const target = source ?? callee.object
        const fixable = resolves_to_import(sourceCode, filename, node, query, "core/util/array")
        problems.push({node, query, replacement: `${query}(${sourceCode.getText(target)})`, fixable})
      },
      "Program:exit"(program) {
        const fixable = problems.filter((problem) => problem.fixable)
        const fixer_fn = (fixer) => [
          ...fixable.map(({node, replacement}) => fixer.replaceText(node, replacement)),
          ...import_fixes(fixer, sourceCode, filename, program, "core/util/array", fixable.map((problem) => problem.query)),
        ]
        // Attach the (whole file) fix to the first fixable problem only.
        let fix_used = false
        for (const problem of problems) {
          let fix = undefined
          if (problem.fixable && !fix_used) {
            fix_used = true
            fix = fixer_fn
          }
          context.report({node: problem.node, messageId: problem.query, fix})
        }
      },
    }
  },
}

/**
 * Enforce strict (in)equality in `typeof` comparisons, i.e. `typeof x === "undefined"`
 * instead of `typeof x == "undefined"`. Loose (in)equality is still allowed elsewhere,
 * e.g. in `x == null`.
 *
 * The fix replaces the operator, which is safe because `typeof` always yields a string.
 */
const typeof_comparison = {
  meta: {
    type: "suggestion",
    fixable: "code",
    messages: {
      loose: "Use `{{strict}}` instead of `{{loose}}` when comparing the result of `typeof`.",
    },
    schema: [],
  },
  create(context) {
    const {sourceCode} = context
    const is_typeof = (expr) => {
      expr = unparen(expr)
      return expr.type == "UnaryExpression" && expr.operator == "typeof"
    }

    return {
      BinaryExpression(node) {
        const {operator: loose, left, right} = node
        if (!(loose == "==" || loose == "!=") || !(is_typeof(left) || is_typeof(right))) {
          return
        }
        const strict = `${loose}=`
        const [start, end] = [left.range[1], right.range[0]]
        const offset = sourceCode.text.slice(start, end).indexOf(loose)
        context.report({
          node,
          messageId: "loose",
          data: {loose, strict},
          fix: offset == -1 ? null : (fixer) => fixer.replaceTextRange([start + offset, start + offset + loose.length], strict),
        })
      },
    }
  },
}

/**
 * Disallow `typeof x === "undefined"` checks on values that are always declared, i.e.
 * local (non-ambient) variables and parameters, `this.x` and members of those. `typeof`
 * is only needed for globals that may not exist at runtime (e.g. `typeof document`)
 * or for feature detection on such globals (e.g. `typeof Uint8Array.fromBase64`).
 *
 * The fix rewrites the check as `x === undefined` (or `x !== undefined`), which is
 * equivalent. Prefer `x == null` or `??` where `null` is handled the same way.
 */
const typeof_undefined = {
  meta: {
    type: "suggestion",
    fixable: "code",
    messages: {
      declared: "`{{name}}` is always declared. Use `{{replacement}}` instead of `typeof`.",
    },
    schema: [],
  },
  create(context) {
    const {sourceCode} = context

    const is_ambient = (def) => {
      for (let node = def.node; node != null; node = node.parent) {
        if (node.declare === true) {
          return true
        }
      }
      return false
    }

    // Is `id` bound to a local, non-ambient declaration?
    const is_declared = (id) => {
      for (let scope = sourceCode.getScope(id); scope != null; scope = scope.upper) {
        const variable = scope.set.get(id.name)
        if (variable != null) {
          return variable.defs.length != 0 && !variable.defs.some(is_ambient)
        }
      }
      return false
    }

    const root_of = (expr) => {
      expr = unparen(expr)
      while (expr.type == "MemberExpression") {
        expr = unparen(expr.object)
      }
      return expr
    }

    const is_typeof = (expr) => {
      expr = unparen(expr)
      return expr.type == "UnaryExpression" && expr.operator == "typeof"
    }
    const is_undefined_str = (expr) => {
      expr = unparen(expr)
      return expr.type == "Literal" && expr.value == "undefined"
    }

    return {
      BinaryExpression(node) {
        const {operator, left, right} = node
        if (!(operator == "===" || operator == "!==" || operator == "==" || operator == "!=")) {
          return
        }
        const typeof_expr = is_typeof(left) && is_undefined_str(right) ? unparen(left) :
                            is_typeof(right) && is_undefined_str(left) ? unparen(right) : null
        if (typeof_expr == null) {
          return
        }
        const {argument} = typeof_expr
        const root = root_of(argument)
        if (!(root.type == "ThisExpression" || (root.type == "Identifier" && is_declared(root)))) {
          return
        }
        const name = sourceCode.getText(argument)
        const replacement = `${name} ${operator.startsWith("!") ? "!==" : "==="} undefined`
        context.report({
          node,
          messageId: "declared",
          data: {name, replacement},
          fix: (fixer) => fixer.replaceText(node, replacement),
        })
      },
    }
  },
}

/**
 * Enforce number line order of range checks, i.e. of two adjacent comparisons
 * in an `&&` or `||` chain, that bound the same value from both sides:
 *
 *   - inside of a range: `0 < x && x < 1` instead of `x > 0 && x < 1`
 *     or `x < 1 && x > 0`,
 *   - outside of a range: `x < 0 || 1 < x` instead of `x < 0 || x > 1`
 *     or `x > 1 || x < 0`.
 *
 * Other comparisons, e.g. a sole `x > 0`, aren't considered, nor are pairs
 * that compare different values with the same bound, e.g. `x > 0 && y < 0`
 * or `dx < tol && dy > tol`.
 *
 * Comparisons aren't reordered if the second one indexes into a collection,
 * because the first one may guard it (e.g. `i < n && xs[i] < i` or
 * `i < xs.length && xs[0].start < i`). The fix is available if it can't
 * change the order of side effects, i.e. comparisons are only swapped or
 * reordered if they have no side effects.
 */
const inequality_order = {
  meta: {
    type: "suggestion",
    fixable: "code",
    messages: {
      order: "Use number line order in range checks, i.e. `{{replacement}}`.",
    },
    schema: [],
  },
  create(context) {
    const {sourceCode} = context

    const text = (node) => sourceCode.getText(unparen(node))

    const is_constant = (expr) => {
      expr = unparen(expr)
      return expr.type == "Literal" || (expr.type == "UnaryExpression" && is_constant(expr.argument))
    }

    const some = (node, predicate) => {
      let found = predicate(node)
      walk(node, (child) => {
        found ||= predicate(child)
      })
      return found
    }

    const impure = new Set([
      "CallExpression", "NewExpression", "AssignmentExpression", "UpdateExpression", "AwaitExpression",
      "YieldExpression", "TaggedTemplateExpression", "ImportExpression",
    ])
    const is_pure = (expr) => !some(expr, (node) => impure.has(node.type))
    const is_indexing = (expr) => some(expr, (node) => node.type == "MemberExpression" && node.computed)

    // Normalizes a comparison to `lo < hi` or `lo <= hi`.
    const comparison = (expr) => {
      const node = unparen(expr)
      if (node.type != "BinaryExpression" || !["<", "<=", ">", ">="].includes(node.operator)) {
        return null
      }
      const {operator, left, right} = node
      const flipped = operator.startsWith(">")
      const [lo, hi] = flipped ? [right, left] : [left, right]
      // Take the source around the operator, to preserve any parentheses.
      const [start, end] = node.range
      const between = sourceCode.text.slice(left.range[1], right.range[0])
      const offset = left.range[1] + between.indexOf(operator)
      const left_text = sourceCode.text.slice(start, offset).trim()
      const right_text = sourceCode.text.slice(offset + operator.length, end).trim()
      const ordered = flipped ? `${right_text} ${operator == ">" ? "<" : "<="} ${left_text}` : sourceCode.getText(node)
      return {
        node, lo, hi, flipped, ordered,
        right,
        movable: !flipped || (is_pure(node) && !/\/[/*]/.test(between)),
      }
    }

    // The value bounded from both sides, as `{lower, upper}` comparisons, i.e. `_ < x` and `x < _`.
    const find_range = (a, b) => {
      const candidates = []
      for (const [lower, upper] of [[a, b], [b, a]]) {
        const is_bound = lower.hi == lower.right && upper.lo == upper.right
        if (text(lower.hi) == text(upper.lo) && !is_constant(lower.hi) && !is_bound) {
          candidates.push({lower, upper})
        }
      }
      // Ambiguous (e.g. `a < b && b < a`), if there's more than one.
      return candidates.length == 1 ? candidates[0] : null
    }

    const operands = (node, operator) => {
      const expr = unparen(node)
      if (expr.type == "LogicalExpression" && expr.operator == operator) {
        return [...operands(expr.left, operator), ...operands(expr.right, operator)]
      } else {
        return [expr]
      }
    }

    return {
      LogicalExpression(node) {
        const {operator} = node
        if (operator == "??") {
          return
        }
        let {parent} = node
        while (parent.type == "ParenthesizedExpression" || parent.type == "TSNonNullExpression") {
          parent = parent.parent
        }
        if (parent.type == "LogicalExpression" && parent.operator == operator) {
          return // already handled as a part of the parent
        }

        const comparisons = operands(node, operator).map(comparison)
        for (let i = 0, n = comparisons.length - 1; i < n; i++) {
          const a = comparisons[i]
          const b = comparisons[i + 1]
          const range = a != null && b != null ? find_range(a, b) : null
          if (range == null) {
            continue
          }
          const {lower, upper} = range
          const first = operator == "&&" ? lower : upper
          const reorder = first != a && !is_indexing(b.node)
          if (!reorder && !a.flipped && !b.flipped) {
            continue
          }
          const [new_a, new_b] = reorder ? [b, a] : [a, b]
          const fixable = a.movable && b.movable && (!reorder || (is_pure(a.node) && is_pure(b.node)))
          context.report({
            node: a.node,
            loc: {start: a.node.loc.start, end: b.node.loc.end},
            messageId: "order",
            data: {replacement: `${new_a.ordered} ${operator} ${new_b.ordered}`},
            fix: fixable ? (fixer) => [
              fixer.replaceText(a.node, new_a.ordered),
              fixer.replaceText(b.node, new_b.ordered),
            ] : null,
          })
          i++ // don't report overlapping pairs, the remaining ones are reported after fixing this one
        }
      },
    }
  },
}

/**
 * Require braces around bodies of `case` and `default` clauses that span multiple
 * lines, counting from the clause's colon:
 *
 *   - `case "a": return 1` is allowed, with or without braces,
 *   - `case "a":` followed by a body on the next line(s) needs braces, and so
 *     does a body that starts on the clause's line but ends on another,
 *   - `case "a":` without a body (sharing the next clause's) is allowed.
 *
 * The braces must enclose the whole body, i.e. `case "a": {...} break` is
 * reported as well.
 *
 * The fix only adds braces and line breaks, leaving re-indenting to the
 * indent rule. There's no fix if a part of the body is already in braces,
 * or if other clauses use the body's declarations.
 */
const switch_case_braces = {
  meta: {
    type: "suggestion",
    fixable: "code",
    messages: {
      missing: "Wrap the multi-line body of this `{{clause}}` clause in braces.",
      partial: "Move the whole body of this `{{clause}}` clause into the braces.",
    },
    schema: [],
  },
  create(context) {
    const {sourceCode} = context

    // Is anything declared directly in the clause used by other clauses?
    const is_shared = (clause) => {
      const [start, end] = clause.range
      return clause.consequent.some((stmt) => {
        return sourceCode.getDeclaredVariables(stmt).some((variable) => {
          return variable.scope.type == "switch" && variable.references.some(({identifier}) => {
            return identifier.range[0] < start || end < identifier.range[1]
          })
        })
      })
    }

    // The end of the body, including comments that trail it or are indented as a part of it.
    const body_end = (clause) => {
      let last = clause.consequent.at(-1)
      for (const comment of sourceCode.getCommentsAfter(last)) {
        const trailing = comment.loc.start.line == last.loc.end.line
        if (!trailing && comment.loc.start.column <= clause.loc.start.column) {
          break
        }
        last = comment
      }
      return last.range[1]
    }

    return {
      SwitchCase(node) {
        const {test, consequent} = node
        if (consequent.length == 0 || (consequent.length == 1 && consequent[0].type == "BlockStatement")) {
          return
        }

        const label = test ?? sourceCode.getFirstToken(node)
        const colon = sourceCode.getTokenAfter(label, (token) => token.value == ":")
        if (colon.loc.end.line == consequent.at(-1).loc.end.line) {
          return
        }

        const partial = consequent.some((stmt) => stmt.type == "BlockStatement")
        const fix = (fixer) => {
          const {text} = sourceCode
          const [indent] = sourceCode.lines[node.loc.start.line - 1].match(/^\s*/)
          const start = colon.range[1]
          const [space] = text.slice(start).match(/^[^\S\n]*/)
          const same_line = !text.slice(start, consequent[0].range[0]).includes("\n")
          const end = body_end(node)
          return [
            same_line
              ? fixer.replaceTextRange([start, start + space.length], ` {\n${indent}  `)
              : fixer.insertTextAfterRange([start, start], " {"),
            fixer.insertTextAfterRange([end, end], `\n${indent}}`),
          ]
        }
        context.report({
          loc: {start: node.loc.start, end: colon.loc.end},
          messageId: partial ? "partial" : "missing",
          data: {clause: test != null ? "case" : "default"},
          fix: partial || is_shared(node) ? undefined : fix,
        })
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
    "model-structure": model_structure,
    "assert-message": assert_message,
    "loop-length": loop_length,
    "repeated-index": repeated_index,
    "natural-sort": natural_sort,
    "typeof-comparison": typeof_comparison,
    "typeof-undefined": typeof_undefined,
    "inequality-order": inequality_order,
    "switch-case-braces": switch_case_braces,
  },
}
