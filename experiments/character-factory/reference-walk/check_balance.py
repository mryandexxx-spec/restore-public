"""Regression checks for the two defects seen in the exported walk."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import numpy as np
from PIL import Image
from cycle import ADVANCE, BOOT_LENGTH, FPS, SUPPORT, frame_pose
from walk_study import MASTER_SCALE, SIZE, HEIGHT, SS, lower_layer, upper_body_point


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ('assets','teal','ochre','report'):
        parser.add_argument('--'+key,type=Path,required=True)
    args=parser.parse_args()
    master=Image.open(args.assets/'guardian-body-study.png').convert('RGBA').resize((1254,1254),Image.Resampling.LANCZOS)
    report={'fps':FPS,'groundSpeed':float(ADVANCE),'limbs':{},'outfits':{}}
    traces={}
    for side,offset in [('near',0),('far',FPS//2)]:
        bottoms=[]; toe_x=[]; pivot_errors=[]
        for i in range(FPS):
            pose=frame_pose(((i+offset)%FPS)/FPS)
            limb=lower_layer(master,pose,side)
            alpha=np.asarray(limb)[:,:,3]
            y,_=np.nonzero(alpha>127)
            bottom=(y.max()+.5)/SS
            assert abs(bottom-pose[side+'Floor'])<=.75, (side,i,'painted sole')
            bottoms.append(float(bottom))
            toe,heel=pose[side+'Toe'],pose[side+'Heel']
            toe_x.append(float(toe[0]))
            if i/FPS<=SUPPORT:
                # The active pivot changes when the heel lifts. In world space
                # the heel at landing and the toe at push-off share a fixed sole.
                pivot=heel[0] if toe[1]<heel[1] else toe[0]-BOOT_LENGTH
                pivot_errors.append(float(pivot+i*ADVANCE/FPS))
        assert np.ptp(pivot_errors)<1e-8, (side,'stance drift')
        assert np.ptp(bottoms[:int(SUPPORT*FPS)+1])<=.5
        assert np.ptp(bottoms)>=10
        traces[side]=np.asarray(bottoms)-bottoms[0]
        report['limbs'][side]={'relativeToeSpanPx':round(float(np.ptp(toe_x)),2),
            'peakPaintedSoleClearancePx':float(np.ptp(bottoms)),
            'worldPivotDriftPx':round(float(np.ptp(pivot_errors)),6),'phaseAlignedBottomsPx':bottoms}
    paired=float(np.max(np.abs(traces['near']-traces['far'])))
    assert paired<=.5, 'unequal lift on alternate steps'
    report['maximumPairedSoleDisagreementPx']=paired
    neck=[]; face=[]
    for i in range(FPS):
        pose=frame_pose(i/FPS)
        chin=upper_body_point(pose,222,164)
        collar=upper_body_point(pose,233,206)
        crown=upper_body_point(pose,222,15)
        neck.append(float(np.linalg.norm(chin-collar)))
        face.append(float(np.linalg.norm(chin-crown)))
    expected=MASTER_SCALE*np.hypot((233-222)*(134-40)/(164-15),159-134)
    assert np.max(np.abs(np.asarray(neck)-expected))<1e-8
    assert np.max(np.abs(np.asarray(face)-MASTER_SCALE*(134-40)))<1e-8
    report['chinToCollarPx']={'min':min(neck),'max':max(neck),'registeredMaster':float(expected)}
    report['crownToChinPx']=face[0]
    lower_bands={}
    for costume,folder in [('teal',args.teal),('ochre',args.ochre)]:
        stem=costume+'-reference-walk'
        atlas_path=folder/(stem+'.png'); atlas=Image.open(atlas_path).convert('RGBA')
        entries=json.loads((folder/(stem+'.json')).read_text())['frames']
        assert len(entries)==FPS and atlas.size==(6*SIZE,4*HEIGHT)
        painted=[]; boots=[]
        for i in range(FPS):
            name=f'walk-{i:02d}';r=entries[name]['frame']
            frame=atlas.crop((r['x'],r['y'],r['x']+r['w'],r['y']+r['h']))
            with Image.open(folder/(name+'.png')) as original:
                assert frame.tobytes()==original.tobytes()
            a,b,c,d=frame.getchannel('A').getbbox()
            assert 0<a<c<SIZE and 0<b<d<HEIGHT
            painted.append(sha256(frame.tobytes()).hexdigest())
            boots.append(sha256(frame.crop((0,235,SIZE,HEIGHT)).tobytes()).hexdigest())
        assert len(set(painted))==FPS
        lower_bands[costume]=boots
        report['outfits'][costume]={'frames':len(painted),'atlasSHA256':sha256(atlas_path.read_bytes()).hexdigest()}
    assert lower_bands['teal']==lower_bands['ochre']
    args.report.write_text(json.dumps(report,indent=2)+'\n')
    print('Verified both exports, support, opposite half-cycle, and portrait registration.')


if __name__=='__main__':
    main()
