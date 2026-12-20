import {expect} from "#framework/assertions"

import {div} from "@bokehjs/core/dom"
import {delay, paint} from "@bokehjs/core/util/defer"
import {DebouncedResizeObserver} from "@bokehjs/core/util/resize_observer"

describe("core/util/resize_observer module", () => {
  async function observed(el: Element): Promise<void> {
    await new Promise<void>((resolve) => {
      const probe = new ResizeObserver(() => {
        probe.disconnect()
        resolve()
      })
      probe.observe(el)
    })
  }

  it("should defer and coalesce resize notifications to a subsequent task", async () => {
    const el0 = div({style: {width: "50px", height: "50px"}})
    const el1 = div({style: {width: "50px", height: "50px"}})
    document.body.append(el0, el1)

    let calls = 0
    let scheduled = 0
    let last_entries: ResizeObserverEntry[] = []
    const pending: Promise<void>[] = []
    const observer = new DebouncedResizeObserver((entries) => {
      calls += 1
      last_entries = entries
    }, {
      on_schedule(promise) {
        scheduled += 1
        pending.push(promise)
      },
    })

    try {
      observer.observe(el0)
      await observed(el0)
      // Must not invoke synchronously during ResizeObserver delivery.
      expect(calls).to.be.equal(0)
      expect(scheduled).to.be.equal(1)

      await paint()
      await Promise.all(pending)
      expect(calls).to.be.equal(1)
      expect(last_entries.length).to.be.equal(1)

      el0.style.width = "100px"
      await observed(el0)
      el1.style.width = "80px"
      observer.observe(el1)
      await observed(el1)

      await Promise.all(pending)
      expect(calls).to.be.above(1)
      expect(scheduled).to.be.equal(calls)
    } finally {
      observer.disconnect()
      el0.remove()
      el1.remove()
    }
  })

  it("should coalesce repeated observations scheduled before the deferred task runs", async () => {
    const el0 = div({style: {width: "50px", height: "50px"}})
    const el1 = div({style: {width: "50px", height: "50px"}})
    document.body.append(el0, el1)

    let calls = 0
    let scheduled = 0
    const received_targets: Element[] = []
    const pending: Promise<void>[] = []
    const observer = new DebouncedResizeObserver((entries) => {
      calls += 1
      for (const entry of entries) {
        received_targets.push(entry.target)
      }
    }, {
      on_schedule(promise) {
        scheduled += 1
        pending.push(promise)
      },
    })

    try {
      observer.observe(el0)
      await observed(el0)
      observer.observe(el1)
      // Second observe triggers an initial observation before/independently; verify
      // no extra pending task is registered while one is already queued and both
      // targets are preserved across coalesced notifications.
      await observed(el1)
      await Promise.all(pending)
      expect(scheduled).to.be.equal(calls)
      expect(calls).to.be.within(1, 2)
      expect(received_targets).to.be.equal([el0, el1])
    } finally {
      observer.disconnect()
      el0.remove()
      el1.remove()
    }
  })

  it("should avoid ResizeObserver loop errors when callbacks resize the observed element", async () => {
    const el = div({style: {width: "40px", height: "40px"}})
    document.body.append(el)

    const errors: string[] = []
    const on_error = (event: ErrorEvent) => {
      errors.push(event.message)
    }
    window.addEventListener("error", on_error)

    let calls = 0
    const observer = new DebouncedResizeObserver(() => {
      calls += 1
      el.style.height = `${el.getBoundingClientRect().width + 20}px`
    })

    try {
      observer.observe(el)
      await delay(50)
      el.style.width = "120px"
      await delay(50)

      expect(calls).to.be.above(0)
      expect(el.getBoundingClientRect().height).to.be.equal(140)
      expect(errors).to.be.equal([])
    } finally {
      window.removeEventListener("error", on_error)
      observer.disconnect()
      el.remove()
    }
  })

  it("should cancel pending notifications and resolve scheduled promise on disconnect", async () => {
    const el = div({style: {width: "50px", height: "50px"}})
    document.body.append(el)

    let calls = 0
    const scheduled: Promise<void>[] = []
    const observer = new DebouncedResizeObserver(() => {
      calls += 1
    }, {
      on_schedule(promise) {
        scheduled.push(promise)
      },
    })

    try {
      observer.observe(el)
      await observed(el)

      expect(scheduled.length).to.be.equal(1)
      expect(observer.is_pending).to.be.true
      observer.disconnect()
      expect(observer.is_pending).to.be.false

      await Promise.all(scheduled)
      await paint()
      expect(calls).to.be.equal(0)
    } finally {
      observer.disconnect()
      el.remove()
    }
  })
})
