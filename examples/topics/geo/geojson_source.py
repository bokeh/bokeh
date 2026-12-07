''' Plot point features from GeoJSON text and show their properties on hover.

.. bokeh-example-metadata::
    :title: Geojson source
    :keywords: geojson, geometry, color, map
    :apis: bokeh.models.GeometryDataSource, bokeh.plotting.figure.geometry, bokeh.plotting.show
    :sampledata: sample_geojson
    :refs:  :ref:`ug_topics_geo`
'''

from bokeh.models import GeometryDataSource
from bokeh.plotting import figure, show
from bokeh.sampledata.sample_geojson import geojson

source = GeometryDataSource(geojson)
p = figure(
    title="NHS area team locations", x_axis_label="Longitude", y_axis_label="Latitude",
    background_fill_color="#f2f5f8", tooltips=[("Organisation", "@OrganisationName")],
    tools="pan,wheel_zoom,tap,box_select,lasso_select,reset,hover,save",
)

p.geometry(source=source, size=15, color="#245995", alpha=0.85)

show(p)
