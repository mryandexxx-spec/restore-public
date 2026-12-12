"""Pack only new creature sheets with the pinned project raster compiler."""
import json
import sys
import time
from pathlib import Path
import numpy as np
from PIL import Image
from build import mask, morph, sha, ROOT

masters = ROOT/'art-masters/bestiary'
output = Path(sys.argv[1])
(output/'public/creatures').mkdir(parents=True, exist_ok=True)
(output/'src').mkdir(exist_ok=True)
catalog = {}

def register(sheet, reg, i):
    row, col = divmod(i, 4)
    x, x1 = reg['columns'][row][col:col+2]
    y, y1 = reg['rows'][row:row+2]
    tile = sheet.crop((x,y,x1,y1))
    scale = reg['scale']
    shift = np.array([128,220])-np.array(reg['roots'][i])*scale
    dx,dy = shift+[x*scale,y*scale]
    transform = (1/scale,0,-dx/scale,0,1/scale,-dy/scale)
    key = tile.transform((256,256),Image.Transform.AFFINE,transform,Image.Resampling.BICUBIC)
    poses = reg['poses']
    landmarks = poses[i] if isinstance(poses,list) else poses.get(str(i),[])
    points = np.reshape(landmarks,(-1,2))*scale+shift
    return key, points

def export(name):
    t = time.perf_counter()
    reg = json.loads((masters/(name+'.json')).read_text())
    sheet = Image.open(masters/(name+'.png')).convert('RGBA')
    if len(sys.argv)>2 and name not in sys.argv[2:]:
        data = (ROOT/'src/bestiary-data.ts').read_text().split(' = ',1)[1]
        entry = json.loads(data.strip().removesuffix(';'))[name]
        assert sha((ROOT/'public'/entry['asset']['file']).read_bytes())==entry['asset']['sha256']
        catalog[name] = entry
        return
    frames, points = map(list,zip(*(register(sheet,reg,i) for i in range(16))))
    # Only blend matched poses. Preserve the authored silhouette at crossings.
    for a,b in ([] if reg.get("native") else [(0,1),(0,6),(0,9),(11,0)]):
        frames.append(morph(frames[a],frames[b],points[a],points[b],.5))
    cols = len(frames)//4
    atlas = Image.new('RGBA',(cols*256,4*256))
    for i,frame in enumerate(frames):
        atlas.paste(frame,((i%cols)*256,(i//cols)*256))
    key = 'creature-'+name
    temp = output/(key+'.webp')
    atlas.save(temp,quality=78,alpha_quality=100,method=6)
    data = temp.read_bytes()
    digest = sha(data)
    filename = 'creatures/'+key+'-'+digest[:16]+'.webp'
    assert len(data)<=750000 and atlas.width*atlas.height*4<=8*1024**2
    temp.replace(output/'public'/filename)
    asset = dict(key=key,file=filename,sha256=digest,bytes=len(data),width=atlas.width,height=atlas.height)
    catalog[name] = dict(asset=asset, masks=[mask(f) for f in frames])
    print(name, round(time.perf_counter()-t,3), len(data), digest)

for registration in sorted(masters.glob('*.json')):
    export(registration.stem)
with (output/'src/bestiary-data.ts').open('w') as dst:
    print('// Generated from registered originals by scripts/creatures/bestiary.py',file=dst)
    print("import type { ReferenceImage } from './creature-packs.js';",file=dst)
    print('export const bestiaryData: Record<string,{asset:ReferenceImage;masks:number[][]}> = '+json.dumps(catalog,separators=(',',':'))+';',file=dst)

# Scout previews use just the first registered cell of the installed atlases.
# Keep the optional full packs out of the installation and the scouting path.
scout = Image.new('RGBA',(2048,256))
wolf = json.loads((ROOT/'src/creature-data.ts').read_text().split(' = ',1)[1].strip().removesuffix(';'))
first = wolf['frames'][wolf['clips']['wolf-idle']['indices'][0]]
assert first['x']==first['y']==0
wolf_file = next(a for a in wolf['assets'] if a['key']==first['key'])
for i,asset in enumerate([v['asset'] for v in catalog.values()]+[wolf_file]):
    path = output/'public'/asset['file']
    if not path.exists():
        path = ROOT/'public'/asset['file']
    assert sha(path.read_bytes())==asset['sha256']
    with Image.open(path) as pack:
        scout.paste(pack.crop((0,0,256,256)),(i*256,0))
(output/'public/actors').mkdir(exist_ok=True)
scout.save(output/'public/actors/bestiary-scout.webp',quality=84,method=6)
