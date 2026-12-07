"""Bake registered cloth drawings on the fixed 24-frame measured stride."""
import argparse
from functools import lru_cache
import json
from pathlib import Path
import numpy as np
from PIL import Image,ImageFilter
from tracked_walk import FPS,frame_pose,cloth_rows
from walk_study import PANTS,SIZE,HEIGHT,SS,Surface,arm,band,torso

HERE=Path(__file__).parent
REG=json.loads((HERE/'trouser-registration.json').read_text())
KEYS=REG['keys']
ROWS=np.array(REG['paintingRows'])
TOP,BOTTOM=ROWS[[0,-1]]
U=np.linspace(0,1,128)
Y=np.arange(TOP,BOTTOM+1)
X=np.arange(98,346)

@lru_cache(maxsize=1)
def source():
    return np.asarray(Image.open(HERE/'guardian-trouser-keys.webp').convert('RGB')).astype(float)

@lru_cache(maxsize=6)
def texels(index,side):
    drawing=source()
    grid=np.array(KEYS[index][side],dtype=float)
    yy,left,right=[np.interp(Y,ROWS,col)[:,None] for col in grid.T]
    x=(left+U*(right-left))*drawing.shape[1]/REG['coordinateGrid'][0]-.5
    y=yy*drawing.shape[0]/REG['coordinateGrid'][1]-.5
    ix,iy=np.floor(x).astype(int),np.floor(y).astype(int)
    fx,fy=(x-ix)[:,:,None],(y-iy)[:,:,None]
    sample=(1-fy)*((1-fx)*drawing[iy,ix]+fx*drawing[iy,ix+1])+fy*((1-fx)*drawing[iy+1,ix]+fx*drawing[iy+1,ix+1])
    if index==0 and side=='far':
        # The crossing near thigh hides the middle of the far thigh in drawing 1.
        # Complete just that hidden fabric from the passing drawing of the same leg.
        visible=np.interp(Y,ROWS,KEYS[index]['farVisibility'])[:,None,None]
        sample=sample*visible+texels(1,side)*(1-visible)
    # Keep a small knee crease legible when the drawing is reduced to sprite size.
    blurred=np.asarray(Image.fromarray(np.rint(sample).astype('uint8')).filter(ImageFilter.GaussianBlur(8)))
    return np.clip(sample+.38*(sample-blurred),0,255)

def bracket(i):
    frames=[k['frame'] for k in KEYS]
    left=int(np.searchsorted(frames,i,side='right')-1)
    right=(left+1)%len(frames)
    span=(frames[right]-frames[left])%FPS
    t=((i-frames[left])%FPS)/span
    return left,right,t*t*(3-2*t)

def painted_leg(study,pose,i,side):
    left,right,t=bracket(i)
    material=texels(left,side)*(1-t)+texels(right,side)*t
    rows=cloth_rows(pose,side)
    source_bounds=np.array([[row_src[0][0],row_src[-1][0]] for row_src,_ in rows[:len(ROWS)]])
    edge0,edge1=[np.interp(Y,ROWS,col)[:,None] for col in source_bounds.T]
    lookup=np.clip((X-edge0)/(edge1-edge0),0,1)*(len(U)-1)
    u=lookup.astype(int);frac=(lookup-u)[:,:,None];line=np.arange(len(Y))[:,None]
    color=(1-frac)*material[line,u]+frac*material[line,np.minimum(u+1,len(U)-1)]
    # Retain the narrow painted join to the existing leather boot top.
    fade=np.clip((726-Y)/10,0,1)[:,None,None]
    original=np.asarray(study.crop((int(X[0]),int(TOP),int(X[-1]+1),int(BOTTOM+1)))).copy()
    original[:,:,:3]=np.rint(original[:,:,:3]*(1-fade)+color*fade).astype('uint8')
    skin=study.copy()
    skin.paste(Image.fromarray(original),(int(X[0]),int(TOP)))
    # Change garment volume from each pose drawing while keeping cuff and waist
    # registered. For the crossing leg, use the completed far silhouette.
    widths=[]
    for j,key in enumerate(KEYS):
        g=np.array(key[side]);w=(g[:,2]-g[:,1]).astype(float)
        if side=='far' and j==0:
            donor=np.array(KEYS[1]['far']);v=np.array(key['farVisibility'])
            w=w*v+(donor[:,2]-donor[:,1])*(1-v)
        widths.append(w)
    ratio=((1-t)*widths[left]+t*widths[right])/np.mean(widths,axis=0)
    for k,(_,dest) in enumerate(rows[:len(ROWS)]):
        y=ROWS[k]; envelope=band(y,519,569)*(1-band(y,686,720))
        # Keep a visible curved line on the forward thigh at the crossing.
        width=np.clip(ratio[k],.82,1.22)
        center=np.mean(dest,axis=0)
        for point in dest:
            point[0]+=(point[0]-center[0])*(width-1)*envelope
    layer=Surface(skin);layer.strips(rows)
    if side=='far':
        layer.rgba[:,:,:3]=(layer.rgba[:,:,:3]*.87).astype(np.uint8)
    return layer.image()

