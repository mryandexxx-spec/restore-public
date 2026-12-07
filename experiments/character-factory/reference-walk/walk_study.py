"""Build a reference-based 2D paint study from the original CF1 figure and Plate 5.
Run: python walk_study.py --assets PATH_TO_FACTORY_ASSETS --out PATH
No solver or runtime dependencies beyond Pillow and NumPy. Frame times are editorial.
"""
import argparse
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
DATA = json.loads((HERE / 'landmarks.json').read_text())
SIZE, HEIGHT, SS = 264, 325, 2
A = np.array


def unit(v):
    return v / max(np.linalg.norm(v), .001)


def lerp(a, b, t):
    return (1-t)*a + t*b


def band(y, start, end):
    return float(np.clip((y-start)/(end-start), 0, 1))


def frame_pose(index):
    source = dict(zip(DATA['labels'], A(DATA['poses'][index], dtype=float)))
    hip = source['hip']
    # Preserve the measured vertical levels and the side-view limb angles. The
    # reduction in x and near/far spacing are our projection for this guardian.
    def project(p):
        return A([132 + (p[0]-hip[0])*.81, 295 + (p[1]-237)*1.22])
    pose = {name:project(p) for name,p in source.items()}
    front=dict(zip(DATA['frontLandmarks']['labels'],A(DATA['frontLandmarks']['poses'][index],dtype=float)))
    stride=np.clip((source['nearKnee'][0]-source['farKnee'][0])/55,-1,1)
    for side, s in [('near',-1),('far',1)]:
        for name in ['Shoulder','Elbow','Wrist']:
            pose[side+name] += [s*15.3, -s*1.2]
        for name in ['Knee','Ankle','Heel','Toe']:
            joint=side+name
            front_name=joint if name=='Knee' else side+'Ankle'
            lateral=front[front_name][0]-front['waistCentre'][0]
            advance=source[joint][0]-hip[0]
            # Forward travel approaches the inclined game camera and projects
            # slightly down the screen. The front row determines the leg lane.
            pose[joint] += [lateral*.65, advance*.10-s*.6]
        pose[side+'Hip'] = pose['hip'] + [s*(6-5*stride), -s*.6]
    left,right,waist=(front[k] for k in ['screenLeftShoulder','screenRightShoulder','waistCentre'])
    slope=(right[1]-left[1])/(right[0]-left[0])
    # The frontal exposure constrains shoulder slope, which the side view hides.
    pose['roll']=slope*.72
    for side,sign in [('near',-1),('far',1)]:
        pose[side+'Shoulder'][1] += sign*15.3*pose['roll']
    pose['lean']=float(((left[0]+right[0])/2-waist[0])*.65)
    return pose


class Surface:
    """One UV map per painted layer. Shared triangle edges sample the same image."""
    def __init__(self, source):
        self.src = np.asarray(source.convert('RGBA'))
        self.rgba = np.zeros((HEIGHT*SS,SIZE*SS,4),dtype=np.uint8)

    def tri(self, source, target):
        uv = A(source, dtype=float)
        pts = A(target, dtype=float)*SS
        low = np.maximum(0,np.floor(pts.min(axis=0)).astype(int))
        high = np.minimum([SIZE*SS,HEIGHT*SS],np.ceil(pts.max(axis=0)).astype(int)+1)
        if np.any(high<=low):
            return
        edges = (pts[1:]-pts[0]).T
        if abs(np.linalg.det(edges)) < .001:
            return
        yy,xx=np.mgrid[low[1]:high[1],low[0]:high[0]]
        weights=(np.stack([xx+.5,yy+.5],axis=-1)-pts[0]) @ np.linalg.inv(edges).T
        inside=(weights.min(axis=2)>=-.00001)&(weights.sum(axis=2)<=1.00001)
        source_xy=uv[0]+weights[inside] @ (uv[1:]-uv[0])
        x,y=np.rint(source_xy).astype(int).T
        patch=self.rgba[low[1]:high[1],low[0]:high[0]]
        patch[inside]=self.src[y.clip(0,self.src.shape[0]-1),x.clip(0,self.src.shape[1]-1)]

    def strips(self, rows):
        for (src0,dst0),(src1,dst1) in zip(rows,rows[1:]):
            for j in range(len(src0)-1):
                for i0,i1,i2 in [(0,1,2),(1,3,2)]:
                    src=[src0[j],src0[j+1],src1[j],src1[j+1]]
                    dst=[dst0[j],dst0[j+1],dst1[j],dst1[j+1]]
                    self.tri([src[i] for i in [i0,i1,i2]],[dst[i] for i in [i0,i1,i2]])

    def image(self):
        return Image.fromarray(self.rgba)


