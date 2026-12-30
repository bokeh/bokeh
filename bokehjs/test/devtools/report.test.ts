import assert from "node:assert/strict"
import {test} from "node:test"

import nunjucks from "nunjucks"

import {BrowserManager} from "./browser.js"

void test("the text layout diff menu follows the visible results", async () => {
  const executable = process.env.BOKEH_TEST_CHROMIUM
  assert.ok(executable != null, "Run node make test:devtools")

  const html = nunjucks.render("test/devtools/report.html", {
    full: true, completed: true, total: 2, failures: 1,
    results: [
      [["Line"], {existing_blf: "A", baseline: "A"}],
      [["Axis"], {existing_blf: "A", baseline: "B", failure: true}],
    ],
    layout_diff: () => ({hunks: []}),
  })
  const browser = new BrowserManager(executable)
  try {
    await browser.launch()
    const page = browser.get_page()
    await page.route("http://localhost/**", (route) => route.fulfill({contentType: "text/html", body: html}))
    await page.goto("http://localhost/integration/report?q=line")

    const menu = page.locator("#diff-view")
    const filter = page.locator("#filter")
    assert.ok(await menu.isDisabled())
    await filter.fill("")
    assert.ok(await menu.isEnabled())
    await menu.selectOption("unified")
    await filter.fill("missing")
    assert.ok(await menu.isDisabled())
    await page.getByRole("button", {name: "Clear filter"}).click()
    assert.ok(await menu.isEnabled())
    assert.equal(await menu.inputValue(), "unified")
  } finally {
    await browser.close()
  }
})
