"""Bake the measured stride on the existing guardian. Offline 2D layer rendering."""
import argparse
import json
from pathlib import Path
import numpy as np
from PIL import Image
from walk_study import (A, HEIGHT, SIZE, SS, FPS, PANTS, Surface, arm, band, lerp,
                        limb_point, torso, unit)

SOURCE=json.loads(Path(__file__).with_name('tracked-stride.json').read_text())
DURATION=SOURCE['strikes'][1]-SOURCE['strikes'][0]
ART_SCALE=.149
YAW=np.deg2rad(40)
ELEVATION=np.deg2rad(6)
TRACKS={key:np.asarray(values) for key,values in SOURCE['markers'].items()}
PELVIS=sum(TRACKS[k] for k in ['RASI','RPSI','LASI','LPSI'])/4
PROGRESSION=PELVIS[-1,:2]-PELVIS[0,:2]
FORWARD=PROGRESSION/np.linalg.norm(PROGRESSION)
LATERAL=np.array([FORWARD[1],-FORWARD[0]])
ADVANCE=ART_SCALE*np.linalg.norm(PROGRESSION)*np.cos(YAW)
DEPTH_ADVANCE=ART_SCALE*np.linalg.norm(PROGRESSION)*np.sin(YAW)*np.sin(ELEVATION)

def sample_recording():
    # Keep whole-body sway relative to straight uniform progression. Close the
    # small inter-stride residual of each marker about its average endpoint.
    phase=np.linspace(0,1,25)[:,None]
    tracks={}
    for name,points in TRACKS.items():
        local=points.copy()
        local[:,:2]-=PELVIS[0,:2]+phase*PROGRESSION
        local-=(phase-.5)*(local[-1]-local[0])
        tracks[name]=local
    return tracks

LOCAL=sample_recording()

def screen(point):
    forward=point[:2]@FORWARD
    across=point[:2]@LATERAL
    x=forward*np.cos(YAW)-across*np.sin(YAW)
    depth=forward*np.sin(YAW)+across*np.cos(YAW)
    return A([132+ART_SCALE*x,295+ART_SCALE*(depth*np.sin(ELEVATION)-point[2]*np.cos(ELEVATION))])

def frame_pose(i):
    m={k:v[i] for k,v in LOCAL.items()}
    center=sum(m[n] for n in ('RASI','RPSI','LASI','LPSI'))/4
    # Flesh/garment registration: ASIS/PSIS are surface marks above the hip.
    joint_origin=center+[0,0,-88]
    pose={'hip':screen(joint_origin)}
    for side,s in [('near','R'),('far','L')]:
        hemipelvis=(m[s+'ASI']+m[s+'PSI'])/2
        pose[side+'Hip']=screen(joint_origin+.87*(hemipelvis-center))
        pose[side+'Knee']=screen(m[s+'FEO'])
        pose[side+'Ankle']=screen(m[s+'TIO'])
        shoulder=screen(m[s+'SHO'])
        # Preserve the standing master's trunk length and leg proportions.
        pose[side+'Shoulder']=pose['hip']+.91*(shoulder-pose['hip'])
        pose[side+'Elbow']=pose[side+'Shoulder']+.88*(screen(m[s+'ELB'])-shoulder)
        wrist=screen((m[s+'WRA']+m[s+'WRB'])/2)
        pose[side+'Wrist']=pose[side+'Elbow']+.93*(wrist-screen(m[s+'ELB']))
        heel,toe=m[s+'HEE'].copy(),m[s+'TOE'].copy()
        # Skin markers are above the ground. Extend heel to toe-spring to fit
        # the painted sole, and level the two marker offsets in flat stance.
        heel[2]-=np.percentile(LOCAL[s+'HEE'][:-1,2],8)
        toe[2]-=np.percentile(LOCAL[s+'TOE'][:-1,2],15)
        pose[side+'Heel']=screen(heel)
        pose[side+'Toe']=screen(toe)
    delta=pose['farShoulder']-pose['nearShoulder']
    neutral=np.mean([screen(LOCAL['LSHO'][j])-screen(LOCAL['RSHO'][j]) for j in range(24)],axis=0)
    pose['roll']=(delta[1]-neutral[1])/max(neutral[0],1)
    return pose