def limb_point(p, original, target, width):
    """The painted cross-section follows the line between measured joints."""
    a,b=original
    head,tail=target
    along=unit(b-a)
    frac=np.dot(p-a,along)/np.linalg.norm(b-a)
    side=np.dot(p-a,[along[1],-along[0]])
    aim=unit(tail-head)
    return lerp(head,tail,frac)+side*width*A([aim[1],-aim[0]])


# x of outer silhouette, medial crease and right silhouette in the standing
# painting. The seat stays one sheet through the crotch; a moving leg takes
# ownership gradually below that point. Rows below the fork have two interiors.
PANTS=[
(456,156,244,244,326),(478,149,243,243,329),(501,144,241,241,332),
(530,143,239,239,334),(551,137,237,237,334),(564,135,235,235,334),
(582,132,231,236,335),(609,122,221,236,335),(632,117,218,232,335),
(655,108,211,228,334),(680,108,207,228,330),(707,105,203,225,323),
(730,108,193,228,320),(760,111,187,233,319),(792,111,184,235,312),
(817,111,188,235,320),(836,112,210,236,344),(858,112,216,237,366),
(876,112,216,237,367),(892,113,216,237,367)]


def lower_layer(study, pose, side):
    near=side=='near'
    hip,knee,ankle=(pose[side+k] for k in ['Hip','Knee','Ankle'])
    orig_hip,orig_knee,orig_ankle=map(A,[(203,490),(170,633),(148,817)] if near else [(279,490),(280,633),(275,817)])
    original_heel,original_toe=map(A,[(119,868),(206,875)] if near else [(246,865),(358,872)])
    # A leather boot retains its volume when the reference heel rises. A full
    # affine ankle/heel/toe fit would flatten it on a near edge-on exposure.
    native=unit(original_toe-original_heel)
    direction=unit(pose[side+'Toe']-pose[side+'Heel'])
    def axes(axis):
        return np.array([axis,[-axis[1],axis[0]]]).T
    boot=axes(direction) @ axes(native).T * (.285 if near else .247)
    ankle=pose[side+'Toe']+boot@(orig_ankle-original_toe)
    layer=Surface(study)
    rows=[]
    for y,left,near_inner,far_inner,right in PANTS:
        span=(left,near_inner) if near else (far_inner,right)
        row_src=[];row_dst=[]
        for u in np.linspace(0,1,7):
            x=lerp(*span,u);point=A([x,y])
            thigh=limb_point(point,(orig_hip,orig_knee),(hip,knee),.265)
            shin=limb_point(point,(orig_knee,orig_ankle),(knee,ankle),.27)
            below=lerp(thigh,shin,band(y,605,667))
            below=lerp(below,ankle+boot@(point-orig_ankle),band(y,779,833))
            # Both sides of the crease share position and UV above the fork.
            # The outer trousers can follow the moving thigh earlier than the crease.
            med=u if near else 1-u
            fixed=pose['hip']+A([(x-239)*.267,(y-490)*.31])
            dst=lerp(fixed,below,band(y,499+47*med,605+7*med))
            # Reconstruct the small area hidden by the standing hand with fabric
            # from the same horizontal scanline. This only affects upper contours.
            sample=x
            if near and 450<=y<=590:
                clear=np.interp(y,[450,477,501,532,551,560,580,590],[164,181,185,185,184,158,138,132])
                sample=lerp(max(left,clear),near_inner,u)
            row_src.append([sample,y]);row_dst.append(dst)
        rows.append((row_src,row_dst))
    layer.strips(rows)
    return layer.image()


def torso(study,pose,outfit):
    left=435 if outfit=="teal" else 827
    source=study.crop((left,55,left+362,770))
    layer=Surface(source);rows=[]
    shoulders=(pose['nearShoulder']+pose['farShoulder'])/2
    for y in [0,70,130,185,235,278,340,420,505,545,610,670,715]:
        # Ear offsets retain the head's observed fore/aft position.
        head=pose['ear']+[(y-98)*-.01,(y-98)*.198]
        upper=shoulders+[(y-271)*.007,(y-271)*.194]
        lower=pose['hip']+[0,(y-665)*.198]
        center=lerp(lerp(head,upper,band(y,125,273)),lower,band(y,280,610))
        src=[]; dst=[]
        for x in [0,50,128,184,250,316,362]:
            horizontal=(x-184)*.17
            influence=1-band(y,270,650)
            src.append([x,y]);dst.append(center+[horizontal+influence*pose['lean'], horizontal*pose['roll']*influence])
        rows.append((src,dst))
    layer.strips(rows)
    return layer.image()


# The master contains a complete near sleeve and hand. Reuse its silhouette
# on the far side because that sleeve is hidden by the torso in the study.
ARM_OUTLINE = [(143,196),(157,198),(173,211),(179,232),(179,258),(169,288),(165,316),(155,340),(150,362),(153,393),(151,430),(153,463),(155,472),(166,484),(172,506),(178,530),(174,544),(167,551),(158,549),(144,542),(133,533),(122,518),(119,490),(118,475),(111,465),(105,442),(99,417),(91,391),(89,369),(91,345),(91,333),(97,312),(99,288),(104,258),(109,234),(117,213),(130,201)]


