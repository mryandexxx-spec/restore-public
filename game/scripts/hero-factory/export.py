"""Offline compiler adapter. Usage and pinned dependency are in README.md."""
import hashlib
import json
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(Path(sys.argv[1]) / 'characters'))
import build_pair as pair
from build_pair import factory as f, walk_layers

OUT = Path(sys.argv[2])
ASSETS = OUT / 'public' / 'actors'
ASSETS.mkdir(parents=True, exist_ok=True)
(OUT / 'src').mkdir(exist_ok=True)
catalog, layers, sockets, portraits = [], {}, {}, {}


def registered(hero, profile):
    keys = []
    for sheet, suffix in zip(profile['sheets'], ['', '-walk']):
        image = Image.open(HERE / 'sources' / (hero + suffix + '.png')).convert('RGBA')
        if not suffix:
            portrait = image.crop(profile['portrait'])
            portraits[hero] = texture('portrait-' + hero, portrait, 87)
        for i, coords in enumerate(sheet['poses']):
            x0, x1 = sheet['columns'][i%3:i%3+2]
            y0, y1 = sheet['rows'][i//3:i//3+2]
            part = image.crop((x0, y0, x1, y1))
            left, top, right, bottom = part.getchannel('A').point(lambda z: 255 if z>100 else 0).getbbox()
            points = np.reshape(coords, (12, 2)) - [x0, y0]
            scale = min(sheet['scale'], 236/(right-left), 199/(bottom-top))
            center = np.clip(points[7,0], right-130/scale, left+118/scale)
            # Ground at the supporting sole, stable pivot through the entire motion.
            offset = np.array([122,204]) - scale*np.array([center,bottom])
            matrix = (1/scale,0,-offset[0]/scale,0,1/scale,-offset[1]/scale)
            tile = part.transform((384,324),Image.Transform.AFFINE,
                tuple(z/1.5 if k in (0,4) else z for k,z in enumerate(matrix)),Image.Resampling.BICUBIC)
            p = points*scale + offset
            if not suffix:
                assert tile.getpixel(tuple(np.rint(p[3]*1.5).astype(int)))[3] > 128, (hero,i)
            keys.append(pair.key(tile,p,p))
    p = (keys[0][3]-pair.ROOT_SHIFT)/f.SCALE
    breath = p.copy()
    breath[:7] += [.35,-1.25]
    breath[7,1] -= .4
    keys.append(pair.key(keys[0][0][0],p,breath))
    return keys


def animate(keys, profile, name, recipe, item):
    fps, count, ticks, order, _, event = recipe
    if name == 'sword':
        # The original recipe has a seventh recovery drawing. Return via ready instead.
        ticks, order = [0,5,9,12,16,21,28,29], [0,1,2,3,4,5,0,0]
    # Both costumes are short split tunics. Use the existing short hem leg solver.
    gait = walk_layers.prepare('ivan', keys, pair.key, pair.EDGE, f) if name=='walk' else None
    bodies, items = [], []
    for frame in range(count):
        k = min(len(ticks)-2, np.searchsorted(ticks,frame,side='right')-1)
        i,j = order[k:k+2]
        t = (frame-ticks[k])/(ticks[k+1]-ticks[k])
        u = t*t*(3-2*t) if i!=j else 0
        a,b = keys[i],keys[j]
        if gait:
            body,pts = walk_layers.render('ivan',frame,count,gait,pair.EDGE,f,pair.key)
        else:
            xy,pts = [(1-u)*a[v]+u*b[v] for v in (2,3)]
            origin,maps = f.remap_pair(xy,a[1],b[1])
            body = f.compose_body(a,b,u,origin,maps,0)
        bodies.append(body)
        if name in ('death','hit'):
            continue
        overlay = Image.new('RGBA',f.SIZE)
        angle = f.interp(profile['angles'],i,j,u) if name==profile['role'] else profile['angles'][0]
        hand = pts[3]
        transform = f.draw_prop(overlay,item,hand,profile['grip'],profile['height'],angle)
        # Leave the fingers on the body visible through the grip.
        x,y = hand
        ImageDraw.Draw(overlay).ellipse((x-6,y-6,x+6,y+6),fill=0)
        items.append(overlay)
        if name==profile['role'] and frame==event[1]:
            socket = transform(.5,0 if name=='sword' else .335)
            sockets[profile['item']] = dict(socket=socket.round(3).tolist(),release=frame,frames=count,fps=fps)
    return bodies,items


def texture(key, atlas, quality=54):
    blob = ASSETS / (key+'.webp')
    atlas.save(blob, quality=quality, alpha_quality=55, method=6, sharp_yuv=True)
    data = blob.read_bytes()
    sha = hashlib.sha256(data).hexdigest()
    filename = key+'-'+sha[:16]+'.webp'
    blob.replace(ASSETS/filename)
    assert len(data)<=750000 and atlas.width*atlas.height*4<=8*1024**2
    return dict(key=key,file='actors/'+filename,bytes=len(data),sha256=sha,width=atlas.width,height=atlas.height)


def pack(key, clips):
    atlas = Image.new('RGBA',(1536,2048))
    layers[key] = {}
    seen = {}
    x=y=1
    row=used=0
    for name,frames in clips.items():
        if not frames:
            continue
        entries=layers[key][name]=[]
        for body in frames:
            box=body.getchannel('A').point(lambda z: 255 if z>10 else 0).getbbox()
            assert box[0]>0 and box[1]>0 and box[2]<body.width and box[3]<body.height, (key,name,box)
            patch=body.crop(box)
            width,height=patch.size
            w,h=round(.45*width),round(.45*height)
            patch=patch.resize((w,h),Image.Resampling.LANCZOS)
            sig=(w,h,hashlib.sha256(patch.tobytes()).digest())
            if sig not in seen:
                if x+w+1>atlas.width:
                    x,y,row=1,y+row+2,0
                assert y+h+1<=atlas.height
                atlas.paste(patch,(x,y))
                seen[sig]=[x,y,w,h]
                x+=w+2
                row=max(row,h)
                used=max(used,x-1)
            entries.append([*seen[sig],round((273-box[0])*w/width,1),round((344-box[1])*h/height,1)])
    catalog.append(texture(key,atlas.crop((0,0,used,y+row+1))))


for hero in ('dobrynya','vasilisa'):
    profile=json.loads((HERE/(hero+'.json')).read_text())
    keys=registered(hero,profile)
    role=profile['role']
    item=Image.open(HERE/'sources/items.png').convert('RGBA').crop(profile['art'])
    if role=='sword':
        item=item.transpose(Image.Transpose.ROTATE_180)
    bodies,items={},{}
    for name,recipe in {**pair.GENERAL,role:pair.role_recipe(role)}.items():
        bodies[name],items[name]=animate(keys,profile,name,recipe,item)
    prefix='factory-'+hero+'-'
    pack(prefix+profile['outfit'],bodies)
    pack(prefix+profile['item'],items)
with (OUT/'src/hero-atlases.ts').open('w') as dst:
    print('// Generated by scripts/hero-factory/export.py',file=dst)
    for key,data in [('heroCatalog',catalog),('heroPortraits',portraits),('heroSockets',sockets),('heroFrames',layers)]:
        print('export const '+key+' = '+json.dumps(data,separators=(',',':'))+';',file=dst)
