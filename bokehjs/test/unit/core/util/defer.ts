import {useFakeTimers} from "sinon"
import type {SinonFakeTimers} from "sinon"

import {expect} from "#framework/assertions"
import {delay} from "@bokehjs/core/util/defer"

describe("core/util/defer module", () => {

  describe("should implement delay() function", () => {
    let clock: SinonFakeTimers

    before_each(() => {
      clock = useFakeTimers()
    })

    after_each(() => {
      clock.restore()
    })

    async function state(promise: Promise<void>): Promise<"pending" | "resolved" | unknown> {
      let result: unknown = "pending"
      promise.then(() => result = "resolved", (error: unknown) => result = error)
      await Promise.resolve()
      await Promise.resolve()
      return result
    }

    it("which resolves after the given time", async () => {
      const promise = delay(100)
      await clock.tickAsync(99)
      expect(await state(promise)).to.be.equal("pending")
      await clock.tickAsync(1)
      expect(await state(promise)).to.be.equal("resolved")
    })

    it("which resolves after the given time, unless aborted", async () => {
      const controller = new AbortController()
      const promise = delay(100, controller.signal)
      await clock.tickAsync(100)
      expect(await state(promise)).to.be.equal("resolved")
      controller.abort() // after resolving, doesn't matter
      expect(await state(promise)).to.be.equal("resolved")
    })

    it("which rejects with the reason when aborted", async () => {
      const controller = new AbortController()
      const promise = delay(100, controller.signal)
      await clock.tickAsync(50)
      const reason = new Error("aborted")
      controller.abort(reason)
      expect(await state(promise)).to.be.equal(reason)
      expect(clock.countTimers()).to.be.equal(0)
    })

    it("which rejects immediately when already aborted", async () => {
      const reason = new Error("aborted")
      const promise = delay(100, AbortSignal.abort(reason))
      expect(await state(promise)).to.be.equal(reason)
      expect(clock.countTimers()).to.be.equal(0)
    })
  })
})
