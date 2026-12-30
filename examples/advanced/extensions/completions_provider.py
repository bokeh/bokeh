''' Implement a custom provider of completions, which suggests email addresses
given a user name and a list of domains.

.. bokeh-example-metadata::
    :title: Completions provider
    :keywords: autocomplete, completions, extension, input
    :apis: bokeh.models.AutocompleteInput, bokeh.models.CompletionsProvider
'''

from bokeh.core.properties import List, String
from bokeh.io import show
from bokeh.models import AutocompleteInput, CompletionsProvider
from bokeh.util.compiler import TypeScript

CODE = """
import {CompletionsProvider} from "models/widgets/completions_provider"
import type {FilterOptions, ProvidedCompletions} from "models/widgets/completions"
import type * as p from "core/properties"

export namespace EmailCompletions {
  export type Attrs = p.AttrsOf<Props>
  export type Props = CompletionsProvider.Props & {
    domains: p.Property<string[]>
  }
}

export interface EmailCompletions extends EmailCompletions.Attrs {}

export class EmailCompletions extends CompletionsProvider {
  declare properties: EmailCompletions.Props

  static {
    this.define<EmailCompletions.Props>(({List, Str}) => ({
      domains: [ List(Str), [] ],
    }))
  }

  // Called whenever completions are offered, with the typed text, e.g. "jan@g".
  provide(term: string, _options: Required<FilterOptions>, _signal: AbortSignal): ProvidedCompletions {
    const [user] = term.split("@")
    if (user == "") {
      return []
    }
    // These are then filtered by the widget, given its search options, and
    // highlighted, e.g. "jan@g" matches "jan@gmail.com", but not "jan@posteo.de".
    return this.domains.map((d) => `${user}@${d}`)
  }
}
"""

class EmailCompletions(CompletionsProvider):
    ''' Suggest email addresses for the typed user name. '''

    __implementation__ = TypeScript(CODE)

    domains = List(String, help="""
    Domains of suggested email addresses.
    """)

email = AutocompleteInput(
    title="Email:",
    placeholder="Type a user name, e.g. jan",
    completions=EmailCompletions(domains=["gmail.com", "outlook.com", "posteo.de", "proton.me", "example.org"]),
    min_characters=1,
    restrict=False,
    search_buttons=False,
    width=300,
)

show(email)
