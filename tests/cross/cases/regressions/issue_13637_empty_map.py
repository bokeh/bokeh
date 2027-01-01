# https://github.com/bokeh/bokeh/issues/13637

from bokeh.models import Selection
from bokeh.settings import settings

# Include the empty map even though it equals the default.
settings.serialize_include_defaults.set_value(True)

output = Selection(multiline_indices={})
