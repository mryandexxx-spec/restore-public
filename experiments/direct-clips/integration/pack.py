from pathlib import Path
import json,re,hashlib,io
import numpy as np
from PIL import Image
R=Path(__file__).parent;out=R/'runtime/actors';out.mkdir(parents=True,exist_ok=True)
old=R.parent;body=json.loads((R/'body-template.json').read_text())
assets=[];meta={};provenance={'schema':1,'kind':'direct-clips-I1','sourceResolution':256,'encoding':{'format':'WebP','quality':85,'method':6},'generatedBy':'image_gen.imagegen in chat','sources':[]}
baseMeta=json.loads((old/'manifest.json').read_text())['clips'];repeat=json.loads((old/'repeatability/manifest.json').read_text())['variants']
sources={
 'forest-base':(old/'assets/guardian.png',3,3,382),
 'scarlet-base':(R/'sources/scarlet-base.png',3,3,382),
 'forest-bow':(old/'assets/bow.png',4,2,438),
 'scarlet-bow':(old/'repeatability/assets/costume.png',4,2,438),
 'forest-composite':(R/'sources/forest-composite.png',4,2,438),
 'scarlet-composite':(old/'repeatability/assets/combined.png',4,2,438),
 'forest-cast':(old/'assets/cast.png',4,2,448),
 'scarlet-cast':(R/'sources/scarlet-cast.png',4,2,448),
}
poses=['idle','walk-a','walk-b','windup','strike','cast','dodge','recoil','defeated']
for name,(path,cols,rows,height) in sources.items():
 im=Image.open(path).convert('RGBA');a=np.array(im);assert np.median(a[:,:,3])<=1,(name,'matte');w,h=im.size;assert w%cols==0 and h%rows==0
 sw,sh=w//cols,h//rows;cw,ch=round(sw*256/height),round(sh*256/height);atlas=Image.new('RGBA',(cw*cols,ch*rows));frames=[]
 for i in range(cols*rows):
  x,y=i%cols*sw,i//cols*sh;cell=im.crop((x,y,x+sw,y+sh));atlas.paste(cell.resize((cw,ch),Image.Resampling.LANCZOS),(i%cols*cw,i//cols*ch))
  if name.endswith('-base'):
   f=body['frames'][poses[i]];foot=[f['foot']['x'],f['foot']['y']];hand=[f['hand']['x'],f['hand']['y']]
  else:
   b=np.array(cell);yy,xx=np.indices((sh,sw));fy,fx=np.where((b[:,:,3]>100)&(yy>sh*.82)&(xx<sw*.78));assert len(fx)>200
   foot=[(int(fx.min())+int(fx.max()))/2,int(fy.max())];hand=None
   if name=='forest-bow':foot=baseMeta['bow']['frames'][i]['foot']
   if name=='forest-cast':foot=baseMeta['cast']['frames'][i]['foot']
  f={'rect':[i%cols*cw,i//cols*ch,cw,ch],'foot':[foot[0]*cw/sw,foot[1]*ch/sh]}
  if hand:f['hand']=[hand[0]*cw/sw,hand[1]*ch/sh]
  frames.append(f)
 data=io.BytesIO();atlas.save(data,'WEBP',quality=85,method=6);data=data.getvalue();file='direct-'+name+'.webp';(out/file).write_bytes(data)
 key='direct-'+name;assets.append({'id':key,'key':key,'file':'actors/'+file,'width':atlas.width,'height':atlas.height,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()})
 meta[name]={'texture':key,'bodyHeight':height*ch/sh,'frames':frames}
 provenance['sources'].append({'asset':key,'sourceName':path.name,'sourceSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'width':w,'height':h,'alphaMedian':float(np.median(a[:,:,3]))})
# Two small independent held sprites; no body pixels in this atlas.
im=Image.open(R/'sources/held-bows.png').convert('RGBA');sw,sh=im.width//2,im.height;atlas=Image.new('RGBA',(192,256));held=[]
for i in range(2):
 cell=im.crop((i*sw,0,(i+1)*sw,sh)).resize((96,256),Image.Resampling.LANCZOS);atlas.paste(cell,(i*96,0));held.append({'rect':[i*96,0,96,256],'grip':[72,128]})
buf=io.BytesIO();atlas.save(buf,'WEBP',quality=85,method=6);data=buf.getvalue();(out/'direct-held-bows.webp').write_bytes(data);assets.append({'id':'direct-held-bows','key':'direct-held-bows','file':'actors/direct-held-bows.webp','width':192,'height':256,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()})
provenance['sources'].append({'asset':'direct-held-bows','sourceName':'held-bows.png','sourceSha256':hashlib.sha256((R/'sources/held-bows.png').read_bytes()).hexdigest()})
provenance['assets']=assets;provenance['decodedRGBABytes']=sum(a['width']*a['height']*4 for a in assets);provenance['downloadBytes']=sum(a['bytes'] for a in assets)
(out/'direct-provenance.json').write_text(json.dumps(provenance,indent=2)+'\n')
(R/'runtime/direct-art-data.ts').write_text('// Generated atlas calibration; source and runtime hashes are in direct-provenance.json.\nexport const directAssets = '+json.dumps(assets,indent=2)+' as const;\nexport const directClips = '+json.dumps(meta,indent=2)+' as const;\nexport const heldBowFrames = '+json.dumps(held)+' as const;\n')
print(json.dumps({k:provenance[k] for k in ['downloadBytes','decodedRGBABytes']}))
