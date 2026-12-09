"""Deterministic anatomy adapter for the accepted registered-raster Factory.

No skeleton / IK / external animation service. Piecewise affine registration and
shared-pixel blending follow build_actions.py at 063c2466 (own project source).
SciPy sampling replaces OpenCV; pinned versions are recorded in the receipt.
Run offline only: python scripts/creatures/build.py --out /path/to/export.
"""
import argparse, hashlib, json, math, time
from pathlib import Path
import numpy as np
import PIL, scipy
from PIL import Image
from scipy.spatial import Delaunay
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parents[2]
def sha(b): return hashlib.sha256(b).hexdigest()
def dump(p, o): p.write_text(json.dumps(o, ensure_ascii=False, separators=(',', ':'))+'\n')

def morph(a, b, pa, pb, u):
    # Same original Factory correspondence/opaque-silhouette rule, in 256² cells.
    edge=np.array([[-1,-1],[128,-1],[256,-1],[-1,128],[256,128],[-1,256],[128,256],[256,256]])
    aa=np.vstack([pa,edge]); bb=np.vstack([pb,edge]); target=aa*(1-u)+bb*u
    tri=Delaunay(target)
    yy,xx=np.mgrid[:256,:256]; q=np.c_[xx.ravel(), yy.ravel()]
    ss=tri.find_simplex(q); inside=ss>=0; ids=ss[inside]
    w=np.einsum('ijk,ik->ij',tri.transform[ids,:2],q[inside]-tri.transform[ids,2])
    weights=np.c_[w,1-w.sum(axis=1)]
    images=[]
    for pic,pts in ((a,aa),(b,bb)):
        uv=np.full((len(q),2),-10.,dtype=np.float32)
        uv[inside]=np.einsum('ij,ijk->ik',weights,pts[tri.simplices[ids]])
        raw=np.array(pic)
        channels=[map_coordinates(raw[:,:,c], [uv[:,1],uv[:,0]], order=1, mode='constant',cval=0).reshape(256,256) for c in range(4)]
        images.append(np.stack(channels,-1).astype(float))
    l,r=images; nearest=l if u<.5 else r
    shared=np.minimum(l[:,:,3],r[:,:,3])[:,:,None]/255
    t=np.clip((u-.2)/.6,0,1); mixed=l*(1-t)+r*t
    result=nearest*(1-shared)+mixed*shared; result[:,:,3]=nearest[:,:,3]
    return Image.fromarray(np.uint8(np.clip(result,0,255)))

