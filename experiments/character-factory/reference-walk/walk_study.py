"""Build a reference-based 2D paint study from the original CF1 figure and Plate 5.
Run: python walk_study.py --assets PATH_TO_FACTORY_ASSETS --out PATH
No solver or runtime dependencies beyond Pillow and NumPy. Frame times are editorial.
"""
import argparse
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

from cycle import BOOT_LENGTH, FPS, frame_pose

SIZE, HEIGHT, SS = 264, 325, 2
A = np.array


def unit(v):
    return v / max(np.linalg.norm(v), .001)


def lerp(a, b, t):
    return (1-t)*a + t*b


def band(y, start, end):
    return float(np.clip((y-start)/(end-start), 0, 1))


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


def sole_contour(study, near):
    # In side view, the contact can move from heel to tip. The maximum
    # occurs along the bottommost painted pixel in one of these columns.
    cache=study.info.setdefault('sole_contours',{})
    if near not in cache:
        x0,x1=(112,216) if near else (237,367)
        alpha=np.asarray(study.getchannel('A'))[817:892,x0:x1]
        opaque=alpha>127
        columns=np.flatnonzero(opaque.any(axis=0))
        bottom=891-np.argmax(opaque[::-1,columns],axis=0)
        cache[near]=np.column_stack((x0+columns,bottom))
    return cache[near]


def lower_layer(study, pose, side):
    near=side=='near'
    hip,knee=(pose[side+k] for k in ['Hip','Knee'])
    orig_hip,orig_knee,orig_ankle=map(A,[(203,490),(170,633),(148,817)] if near else [(279,490),(280,633),(275,817)])
    original_heel,original_toe=map(A,[(119,880),(206,880)] if near else [(246,875),(358,875)])
    direction=unit(pose[side+'Toe']-pose[side+'Heel'])
    down=A([-direction[1],direction[0]])
    boot=np.column_stack((direction*(BOOT_LENGTH/(original_toe[0]-original_heel[0])),down*.29))
    toe=pose[side+'Toe'].copy()
    # The two painted soles have different contours. Plant the visible leather,
    # including the curved toe, on the ground through the support interval.
    boundary=sole_contour(study,near)
    bottom=np.max((boundary-original_toe) @ boot[1,:])
    toe[1]=pose[side+'Floor']-bottom
    ankle=toe+boot@(orig_ankle-original_toe)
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


# Chin, collar opening and shoulder line measured on the intact standing
# guardian, in the 1254-pixel study grid. The separate outfit plates have the
# same registration. Only the painted neck band is compressed between marks.
PORTRAIT_ROWS = [0, 15, 164, 206, 271, 340]
STANDING_ROWS = [30, 40, 134, 159, 211, 254]
MASTER_SCALE = .30


def upper_body_point(pose,x,y):
    shoulders=(pose['nearShoulder']+pose['farShoulder'])*.5
    angle=np.arctan(pose['roll'])
    right=A([np.cos(angle),np.sin(angle)])
    down=A([-right[1],right[0]])
    # Single transform for the crown, jaw and collar. No independent ear track.
    row=np.interp(y,PORTRAIT_ROWS,STANDING_ROWS) if y<340 else 254+(y-340)*.635
    offset=(row-211)*MASTER_SCALE
    face_scale=MASTER_SCALE*(134-40)/(164-15)
    horizontal=(x-184)*face_scale
    return shoulders+right*horizontal+down*offset


def torso(study,pose,outfit):
    left=435 if outfit=="teal" else 827
    source=study.crop((left,55,left+362,770))
    layer=Surface(source);rows=[]
    for y in [0,15,70,130,164,185,206,235,271,340,420,505,545,610,670,715]:
        src=[]; dst=[]
        for x in [0,50,128,184,250,316,362]:
            upper=upper_body_point(pose,x,y)
            lower=pose['hip']+[(x-184)*.17,(y-665)*.198]
            src.append([x,y]);dst.append(lerp(upper,lower,band(y,300,610)))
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
    # Register the base of each complete sleeve to the corresponding painted
    # arm opening; otherwise the armless master sticks out behind the cap.
    socket=upper_body_point(pose,47,279) if near else upper_body_point(pose,304,298)
    delta=socket-shoulder
    shoulder=socket
    elbow=elbow+.72*delta
    wrist=wrist+.50*delta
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
    for i in range(FPS):
        frame=render(master,frame_pose(i/FPS),args.outfit)
        frame.save(args.out/f'walk-{i:02d}.png')
        if i%3==0:
            frame.save(args.out/f'pose-{i//3+1}.png')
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
    print('Rendered one phase-registered walk cycle into an atlas.')


if __name__=='__main__':
    main()
