''' Define a custom Dropdown model to allow selecting current locale/language.

.. bokeh-example-metadata::
    :title: LanguageDropdown
    :keywords: translatable, text, language, dropdown
    :apis: bokeh.model.widgets.Dropdown
    :no-index:
'''

from typing import Any

from i18n import I18n

from bokeh.core.property.instance import Instance
from bokeh.core.property.override import Override
from bokeh.models.ui import TablerIcon
from bokeh.models.widgets import Dropdown


class LanguageDropdown(Dropdown):
    """ Represents a dropdown to choose between languages available from a I18n created instance.

    """
    __implementation__ = "language_dropdown.ts"

    # explicit __init__ to support Init signatures
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)

    _label = Override(default="")

    _icon = Override(default=lambda: TablerIcon(icon_name="world", size=18))

    _button_type = Override(default="default")

    i18n = Instance(I18n, help="I18n logic handler instance.")