def arm(study,pose,side,outfit):
    mask=Image.new('L',study.size)
    ImageDraw.Draw(mask).polygon(ARM_OUTLINE,fill=255)
    source=study.copy()
    # Restrict to both the anatomical mask and the master alpha.
    source.putalpha(Image.fromarray(np.minimum(np.asarray(mask),np.asarray(source.getchannel('A')))))
    if outfit=='ochre':
        # Reuse the factory's fabric-only color transform. Hands and skin keep
        # their source colors. The different tunic shape is painted in the master.
        pixels=np.array(source)
        sleeve=pixels[:469,:,:3].astype(float)
        r,g,b=sleeve.transpose(2,0,1)
        blend=np.clip((g-r+4)/9,0,1)[:,:,None]
        lum=(.25*r+.55*g+.20*b)[:,:,None]
        pixels[:469,:,:3]=np.clip(sleeve+blend*(lum*[1.50,1.06,.65]-sleeve),0,255)
        source=Image.fromarray(pixels)
    if side=='far':
        shade=np.array(source);shade[:,:,:3]=(shade[:,:,:3]*.87).astype(np.uint8)
        source=Image.fromarray(shade)
    layer=Surface(source);near=side=='near'
    shoulder,elbow,wrist=(pose[side+k] for k in ['Shoulder','Elbow','Wrist'])
    s,e,w=map(A,[(145,218),(119,342),(135,465)])
    # Photo wrist annotation is at the distal hand/wrist silhouette. Art wrist
    # ends earlier; continue the drawn hand along the photographed forearm.
    wrist=lerp(elbow,wrist,.85)
    rows=[]
    for y in [189,209,231,255,281,316,340,363,390,423,452,470,490,517,540,554]:
        src=[];dst=[]
        for x in np.linspace(86,182,6):
            p=A([x,y])
            upper=limb_point(p,(s,e),(shoulder,elbow),.286 if near else -.262)
            lower=limb_point(p,(e,w),(elbow,wrist),.27 if near else -.25)
            src.append(p);dst.append(lerp(upper,lower,band(y,319,365)))
        rows.append((src,dst))
    layer.strips(rows)
    return layer.image()


def render(study,pose,outfit):
    image=Image.new('RGBA',(SIZE*SS,HEIGHT*SS))
    for part in [arm(study,pose,'far',outfit),lower_layer(study,pose,'far'),
                 lower_layer(study,pose,'near'),torso(study,pose,outfit),arm(study,pose,'near',outfit)]:
        image.alpha_composite(part)
    return image.resize((SIZE,HEIGHT),Image.Resampling.LANCZOS)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets',required=True,type=Path)
    parser.add_argument('--out',required=True,type=Path)
    parser.add_argument('--outfit', choices=['teal','ochre'], default='teal')
    args=parser.parse_args();args.out.mkdir(parents=True,exist_ok=True)
    master=Image.open(args.assets/'guardian-body-study.png').convert('RGBA').resize((1254,1254),Image.Resampling.LANCZOS)
    poses=[frame_pose(i) for i in range(len(DATA['poses']))]
    for i,pose in enumerate(poses):
        nxt=poses[(i+1)%len(poses)]
        for sub in range(3):
            mixed={key:lerp(value,nxt[key],sub/3) for key,value in pose.items()}
            frame=render(master,mixed,args.outfit)
            frame.save(args.out/f'walk-{i*3+sub:02d}.png')
            if sub==0:
                frame.save(args.out/f'pose-{i+1}.png')
    atlas=Image.new('RGBA',(6*SIZE,4*HEIGHT))
    frames={}
    for i in range(24):
        name=f'walk-{i:02d}'
        x,y=(i%6)*SIZE,(i//6)*HEIGHT
        with Image.open(args.out/(name+'.png')) as frame:
            atlas.paste(frame,(x,y))
        size={'w':SIZE,'h':HEIGHT}
        frames[name]={'frame':{'x':x,'y':y,**size},'rotated':False,'trimmed':False,
                      'spriteSourceSize':{'x':0,'y':0,**size},'sourceSize':size,
                      'pivot':{'x':.5,'y':295/HEIGHT}}
    stem=args.outfit+'-reference-walk'
    atlas.save(args.out/(stem+'.png'))
    metadata={'frames':frames,'meta':{'image':stem+'.png','size':{'w':atlas.width,'h':atlas.height},'scale':'1'}}
    (args.out/(stem+'.json')).write_text(json.dumps(metadata,separators=(',',':'))+'\n')
    print('Rendered eight marked exposures and sixteen linear in-betweens into an atlas.')


if __name__=='__main__':
    main()
