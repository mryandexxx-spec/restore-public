"""Reproducible packaging of three linked controls; no source repainting."""
import base64, hashlib, io, json
from pathlib import Path
import numpy as np
from PIL import Image

ROOT=Path(__file__).parent
SOURCES={'base':ROOT.parent/'assets/bow.png','costume':ROOT/'assets/costume.png','combined':ROOT/'assets/combined.png'}
DURATIONS=[.42,.16,.16,.22,.12,.18,.18,.48]
manifest={'version':2,'durations':DURATIONS,'bodyHeight':438,'variants':{},'controlPairs':[['base','costume'],['costume','combined']]}
metrics={'sources':{},'manualFrameAnchors':0,'motionAuthoringChanges':0,'interpolation':False,'factorialMatrixComplete':False,'missingControl':'original costume + alternate bow; isolated edit blocked twice'}
assets={}
arrays={}
for name,path in SOURCES.items():
 im=Image.open(path).convert('RGBA');a=np.array(im);arrays[name]=a
 assert im.size==(1536,1024)
 assert np.median(a[:,:,3])<=1, 'Visible matte'
 frames=[]
 for i in range(8):
  x,y=i%4*384,i//4*512;b=a[y:y+512,x:x+384];yy,xx=np.indices(b.shape[:2]);m=(b[:,:,3]>100)&(yy>420)&(xx<300);fy,fx=np.where(m)
  assert len(fx)>500
  frames.append({'rect':[x,y,384,512],'foot':[(int(fx.min())+int(fx.max()))/2,int(fy.max())]})
 manifest['variants'][name]={'frames':frames,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}
 encoded=io.BytesIO();im.save(encoded,'WEBP',lossless=True,exact=True,method=6)
 assert np.array_equal(a,np.array(Image.open(io.BytesIO(encoded.getvalue())).convert('RGBA')))
 assets[name]='data:image/webp;base64,'+base64.b64encode(encoded.getvalue()).decode()
 metrics['sources'][name]={'pngBytes':path.stat().st_size,'alphaMin':int(a[:,:,3].min()),'alphaMedian':float(np.median(a[:,:,3])),'webpBytes':len(encoded.getvalue()),'sha256':manifest['variants'][name]['sha256']}

# Compare regions well inside the figure, away from the held object. A literal
# independent equipment layer would leave every RGBA pixel in this mask intact.
body=[]
for i in range(8):
 x,y=i%4*384,i//4*512
 a=arrays['costume'][y:y+512,x:x+384];b=arrays['combined'][y:y+512,x:x+384]
 mask=np.zeros(a.shape[:2],dtype=bool)
 for x0,y0,x1,y1 in [(130,40,210,110),(105,165,220,275),(95,325,225,450)]:mask[y0:y1,x0:x1]=True
 mask&=a[:,:,3]>200
 delta=np.abs(a.astype(np.int16)-b.astype(np.int16))
 body.append({'frame':i,'pixels':int(mask.sum()),'exactRGBAUnchanged':int((np.all(a==b,axis=2)&mask).sum()),'meanRGBDelta':float(delta[:,:,:3][mask].mean()),'rgbDeltaOver16Percent':float((np.max(delta[:,:,:3],axis=2)[mask]>16).mean()*100)})
metrics['sameCostumeWeaponChangeBodyRegions']=body
metrics['independentBodyPixelsPreserved']=all(x['exactRGBAUnchanged']==x['pixels'] for x in body)
metrics['sameTimingHashAllVariants']=hashlib.sha256(json.dumps(DURATIONS,separators=(',',':')).encode()).hexdigest()
land=ROOT.parent/'assets/landscape-kit.png'
if not land.exists():land=ROOT.parents[2]/'game/public/world/landscape-kit.png'
im=Image.open(land).convert('RGBA');encoded=io.BytesIO();im.save(encoded,'WEBP',lossless=True,exact=True,method=6)
assets['landscape']='data:image/webp;base64,'+base64.b64encode(encoded.getvalue()).decode()
html=(ROOT/'preview-template.html').read_text().replace('__MANIFEST__',json.dumps(manifest)).replace('__ASSETS__',json.dumps(assets)).replace('__PLAYER__',(ROOT/'player.js').read_text())
(ROOT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
(ROOT/'metrics.json').write_text(json.dumps(metrics,indent=2)+'\n')
out=ROOT/'RESTORE-07-direct-clips-R2.html';out.write_text(html)
print(json.dumps({'htmlBytes':out.stat().st_size,'bodyPixelInvariant':metrics['independentBodyPixelsPreserved'],'bodyDeltaPerFrame':[round(x['meanRGBDelta'],2) for x in body],'repeatTimingHash':metrics['sameTimingHashAllVariants']}))
