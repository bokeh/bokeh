''' Suggest completions provided by a JavaScript callback, e.g. fetched from a
remote server, as the user types into a text field.

The callback simulates a slow server, which searches world cities and replies
after a delay that can be adjusted with the "Latency" slider. While typing,
pending requests become stale and are cancelled, so that only the latest
reply is shown. The log on the right lists the latest requests and how they
ended.

The server finds cities containing the typed text, given the search options
(case sensitivity, ignoring diacritics, and the maximum number of completions),
so its replies are offered as they are. Other search strategies aren't
supported by the server, which then replies with all cities containing the
typed text, which are then filtered by the input.

In a real application, the callback would fetch completions, e.g.:

.. code-block:: javascript

    export default async function(args, obj, {term, options, signal}) {
      const params = new URLSearchParams({term, limit: options.max_completions ?? 100})
      const response = await fetch(`/cities?${params}`, {signal})
      return {completions: await response.json(), filtered: true}
    }

.. bokeh-example-metadata::
    :title: Autocompleteinput with completions from a callback
    :keywords: autocomplete, completions, customjs, remote, text, input
    :apis: bokeh.models.AutocompleteInput, bokeh.models.CustomJS
    :sampledata: world_cities
'''

from bokeh.io import show
from bokeh.layouts import column, row
from bokeh.models import AutocompleteInput, CustomJS, Div, Slider
from bokeh.sampledata.world_cities import data

cities = data["name"].tolist()

latency = Slider(title="Latency (ms)", start=0, end=2000, step=50, value=500, width=300)

log = Div(text="Requests will be listed here.", styles={"font-family": "monospace", "white-space": "pre"})

# Simulates a request to a server, which returns cities containing the typed
# text, after a delay.
completions = CustomJS(args=dict(cities=cities, latency=latency, log=log), code=r"""
// Waits like a request to a remote server, unless it's cancelled.
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener("abort", () => {
      clearTimeout(timer)
      reject(signal.reason)
    })
  })
}

// Lists the latest requests, newest first.
function report(log, term, status) {
  const lines = log.text.startsWith("Requests") ? [] : log.text.split("\n")
  lines.unshift(`${JSON.stringify(term).padEnd(16)} ${status}`)
  log.text = lines.slice(0, 10).join("\n")
}

export default async function({cities, latency, log}, _obj, {term, options, signal}) {
  const {case_sensitive, ignore_diacritics, search_strategy, max_completions} = options
  const start = performance.now()
  const elapsed = () => `${Math.round(performance.now() - start)} ms`

  try {
    await sleep(latency.value, signal)
  } catch (error) {
    report(log, term, "cancelled")
    throw error
  }

  const fold = (text) => {
    const normalized = text.normalize("NFD")
    const stripped = ignore_diacritics ? normalized.replace(/\p{M}/gu, "") : normalized
    return case_sensitive ? stripped : stripped.toLowerCase()
  }
  const query = fold(term)
  const found = cities.filter((city) => fold(city).includes(query))

  // Other search strategies aren't supported, so let the input filter cities.
  if (search_strategy == "includes") {
    const completions = max_completions != null ? found.slice(0, max_completions) : found
    report(log, term, `${completions.length} cities in ${elapsed()}`)
    return {completions, filtered: true}
  } else {
    report(log, term, `${found.length} cities to filter in ${elapsed()}`)
    return found
  }
}
""")

auto_complete_input = AutocompleteInput(
    title="Enter a city:",
    completions=completions,
    min_characters=1,
    max_completions=20,
    case_sensitive=False,
    width=300,
)

show(row(column(auto_complete_input, latency), log))
