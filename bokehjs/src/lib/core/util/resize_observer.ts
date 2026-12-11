export namespace DebouncedResizeObserver {
  export type Options = {
    on_schedule?: (pending: Promise<void>) => void
  }
}

/**
 * A `ResizeObserver` wrapper that defers and coalesces notifications to the
 * next animation frame, preventing `"ResizeObserver loop completed with
 * undelivered notifications"` errors when callbacks trigger layout changes.
 */
export class DebouncedResizeObserver implements ResizeObserver {
  private readonly _observer: ResizeObserver
  private readonly _callback: ResizeObserverCallback
  private readonly _on_schedule?: (pending: Promise<void>) => void

  private _raf_id: number | null = null
  private _entries: ResizeObserverEntry[] = []
  private _pending: {
    promise: Promise<void>
    resolve: () => void
    reject: (error: unknown) => void
  } | null = null

  constructor(callback: ResizeObserverCallback, options: DebouncedResizeObserver.Options = {}) {
    this._callback = callback
    this._on_schedule = options.on_schedule
    this._observer = new ResizeObserver((entries) => this._schedule(entries))
  }

  get is_pending(): boolean {
    return this._raf_id != null
  }

  observe(target: Element, options?: ResizeObserverOptions): void {
    this._observer.observe(target, options)
  }

  unobserve(target: Element): void {
    this._observer.unobserve(target)
  }

  disconnect(): void {
    this._observer.disconnect()
    this._cancel()
  }

  private _cancel(): void {
    if (this._raf_id != null) {
      cancelAnimationFrame(this._raf_id)
      this._raf_id = null
    }
    this._entries = []
    const pending = this._pending
    if (pending != null) {
      this._pending = null
      pending.resolve()
    }
  }

  private _schedule(entries: ResizeObserverEntry[]): void {
    this._entries = entries
    if (this._raf_id != null) {
      cancelAnimationFrame(this._raf_id)
    }
    if (this._pending == null && this._on_schedule != null) {
      let resolve!: () => void
      let reject!: (error: unknown) => void
      const promise = new Promise<void>((res, rej) => {
        resolve = res
        reject = rej
      })
      this._pending = {promise, resolve, reject}
      this._on_schedule(promise)
    }
    this._raf_id = requestAnimationFrame(() => {
      this._raf_id = null
      const pending_entries = this._entries
      this._entries = []
      const pending = this._pending
      this._pending = null
      try {
        this._callback(pending_entries, this)
        pending?.resolve()
      } catch (error) {
        if (pending != null) {
          pending.reject(error)
        } else {
          throw error
        }
      }
    })
  }
}
