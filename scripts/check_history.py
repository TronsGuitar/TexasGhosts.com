"""Validate the Pages snapshot without calling the source service."""
from pathlib import Path
import json

root = Path('data')
manifest = json.loads((root/'thc_markers.json').read_text())
files = sorted((root/'history').glob('*.json'))
assert [p.name for p in files] == manifest['files']
rows = [row for path in files for row in json.loads(path.read_text())]
assert [sum(row[0]==i for row in rows) for i in range(4)] == manifest['counts']
assert len(rows) > 30000
assert len(set(row[-1] for row in rows if row[-1])) >= 254
for kind, atlas, name, lat, lon, county in rows:
    assert kind in range(4) and isinstance(atlas,int) and name
    assert 25 < lat < 37 and -107 < lon < -93
    if kind in (1,3):
        assert round(lat,2)==lat and round(lon,2)==lon
assert any(r[2]=="Old Settlers' Park" and r[-1]=='Collin' for r in rows)
assert any(r[2]=='Aldridge House' and r[0]==3 and r[-1]=='Collin' for r in rows)
print('Validated',len(rows),'Texas history records')
