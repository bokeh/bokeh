import {expect} from "#framework/assertions"

import {URLCompletions} from "@bokehjs/models/widgets"
import type {FilterOptions} from "@bokehjs/models/widgets/completions"

describe("URLCompletions", () => {
  const options: Required<FilterOptions> = {
    case_sensitive: false,
    ignore_diacritics: true,
    search_strategy: "starts_with",
    max_completions: 20,
  }

  it("requests filtered completions with the current term and search options", async () => {
    const original_fetch = globalThis.fetch
    try {
      const requested: URL[] = []
      const requested_signals: AbortSignal[] = []
      globalThis.fetch = async (input, init) => {
        requested.push(input as URL)
        requested_signals.push(init?.signal as AbortSignal)
        expect(init?.credentials).to.be.equal("same-origin")
        return Response.json(["San Juan", "San Luis"])
      }
      const provider = URLCompletions.create({url: "/complete?source=cities", delay: 0})
      const signal = new AbortController().signal
      const result = await provider.provide("San", options, signal)
      expect(requested[0].searchParams.get("source")).to.be.equal("cities")
      expect(requested[0].searchParams.get("term")).to.be.equal("San")
      expect(requested[0].searchParams.get("search_strategy")).to.be.equal("starts_with")
      expect(requested[0].searchParams.get("case_sensitive")).to.be.equal("false")
      expect(requested[0].searchParams.get("ignore_diacritics")).to.be.equal("true")
      expect(requested[0].searchParams.get("max_completions")).to.be.equal("20")
      expect(requested_signals[0]).to.be.equal(signal)
      expect(result).to.be.equal({completions: ["San Juan", "San Luis"], filtered: true})
    } finally {
      globalThis.fetch = original_fetch
    }
  })

  it("rejects failed requests and responses without an array of strings", async () => {
    const original_fetch = globalThis.fetch
    try {
      const provider = URLCompletions.create({url: "/complete", delay: 0})
      const signal = new AbortController().signal
      globalThis.fetch = async () => new Response("unavailable", {status: 503})
      await expect(async () => await provider.provide("San", options, signal)).to.throw(Error, "completion request failed: 503")

      globalThis.fetch = async () => Response.json(["San Juan", 2])
      await expect(async () => await provider.provide("San", options, signal)).to.throw(Error, "completion response must be a JSON array of strings")
    } finally {
      globalThis.fetch = original_fetch
    }
  })

  it("delays nonempty terms and cancels superseded requests before fetch", async () => {
    const original_fetch = globalThis.fetch
    try {
      let requests = 0
      globalThis.fetch = async () => {
        requests += 1
        return Response.json(["San Juan"])
      }
      const provider = URLCompletions.create({url: "/complete", delay: 20})
      const controller = new AbortController()
      const pending = provider.provide("San", options, controller.signal)
      expect(requests).to.be.equal(0)
      controller.abort(new Error("cancelled"))
      await expect(async () => await pending).to.throw(Error, "cancelled")
      expect(requests).to.be.equal(0)

      await provider.provide("", options, new AbortController().signal)
      expect(requests).to.be.equal(1)
      await provider.provide("San", options, new AbortController().signal)
      expect(requests).to.be.equal(2)
    } finally {
      globalThis.fetch = original_fetch
    }
  })

  it("does not send a result limit when the widget filters completions", async () => {
    const original_fetch = globalThis.fetch
    try {
      const requested: URL[] = []
      globalThis.fetch = async (input) => {
        requested.push(input as URL)
        return Response.json(["San Juan", "San Luis"])
      }
      const provider = URLCompletions.create({url: "/complete", delay: 0, filtered: false})
      await provider.provide("San", options, new AbortController().signal)
      expect(requested[0].searchParams.has("max_completions")).to.be.false
    } finally {
      globalThis.fetch = original_fetch
    }
  })
})
