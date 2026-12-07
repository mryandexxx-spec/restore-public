import base64,hashlib,io,json
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).parent
base=json.loads((ROOT.parent/'manifest.json').read_text())
manifest={'durations':base['clips']['bow']['durations'],'variants':{},'encoding':{'format':'WebP','quality':85,'method':6},'sourceCommit':'36c10cd0d772a9674e3a3fd903ed0d8e371a798f'}
assets={};decoded={};metrics={}
for size in [128,192,256]:
 manifest['variants'][str(size)]={};metrics[str(size)]={}
 for action in ['bow','cast']:
  source=Image.open(ROOT.parent/'assets'/f'{action}.png').convert('RGBA');clip=base['clips'][action];scale=size/clip['bodyHeight'];cw,ch=round(384*scale),round(512*scale)
  atlas=Image.new('RGBA',(cw*4,ch*2));frames=[]
  for i,frame in enumerate(clip['frames']):
   x,y,w,h=frame['rect'];cell=source.crop((x,y,x+w,y+h)).resize((cw,ch),Image.Resampling.LANCZOS);atlas.paste(cell,(i%4*cw,i//4*ch));frames.append({'rect':[i%4*cw,i//4*ch,cw,ch],'foot':[frame['foot'][0]*cw/384,frame['foot'][1]*ch/512]})
  out=io.BytesIO();atlas.save(out,'WEBP',quality=85,method=6);data=out.getvalue();decoded[(size,action)]=Image.open(io.BytesIO(data)).convert('RGBA')
  assets[f'{size}-{action}']='data:image/webp;base64,'+base64.b64encode(data).decode()
  manifest['variants'][str(size)][action]={'frames':frames,'bodyHeight':clip['bodyHeight']*ch/512,'bytes':len(data),'rgbaBytes':cw*4*ch*2*4,'sha256':hashlib.sha256(data).hexdigest()}
  metrics[str(size)][action]={'atlas':[cw*4,ch*2],'bytes':len(data),'rgbaBytes':cw*4*ch*2*4}
land=ROOT.parent/'assets/landscape-kit.png'
if not land.exists():land=ROOT.parents[2]/'game/public/world/landscape-kit.png'
out=io.BytesIO();Image.open(land).save(out,'WEBP',lossless=True,method=3)
assets['landscape']='data:image/webp;base64,'+base64.b64encode(out.getvalue()).decode()
template=(ROOT/'preview-template.html').read_text();html=template.replace('__MANIFEST__',json.dumps(manifest)).replace('__ASSETS__',json.dumps(assets)).replace('__PLAYER__',(ROOT/'player.js').read_text())
(ROOT/'RESTORE-07-resolution.html').write_text(html)
(ROOT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n');(ROOT/'metrics.json').write_text(json.dumps(metrics,indent=2)+'\n')
# Precision comparison plate, using the decoded candidate files, no redraw.
plate=Image.new('RGB',(1080,860),'#29372e');draw=ImageDraw.Draw(plate)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',20);small=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',15)
draw.text((25,15),'128 / 192 / 256 — WebP 85',font=font,fill='#eee5cd')
draw.text((25,47),'Одинаковый размер показа · декодированные игровые версии',font=small,fill='#c5cdbb')
for row,action in enumerate(['bow','cast']):
 for col,size in enumerate([128,192,256]):
  v=manifest['variants'][str(size)][action];f=v['frames'][3 if action=='bow' else 4];x,y,w,h=f['rect'];cell=decoded[(size,action)].crop((x,y,x+w,y+h));s=250/v['bodyHeight'];cell=cell.resize((round(w*s),round(h*s)),Image.Resampling.BICUBIC)
  ground=365+row*405;px=175+col*360;plate.paste(cell,(round(px-f['foot'][0]*s),round(ground-f['foot'][1]*s)),cell)
  total=sum(metrics[str(size)][a]['bytes'] for a in ['bow','cast']);draw.text((col*360+80,row*405+82),f'{size} px · {total/1000:.0f} КБ',font=font,fill='#eee5cd')
  draw.text((col*360+110,ground+15),'Лук' if action=='bow' else 'Колдовство',font=small,fill='#c5cdbb')
plate.save(ROOT/'RESTORE-07-resolution.png')
print(json.dumps({'metrics':metrics,'htmlBytes':len(html.encode()),'htmlSha256':hashlib.sha256(html.encode()).hexdigest()}))
