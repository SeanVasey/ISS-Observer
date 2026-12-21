"""Simplify Natural Earth's 1:50m marine regions for approximate subpoint labels."""
from json import dumps
from pathlib import Path
from sys import argv

import shapefile
from shapely.geometry import shape

features = []
with shapefile.Reader(argv[1]) as reader:
    for record in reader.shapeRecords():
        area = record.record
        if area.featurecla in ('river', 'reef'):
            continue
        label = (area.name.title() if area.name.isupper() else area.name) if area.featurecla == 'ocean' else area.name_en or area.name
        geometry = shape(record.shape).simplify(0.15)
        parts = geometry.geoms if geometry.geom_type == 'MultiPolygon' else [geometry]
        for polygon in parts:
            points = [[round(x, 2), round(y, 2)] for x, y in polygon.exterior.coords]
            features.append((polygon.area, label, points))

# Test the smallest regions first where named features overlap.
data = [[label, ring] for _, label, ring in sorted(features)]
out = Path(__file__).parents[1] / 'src/assets/marine.json'
out.write_text(dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n')
