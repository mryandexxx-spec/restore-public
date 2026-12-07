"""Measure the recorded guide, inspect the decoded atlas and both costume exports."""
import argparse
import json
from pathlib import Path
import numpy as np
from PIL import Image
from tracked_walk import ADVANCE,DEPTH_ADVANCE,DURATION,frame_pose
from review_tracked import load_strip

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ('teal','ochre','out'):parser.add_argument('--'+name,required=True,type=Path)
    args=parser.parse_args()
    poses=[frame_pose(i) for i in range(25)]
    seam=max(float(np.max(np.abs(poses[0][key]-poses[24][key]))) for key in poses[0])
    assert seam<.00001
    report={'duration_s':round(DURATION,3),'frames':24,'playback_fps':24/DURATION,
            'stride_screen_px':[round(ADVANCE,2),round(DEPTH_ADVANCE,2)],
            'seam_endpoint_error_px':round(seam,5),'marker_world_drift_px':{}}
    def world(i,key):
        return poses[i][key]+np.array([ADVANCE,DEPTH_ADVANCE])*i/24
    for side,interval in [('near',range(3,9)),('far',range(15,21))]:
        for landmark in ['Heel','Toe']:
            points=np.stack([world(i,side+landmark) for i in interval])
            shift=np.max(np.linalg.norm(points-points[0],axis=1))
            report['marker_world_drift_px'][side+landmark]=round(float(shift),2)
    report['registered_pelvis_range_px']=np.ptp(np.stack([p['hip'] for p in poses[:-1]]),axis=0).round(2).tolist()
    a,b=load_strip(args.teal,'teal'),load_strip(args.ochre,'ochre')
    assert all(im.size==(264,325) and im.getchannel('A').getextrema()==(0,255) for im in a+b)
    assert len({im.tobytes() for im in a})==len({im.tobytes() for im in b})==24
    assert all(np.array_equal(np.asarray(x)[225:],np.asarray(y)[225:]) for x,y in zip(a,b))
    report['shared_boots_pixel_identical_below_y']=225
    kernel=[]
    for im in a:
        x0,y0,x1,y1=im.getchannel('A').point(lambda p:255 if p>128 else 0).getbbox()
        assert 0<x0<x1<264 and 0<y0<y1<325
        kernel.append([x0,y0,x1,y1])
    report['painted_silhouette_extrema']=[min(r[0] for r in kernel),min(r[1] for r in kernel),max(r[2] for r in kernel),max(r[3] for r in kernel)]
    args.out.write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report))
if __name__=='__main__':main()
