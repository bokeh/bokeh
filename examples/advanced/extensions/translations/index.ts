import {I18n} from "./i18n"
import {LanguageDropdown} from "./language_dropdown"
import {TranslatableText, TranslatableTextView} from "./translatable_text"

import {register_models} from "@bokehjs/base"
register_models({I18n, LanguageDropdown, TranslatableText, TranslatableTextView})
