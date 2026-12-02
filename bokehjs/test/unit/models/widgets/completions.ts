import {expect} from "#framework/assertions"

import {fetch_completions} from "@bokehjs/models/widgets/completions"

describe("fetch_completions", () => {
  it("requests the current term and accepts string arrays", async () => {
    const original_fetch = globalThis.fetch
    try {
      const requested_urls: URL[] = []
      globalThis.fetch = async (input) => {
        requested_urls.push(input as URL)
        return Response.json(["alpha", "alphabet"])
      }
      const result = await fetch_completions("/complete?lang=en", "a & b", new AbortController().signal)
      expect(result).to.be.equal(["alpha", "alphabet"])
      expect(requested_urls[0].searchParams.get("lang")).to.be.equal("en")
      expect(requested_urls[0].searchParams.get("term")).to.be.equal("a & b")
    } finally {
      globalThis.fetch = original_fetch
    }
  })

  it("rejects invalid responses", async () => {
    const original_fetch = globalThis.fetch
    try {
      globalThis.fetch = async () => Response.json(["alpha", 1])
      try {
        await fetch_completions("/complete", "a", new AbortController().signal)
        throw new Error("expected an invalid response to fail")
      } catch (error) {
        expect((error as Error).message).to.be.equal("completion response must be a JSON array of strings")
      }
    } finally {
      globalThis.fetch = original_fetch
    }
  })
})
