export interface Class<T, Args extends any[] = any[]> {
  new (...args: Args): T
  prototype: T
}

export type Constructor<T = object> = new (...args: any[]) => T

export type AbstractConstructor<T = object> = abstract new (...args: ConstructorParameters<Constructor>) => T

export type ViewMixin<Base extends AbstractConstructor, Surface> =
  (abstract new (...args: ConstructorParameters<Base>) => Surface & InstanceType<Base>) & Omit<Base, "prototype">

export function extend(ctor: Function & {prototype: any}, ...mixins: Array<Function & {prototype: any}>): void {
  for (const mixin of mixins) {
    for (const name of Object.getOwnPropertyNames(mixin.prototype)) {
      if (name == "constructor") {
        continue
      }

      Object.defineProperty(
        ctor.prototype,
        name,
        Object.getOwnPropertyDescriptor(mixin.prototype, name) ?? Object.create(null),
      )
    }
  }
}

/**
 * Binds a method to the instance it's accessed on, e.g.:
 *
 * ```ts
 * @bind
 * protected _event_handler(event: SomeEvent): void { ... }
 * ```
 *
 * Use it for methods that are passed around unbound, i.e.:
 *
 * - callbacks that have to be removed later, e.g. with `removeEventListener()`
 *   or `model.remove_on_event()`, which requires the same function,
 * - function components used in virtual DOM, e.g. `const Title = this._title_el`
 *   and `<Title/>`, because preact calls them with its own `this` and compares
 *   them by identity, so a new function on each render would remount them.
 *
 * The bound method is created on the first access and cached on the instance,
 * so that `this.method === this.method`. The cached property is read-only, so
 * the method can't be reassigned on the instance afterwards.
 *
 * When overriding a bound method, decorate the override with `@bind` as well.
 * Otherwise the override is an ordinary method, which loses its `this` when
 * passed around unbound. The overridden method can be called as usual with
 * `super.method(...)`. Accessing it unbound via `super.method` gives a new
 * bound function on each access, so store it if its identity matters.
 */
export const bind = (target: object, key: string, descriptor: PropertyDescriptor): PropertyDescriptor => {
  const method = descriptor.value

  return {
    configurable: true,
    get(this: object) {
      const bound = method.bind(this)

      // Cache only on direct access. When accessed via `super.method` from an
      // overriding (and possibly also bound) method, `target` isn't the nearest
      // owner of `key`, so caching would shadow (or fail to redefine) the override.
      let proto: object | null = Object.getPrototypeOf(this)
      while (proto != null && !Object.hasOwn(proto, key)) {
        proto = Object.getPrototypeOf(proto)
      }

      if (proto === target) {
        Object.defineProperty(this, key, {
          value: bound,
          configurable: false,
          writable: false,
        })
      }

      return bound
    },
  }
}