def overlap_shadow(back,front,pose):
    # The upper-left key light casts a very short soft shadow on the visible
    # edge of the far thigh. The boots and belt are outside this interval.
    alpha=front.getchannel('A')
    offset=Image.new('L',alpha.size)
    offset.paste(alpha,(3*SS,SS))
    shadow=np.asarray(offset.filter(ImageFilter.GaussianBlur(1.7*SS)),dtype=float)/255
    y=np.arange(alpha.height)[:,None]/SS
    upper=pose['hip'][1]+5
    lower=max(pose['nearKnee'][1],pose['farKnee'][1])+5
    mask=shadow*np.clip((y-upper)/9,0,1)*np.clip((lower-y)/13,0,1)
    result=np.array(back)
    result[:,:,:3]=np.rint(result[:,:,:3]*(1-.30*mask[:,:,None])).astype('uint8')
    return Image.fromarray(result)

def bake(assets,output):
    output.mkdir(parents=True,exist_ok=True)
    master=Image.open(assets/'guardian-body-study.png').convert('RGBA').resize((1254,1254),Image.Resampling.LANCZOS)
    atlases={n:Image.new('RGBA',(SIZE*6,HEIGHT*4)) for n in ('teal','ochre')}
    entries={}
    for i in range(FPS):
        pose=frame_pose(i)
        near=painted_leg(master,pose,i,'near')
        legs=overlap_shadow(painted_leg(master,pose,i,'far'),near,pose)
        legs.alpha_composite(near)
        x=i%6*SIZE;y=i//6*HEIGHT;name=f'walk-{i:02}';size=dict(w=SIZE,h=HEIGHT)
        entries[name]=dict(frame=dict(x=x,y=y,**size),rotated=False,trimmed=False,spriteSourceSize=dict(x=0,y=0,**size),sourceSize=size,pivot=dict(x=.5,y=295/HEIGHT))
        for outfit,atlas in atlases.items():
            frame=arm(master,pose,'far',outfit)
            for layer in (legs,torso(master,pose,outfit),arm(master,pose,'near',outfit)):
                frame.alpha_composite(layer)
            atlas.paste(frame.resize((SIZE,HEIGHT),Image.Resampling.LANCZOS),(x,y))
    for outfit,atlas in atlases.items():
        dest=output/outfit;dest.mkdir(exist_ok=True)
        stem=outfit+'-reference-walk';atlas.save(dest/(stem+'.png'))
        meta=dict(image=stem+'.png',size=dict(w=atlas.width,h=atlas.height),scale='1')
        (dest/(stem+'.json')).write_text(json.dumps(dict(frames=entries,meta=meta),separators=(',',':'))+'\n')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    args=parser.parse_args();bake(args.assets,args.out)
