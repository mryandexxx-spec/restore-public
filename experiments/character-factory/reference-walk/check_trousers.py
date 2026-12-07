"""Verify the A/B comparison using the reconstructed sprites in both atlases."""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
from review_tracked import load_strip
from tracked_walk import DURATION
from painted_trousers import KEYS, bracket

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ('previous','painted','report'):
        parser.add_argument('--'+name,required=True,type=Path)
    args=parser.parse_args()
    base=Path(__file__).parent
    checked={}
    for skin in ('teal','ochre'):
        old=load_strip(args.previous/skin,skin)
        new=load_strip(args.painted/skin,skin)
        old_meta=(args.previous/skin/(skin+'-reference-walk.json')).read_bytes()
        new_meta=(args.painted/skin/(skin+'-reference-walk.json')).read_bytes()
        assert old_meta==new_meta
        assert len({im.tobytes() for im in new})==24
        recorded=[]
        for a,b in zip(old,new):
            x=np.asarray(a).astype('int16');y=np.asarray(b).astype('int16')
            d=np.abs(x-y).max(axis=2)
            assert d[:140].max()==0 and d[263:].max()==0
            changed=(d>5)&(np.maximum(x[:,:,3],y[:,:,3])>128)
            at=np.where(changed)[0]
            assert len(at)>400 and at.min()>=155 and at.max()<263
            recorded.append((int(at.min()),int(at.max()),int(len(at))))
        checked[skin]=dict(uniqueFrames=24,changedY=[min(i[0] for i in recorded),max(i[1] for i in recorded)],
                           changedOpaquePixels=[min(i[2] for i in recorded),max(i[2] for i in recorded)])
    for index,key in enumerate(KEYS):
        assert bracket(key['frame'])[0]==index and bracket(key['frame'])[2]==0
    assert bracket(24)==(2,0,1.0)
    for teal,ochre in zip(load_strip(args.painted/'teal','teal'),load_strip(args.painted/'ochre','ochre')):
        assert np.array_equal(np.asarray(teal)[223:],np.asarray(ochre)[223:])
    result=dict(sourceMotionSha256=hashlib.sha256((base/'tracked-stride.json').read_bytes()).hexdigest(),
                poseFrames=[k['frame'] for k in KEYS],duration=DURATION,skins=checked,
                atlasLayout='identical to comparison',unchangedPixels='head above y=140 and boots from y=263',
                costumeReuse='identical pixels below y=223',loop='key 0 reached at frame 24')
    args.report.write_text(json.dumps(result,indent=2)+'\n')
    print(checked)
if __name__=='__main__':main()
