''' This example demonstrates the use of GeoJSON data in Bokeh to create a scatter plot.

.. bokeh-example-metadata::
    :title: Geojson source
    :keywords: geojson, geometry, color, map
    :apis: bokeh.models.GeometryDataSource, bokeh.plotting.figure.geometry, bokeh.plotting.show
    :sampledata: sample_geojson
    :refs:  :ref:`ug_topics_geo`
'''

import json

from bokeh.models import GeometryDataSource
from bokeh.plotting import figure, show
from bokeh.sampledata.sample_geojson import geojson

data = json.loads(geojson)

for i in range(len(data['features'])):
    data['features'][i]['properties']['Color'] = ['blue', 'red'][i%2]

geo_source = GeometryDataSource(data)

TOOLTIPS = [('Organisation', '@OrganisationName')]

p = figure(background_fill_color="lightgrey", tooltips=TOOLTIPS,
           tools="pan,wheel_zoom,tap,box_select,lasso_select,reset,hover,save")

p.geometry(size=15, color='Color', alpha=0.7, source=geo_source)

show(p)
