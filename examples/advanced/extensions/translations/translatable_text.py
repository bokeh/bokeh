''' Define a custom BaseText model to allow translationg text for components that accept a TextLike type.

.. bokeh-example-metadata::
    :title: TranslatableText
    :keywords: translatable, text
    :apis: bokeh.model.text
    :no-index:
'''

from i18n import I18n

from bokeh.core.property.any import Any as AnyProperty
from bokeh.core.property.container import Dict
from bokeh.core.property.either import Either
from bokeh.core.property.instance import Instance
from bokeh.core.property.nullable import Nullable
from bokeh.core.property.primitive import String
from bokeh.models.text import BaseText


class TranslatableText(BaseText):
    """ Represents translatable text in contexts where text parsing is allowed.

    """
    __implementation__ = "translatable_text.ts"

    options = Dict(String, Either(Dict(String, String), Dict(String, AnyProperty)), default={}, help="""
    Dictionary with all the defined options to further config how to translate text.
    """)

    i18n = Nullable(Instance(I18n), help="""
    Allows to configure i18n logic.
    """)
