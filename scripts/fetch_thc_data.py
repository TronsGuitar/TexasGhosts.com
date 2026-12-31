"""Rebuild the static index from Texas Historical Commission public GIS layers."""
import json, re, subprocess, tempfile, os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

BASE = "https://gis.thc.texas.gov/arcgis/rest/services/Historical/FeatureServer"
FIELDS = {2:"NAME,AtlasNum,LATITUDE,LONGITUDE",3:"RESNAME,AtlasNum,ADDRESS,COUNTY,LAT,LON",5:"CEMNAME,AtlasNum,County",7:"CNTY_NM,FIPS"}

def query(layer, **params):
    url = f"{BASE}/{layer}/query?" + urlencode(dict(where="1=1",f="json",**params))
    raw = subprocess.check_output(["curl","-fsSL","--retry","3","--max-time","100",url])
    result = json.loads(raw)
    if 'error' in result:
        raise ValueError(result['error'])
    return result

def download(layer):
    count = query(layer,returnCountOnly="true")["count"]
    def page(offset):
        path = cache / f"{layer}_{offset}"
        if not path.exists():
            data = query(layer,outFields="OBJECTID,"+FIELDS[layer],orderByFields="OBJECTID",
                         resultOffset=offset,resultRecordCount=1000,outSR=4326,
                         returnGeometry=str(layer in (2,3,5,7)).lower(),geometryPrecision=5,
                         maxAllowableOffset=0.001 if layer==7 else 0.0001)
            path.write_text(json.dumps(data['features']))
        return json.loads(path.read_text())
    with ThreadPoolExecutor(4) as pool:
        records = sum(pool.map(page,range(0,count,1000)),[])
    assert len({r['attributes']['OBJECTID'] for r in records}) == len(records) == count
    print(layer,count,flush=True)
    return records

tmp = tempfile.TemporaryDirectory()
cache = Path(os.getenv('THC_CACHE',tmp.name))
layers = {i:download(i) for i in FIELDS}

house = re.compile(r"\b(house|home|residence|mansion|homestead|villa|cottage)\b", re.I)
exclude = re.compile(r"\b(court|school|jail|meeting|pump|power|engine|opera|light|ware|fire|bath|boarding|customs?|funeral|nursing|poor|hotel|church|cemetery|district|post office|children'?s|orphans?|club|ice|guest|halfway|state|spring|packing|gin|smoke)\s*[- ]?(house|home)\b|\b(church|cemetery|district|school|hospital|lodge|commercial|bank|store|theater|factory|chapel|building|company|college|orphanage|inn|banking house|house of representatives|home for|home industry|home demonstration)\b",re.I)
counties = {f['attributes']['FIPS']%1000:f['attributes']['CNTY_NM'] for f in layers[7]}

# Some Atlas identifiers omit the county code. Resolve those points against
# the agency's county boundaries before rounding residential coordinates.
polygons = []
for item in layers[7]:
    rings = item['geometry']['rings']
    xs,ys = zip(*(point[:2] for ring in rings for point in ring))
    polygons.append((min(xs),max(xs),min(ys),max(ys),rings,item['attributes']['CNTY_NM']))

def locate(x,y):
    for west,east,south,north,rings,county in polygons:
        if not (west<=x<=east and south<=y<=north):
            continue
        inside = False
        for ring in rings:
            for (x1,y1),(x2,y2) in zip(ring,ring[1:]):
                if (y1>y)!=(y2>y) and x < x1+(y-y1)*(x2-x1)/(y2-y1):
                    inside = not inside
        if inside:
            return county
    return ''

rows = []
for layer in [2,3,5]:
    for feature in layers[layer]:
        a = feature['attributes']
        g = feature.get('geometry') or {}
        atlas = int(a['AtlasNum'] or 0)
        code = atlas//1000000%1000
        name = ' '.join((a.get('NAME') or a.get('RESNAME') or a.get('CEMNAME') or '').split())
        residential = bool(house.search(name) and not exclude.search(name))
        if layer == 3:
            if not residential or re.search('restrict|withheld|confidential',a['ADDRESS'] or '',re.I):
                continue
            x,y = (g.get('points') or [[a['LON'],a['LAT']]])[0][:2]
            county = a['COUNTY']
            kind = 1
        elif layer == 2:
            x,y = g.get('x',a['LONGITUDE']),g.get('y',a['LATITUDE'])
            county = counties.get(code,'') if str(atlas).startswith('5') else ''
            kind = 3 if residential else 0
        else:
            points = [p for ring in g.get('rings',[]) for p in ring]
            if not points:
                continue
            x,y = [(min(v)+max(v))/2 for v in zip(*points)]
            county = a['County'] or counties.get(code,'')
            kind = 2
        if not x or not y or not (-107<x<-93 and 25<y<37):
            continue
        if layer == 2 or county not in counties.values():
            county = locate(x,y) or county
        digits = 2 if residential else 5
        rows.append([kind,atlas,name or ('Unnamed cemetery' if kind==2 else 'Unnamed marker'),round(y,digits),round(x,digits),county or ''])

root = Path('data')
folder = root/'history'
folder.mkdir(exist_ok=True)
counts = [sum(r[0]==k for r in rows) for k in range(4)]
print('Mapped',counts)
assert counts[0]+counts[3]>15000 and counts[1]>300 and counts[2]>13000
files = []
for start in range(0,len(rows),2200):
    path = folder/f'{start//2200:02}.json'
    files.append(path.name)
    path.write_text('[\n'+',\n'.join(json.dumps(row,separators=(',',':')) for row in rows[start:start+2200])+'\n]\n')
for path in folder.glob('*.json'):
    if path.name not in files:
        path.unlink()
(root/'thc_markers.json').write_text(json.dumps(dict(files=files,counts=counts,source=BASE),indent=2)+'\n')