def cloth_rows(p,side):
    near=side=='near'
    oh,ok,oa,heel,toe=map(A,[(203,490),(170,633),(148,817),(119,880),(206,880)] if near
                           else [(279,490),(280,633),(275,817),(246,875),(358,875)])
    hip,knee,ankle,ph,pt=(p[side+k] for k in ('Hip','Knee','Ankle','Heel','Toe'))
    # A rotating sole and a separately moving shank meet at their measured
    # ankle. At the instep the two surfaces blend across a band of leather.
    sole_width=toe[0]-heel[0]
    axis=unit(pt-ph)
    normal=A([-axis[1],axis[0]])
    # The toe marker sits over the forefoot. The boot has a projecting toe.
    # Preserve leather thickness even when the ankle and heel are edge-on.
    step=1.12*(pt-ph)/sole_width
    sole_end=pt+.07*(pt-ph)
    fraction=max(0.,axis[1])**2
    toe_axis=unit((1-.68*fraction)*axis+.68*fraction*A([1.,0.]))
    toe_step=toe_axis*np.linalg.norm(step)
    ball_x=lerp(heel[0],toe[0],.77)
    ball=sole_end-(toe[0]-ball_x)*toe_step
    def shoe_point(x,y):
        if x>ball_x:
            along=ball+(x-ball_x)*toe_step
            across=unit(lerp(normal,A([-toe_axis[1],toe_axis[0]]),
                             band(x,ball_x,toe[0])))
        else:
            along=ball+(x-ball_x)*step
            across=normal
        return along+across*(y-heel[1])*.205
    instep=shoe_point(*oa)
    cuff=ankle+.47*(instep-ankle)
    rows=[]
    for y,l,mn,mf,r in PANTS:
        span=(l,mn) if near else (mf,r)
        src=[]; dst=[]
        for u in np.linspace(0,1,7):
            x=lerp(*span,u);point=A([x,y]); med=u if near else 1-u
            thigh=limb_point(point,(oh,ok),(hip,knee),.255)
            calf=limb_point(point,(ok,oa),(knee,cuff),.245)
            leg=lerp(thigh,calf,band(y,605,667))
            fixed=p['hip']+[(x-239)*.267,(y-490)*.31]
            # Share the fork at the top. Below the crotch, the medial contour
            # belongs to its own thigh; the far leg can pass behind the near one.
            loc=lerp(fixed,leg,band(y,475+45*med,558+24*med))
            shoe=shoe_point(x,y)
            loc=lerp(loc,shoe,band(y,790,842))
            sample=x
            if near and 450<=y<=590:
                clear=np.interp(y,[450,477,501,532,551,560,580,590],[164,181,185,185,184,158,138,132])
                sample=lerp(max(l,clear),mn,u)
            src.append([sample,y]);dst.append(loc)
        rows.append((src,dst))
    return rows

def cloth(study,p,side):
    near=side=='near'
    sheet=Surface(study);sheet.strips(cloth_rows(p,side))
    if not near:
        sheet.rgba[:,:,:3]=(sheet.rgba[:,:,:3]*.87).astype(np.uint8)
    return sheet.image()

def render(study,p,outfit):
    pic=Image.new('RGBA',(SIZE*SS,HEIGHT*SS))
    for layer in (arm(study,p,'far',outfit),cloth(study,p,'far'),cloth(study,p,'near'),
                  torso(study,p,outfit),arm(study,p,'near',outfit)):
        pic.alpha_composite(layer)
    return pic.resize((SIZE,HEIGHT),Image.Resampling.LANCZOS)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--outfit',choices=['teal','ochre'],default='teal')
    args=parser.parse_args(); args.out.mkdir(exist_ok=True,parents=True)
    study=Image.open(args.assets/'guardian-body-study.png').convert('RGBA').resize((1254,1254),Image.Resampling.LANCZOS)
    atlas=Image.new('RGBA',(6*SIZE,4*HEIGHT))
    boxes={}
    for i in range(FPS):
        frame=render(study,frame_pose(i),args.outfit)
        key=f'walk-{i:02}';x=i%6*SIZE;y=i//6*HEIGHT
        frame.save(args.out/(key+'.png'));atlas.paste(frame,(x,y))
        size=dict(w=SIZE,h=HEIGHT)
        boxes[key]=dict(frame=dict(x=x,y=y,**size),rotated=False,trimmed=False,spriteSourceSize=dict(x=0,y=0,**size),sourceSize=size,pivot=dict(x=.5,y=295/HEIGHT))
    stem=args.outfit+'-reference-walk'
    atlas.save(args.out/(stem+'.png'))
    (args.out/(stem+'.json')).write_text(json.dumps(dict(frames=boxes,meta=dict(image=stem+'.png',size=dict(w=atlas.width,h=atlas.height),scale='1')),separators=(',',':'))+'\n')
if __name__=='__main__':
    main()
