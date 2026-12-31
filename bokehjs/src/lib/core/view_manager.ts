import type {HasProps} from "./has_props"
import type {View, ViewOf, IterViews} from "./view"
import type {Options} from "core/build_views"
import {build_view} from "./build_views"

export interface ViewLookup {
  [Symbol.iterator](): IterViews
  all_views(): IterViews
  query(fn: (view: View) => boolean): IterViews
  query_one(fn: (view: View) => boolean): View | null
  find<T extends HasProps>(model: T): IterViews<ViewOf<T>>
  find_by_id(id: string): IterViews
  find_one<T extends HasProps>(model: T): ViewOf<T> | null
  find_one_by_id(id: string): View | null
  get_one<T extends HasProps>(model: T): ViewOf<T>
  get_one_by_id(id: string): View
  find_all<T extends HasProps>(model: T): ViewOf<T>[]
  find_all_by_id(id: string): View[]
  select<T extends HasProps>(models: T[]): ViewOf<T>[]
}

abstract class AbstractViewQuery implements ViewLookup {

  abstract [Symbol.iterator](): IterViews

  *all_views(): IterViews {
    yield* this.query(() => true)
  }

  private _traverse(visit: (view: View) => boolean): void {
    const visited = new Set<View>()

    function descend(view: View): boolean {
      if (visited.has(view)) {
        return true
      }

      visited.add(view)

      if (!visit(view)) {
        return false
      }

      for (const child of view.children_views()) {
        if (!descend(child)) {
          return false
        }
      }

      return true
    }

    for (const view of this) {
      if (!descend(view)) {
        return
      }
    }
  }

  *query(fn: (view: View) => boolean): IterViews {
    const query_result: View[] = []
    this._traverse((view) => {
      if (fn(view)) {
        query_result.push(view)
      }
      return true
    })
    yield* query_result
  }

  query_one(fn: (view: View) => boolean): View | null {
    let result: View | null = null
    this._traverse((view) => {
      if (fn(view)) {
        result = view
        return false
      }
      return true
    })
    return result
  }

  *find<T extends HasProps>(model: T): IterViews<ViewOf<T>> {
    yield* this.query((view) => view.model == model)
  }

  *find_by_id(id: string): IterViews {
    yield* this.query((view) => view.model.id == id)
  }

  find_one<T extends HasProps>(model: T): ViewOf<T> | null {
    return this.query_one((view) => view.model == model)
  }

  find_one_by_id(id: string): View | null {
    return this.query_one((view) => view.model.id == id)
  }

  get_one<T extends HasProps>(model: T): ViewOf<T> {
    const view = this.find_one(model)
    if (view != null) {
      return view
    } else {
      throw new Error(`cannot find a view for ${model}`)
    }
  }

  get_one_by_id(id: string): View {
    const view = this.find_one_by_id(id)
    if (view != null) {
      return view
    } else {
      throw new Error(`cannot find a view for a model with '${id}' identity`)
    }
  }

  find_all<T extends HasProps>(model: T): ViewOf<T>[] {
    return [...this.find(model)]
  }

  find_all_by_id(id: string): View[] {
    return [...this.find_by_id(id)]
  }

  select<T extends HasProps>(models: T[]): ViewOf<T>[] {
    return models.map((model) => this.find_one(model)).filter((view) => view != null)
  }
}

export class ViewQuery extends AbstractViewQuery {
  constructor(public view: View) {
    super()
  }

  *[Symbol.iterator](): IterViews {
    yield this.view
  }

  override toString(): string {
    return `ViewQuery(${this.view})`
  }
}

export class ViewManager extends AbstractViewQuery {
  protected readonly _roots: Set<View>

  constructor(roots: Iterable<View> = [], protected global?: ViewManager) {
    super()
    this._roots = new Set(roots)
  }

  override toString(): string {
    const views = [...this._roots].map((view) => `${view}`).join(", ")
    return `ViewManager(${views})`
  }

  async build_view<T extends HasProps>(model: T, parent: Options<ViewOf<T>>["parent"] = null): Promise<ViewOf<T>> {
    const view = await build_view(model, {owner: this, parent})
    if (parent == null) {
      this.add(view)
    }
    return view
  }

  get<T extends HasProps>(model: T): ViewOf<T> | null {
    for (const view of this._roots) {
      if (view.model == model) {
        return view
      }
    }
    return null
  }

  get_by_id(id: string): ViewOf<HasProps> | null {
    for (const view of this._roots) {
      if (view.model.id == id) {
        return view
      }
    }
    return null
  }

  add(view: View): void {
    this._roots.add(view)
    this.global?.add(view)
  }

  delete(view: View): void {
    this._roots.delete(view)
    this.global?.delete(view)
  }

  remove(view: View): void {
    this.delete(view)
  }

  clear(): void {
    for (const view of this) {
      view.remove()
    }
  }

  /* TODO Calling clear() may not be sufficient, see
     https://github.com/bokeh/bokeh/pull/16110#pullrequestreview-6541226917
  [Symbol.dispose](): void {
    this.clear()
  }
  */

  get roots(): View[] {
    return [...this._roots]
  }

  *[Symbol.iterator](): IterViews {
    yield* this._roots
  }
}