def wolf_keys(im, registration):
    keys=[]; poses=[]
    # Same canvas/root for every key; never independently fit per-frame bounds.
    for i,coords in enumerate(registration['wolf']['landmarks']):
        x=round(i%4*im.width/4); y=round(i//4*im.height/4)
        tile=im.crop((x,y,round((i%4+1)*im.width/4),round((i//4+1)*im.height/4)))
        tile=tile.resize((226,226),Image.Resampling.LANCZOS)
        pic=Image.new('RGBA',(256,256));pic.paste(tile,(15,13)); keys.append(pic)
        poses.append(np.array(coords)*226/313.5+[15,13])
    return keys,poses

def head_keys(im, reg):
    keys=[];poses=[]
    for r in reg['heads']['poses']:
        tile=im.crop(r['crop'])
        # Registered lower neck root maps to (168,238), leaving strike margin.
        s=.63; root=np.array(r['root']); shift=np.array([168,238])-root*s
        pic=tile.transform((256,256),Image.Transform.AFFINE,(1/s,0,-shift[0]/s,0,1/s,-shift[1]/s),Image.Resampling.BICUBIC)
        keys.append(pic);poses.append(np.array(r['landmarks'])*s+shift)
    return keys,poses

def sequence(keys, points, order, count, loop=False):
    frames=[]
    for n in range(count):
        phase=n/(count if loop else count-1)*(len(order)-1)
        at=min(len(order)-2,int(phase));u=phase-at
        if not loop:u=u*u*(3-2*u)
        a,b=order[at:at+2]
        frames.append(morph(keys[a],keys[b],points[a],points[b],u) if a!=b else keys[a].copy())
    return frames

def whole_sequence(keys, order, count, loop=False):
    # Occluding quadruped legs cannot share the biped correspondence topology.
    # Keep whole original silhouettes; do not generate torn/interpolated limbs.
    return [keys[order[min(len(order)-1,round(n/(count if loop else count-1)*(len(order)-1)))]].copy() for n in range(count)]

def mask(pic):
    # Alpha occupancy in 8 px cells. Contact uses the same displayed cell/pivot.
    alpha=np.array(pic)[:,:,3].reshape(32,8,32,8).max(axis=(1,3))>=96
    return [int(sum(int(v)<<x for x,v in enumerate(row))) for row in alpha]

def build(out):
    started=time.perf_counter();out.mkdir(parents=True,exist_ok=True)
    source=ROOT/'art-masters/creatures'; reg=json.loads((source/'registration.json').read_text())
    w=Image.open(source/'volkolak-v1.png').convert('RGBA'); d=Image.open(source/'gorynych-v1.png').convert('RGBA')
    wk,wp=wolf_keys(w,reg); hk,hp=head_keys(d,reg)
    walk=Image.open(source/'volkolak-walk-v2.png').convert('RGBA');walks=[]
    for i in range(12):
        tile=walk.crop((round(i%4*walk.width/4),round(i//4*walk.height/3),round((i%4+1)*walk.width/4),round((i//4+1)*walk.height/3)))
        pic=Image.new('RGBA',(256,256));pic.paste(tile.resize((226,226),Image.Resampling.LANCZOS),(15,13));walks.append(pic)
    clips={}; frames=[];skulls={}
    recipes=[('idle',[0,1,0],4,4,True,None),('walk',[2,3,4,5,6,7,2],12,12,True,None),
             ('attack',[0,8,9,10,11,0],12,12,False,7),('hit',[0,12,0],4,12,False,None),
             ('death',[0,13,14,15,15],8,8,False,None)]
    def append(name, imgs, fps, loop, event):
        ids=[]
        for pic in imgs:
            i=len(frames); frames.append(pic); ids.append(i)
        clips[name]={'indices':ids,'fps':fps,'loop':loop,'event':event}
    for name,order,n,fps,loop,event in recipes:append('wolf-'+name,walks if name=='walk' else whole_sequence(wk,order,n,loop),fps,loop,event)
    # Necks use one reusable set for all three heads / all remaining-head counts.
    for name,order,n,fps,loop,event in [('idle',[0,1,0],4,4,True,None),('attack',[0,2,3,4,0],8,8,False,5),
                                      ('hit',[0,5,0],4,12,False,None),('down',[0,6,7,7],8,8,False,None)]:
        for j in range(n):
            phase=j/(n if loop else n-1)*(len(order)-1);at=min(len(order)-2,int(phase));u=phase-at
            if not loop:u=u*u*(3-2*u)
            a,b=order[at:at+2];p=hp[a]*(1-u)+hp[b]*u
            skulls[len(frames)+j]={'x':round(float(p[0,0]*.45+p[1,0]*.55),2),'y':round(float(p[0,1]*.45+p[1,1]*.55),2)}
        append('head-'+name,sequence(hk,hp,order,n,loop),fps,loop,event)
    assets=[];frame_meta=[]
    groups=[('wolf-a',0,32),('wolf-b',32,40),('heads-a',40,64)]
    # Tight shelves keep each image at <= 8 MiB / <= 2048 per axis.
    for name,start,end in groups:
        count=end-start; cols=8 if count>16 else 4; rows=math.ceil(count/cols)
        atlas=Image.new('RGBA',(cols*256,rows*256))
        entries=[]
        for j,i in enumerate(range(start,end)):
            pic=frames[i]; x=j%cols*256;y=j//cols*256;atlas.paste(pic,(x,y))
            entries.append((i,x,y,pic))
        temp=out/(name+'.webp');atlas.save(temp,format='WEBP',quality=80,alpha_quality=100,method=6)
        data=temp.read_bytes(); digest=sha(data);file='creature-'+name+'-'+digest[:16]+'.webp';temp.rename(out/file)
        key='creature-'+name
        assets.append({'key':key,'file':'creatures/'+file,'sha256':digest,'bytes':len(data),'width':atlas.width,'height':atlas.height})
        for i,x,y,pic in entries:
            f={'id':i,'key':key,'x':x,'y':y,'width':256,'height':256,'mask':mask(pic)}
            if i in skulls:f['skull']=skulls[i]
            frame_meta.append(f)
    body=d.crop((0,0,1254,516)).resize((512,211),Image.Resampling.LANCZOS)
    p=out/'body.webp';body.save(p,format='WEBP',quality=80,alpha_quality=100,method=6);data=p.read_bytes();h=sha(data)
    file='creature-body-'+h[:16]+'.webp';p.rename(out/file)
    assets.append({'key':'creature-body','file':'creatures/'+file,'sha256':h,'bytes':len(data),'width':512,'height':211})
    metadata={'schema':1,'cell':256,'wolfOrigin':[128,220],'headRoot':[168,238],
              'assets':assets,'frames':sorted(frame_meta,key=lambda x:x['id']),'clips':clips,
              'wolfAssets':['creature-wolf-a','creature-wolf-b'],
              'dragonAssets':['creature-heads-a','creature-body']}
    dump(out/'manifest.json',metadata)
    inputs={p.name:sha(p.read_bytes()) for p in sorted(source.iterdir()) if p.suffix=='.png' or p.name in ('registration.json','prompts.json')}
    inputs['../../scripts/creatures/build.py']=sha(Path(__file__).read_bytes())
    receipt={'schema':1,'inputs':inputs,'outputs':{p.name:sha(p.read_bytes()) for p in sorted(out.iterdir()) if p.is_file()},
             'frameCount':len(frames),'canvas':[256,256],'versions':{'pillow':PIL.__version__,'numpy':np.__version__,'scipy':scipy.__version__}}
    dump(out/'export-receipt.json',receipt)
    print(json.dumps({'wallSeconds':time.perf_counter()-started,'assets':assets,'frames':len(frames)}))

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--out',required=True,type=Path);build(parser.parse_args().out)
