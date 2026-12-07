"""Make the matched owner-review MP4 from the published old atlas, new exposures and NGA scan."""
import argparse
import json
import subprocess
from pathlib import Path
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont
from cycle import CONTACT, DATA

parser=argparse.ArgumentParser(description=__doc__)
for key in ('baseline','teal','ochre','photo','out'):
    parser.add_argument('--'+key,type=Path,required=True)
args=parser.parse_args()
W,H,FPS=800,532,24
font=lambda n,b=False:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans'+('-Bold' if b else '')+'.ttf',n)
bg='#dfdcd3';ink='#273733';quiet='#53615b'
src=Image.open(args.photo).convert('RGB')
scale=src.width/1500


@lru_cache(None)
def old_frame(costume,i):
    a=Image.open(args.baseline/(costume+'-walk.png')).convert('RGBA')
    data=json.loads((args.baseline/(costume+'-walk.json')).read_text())['frames'][f'walk_{i:03d}']
    r=data['frame']; tile=a.crop((r['x'],r['y'],r['x']+r['w'],r['y']+r['h']))
    off=data['spriteSourceSize'];size=data['sourceSize'];pv=data['pivot']
    return tile,(size['w']*pv['x']-off['x'],size['h']*pv['y']-off['y'])


def paste(im,tile,anchor,to,mul):
    scaled=tile.resize((round(tile.width*mul),round(tile.height*mul)),Image.Resampling.LANCZOS)
    im.paste(scaled,(round(to[0]-anchor[0]*mul),round(to[1]-anchor[1]*mul)),scaled)


def panel(mode,i,costume,zoom=False):
    im=Image.new('RGB',(388,364),bg)
    if mode=='old':
        # Both cycles now begin with the near foot forward. Match the near
        # foot's rear-to-front passage, not the unrelated source frame numbers.
        tile,anch=old_frame(costume,round(i/24*20)%20)
        paste(im,tile,anch,(178,328),1.63)
    elif mode=='new':
        tile=Image.open((args.teal if costume=='teal' else args.ochre)/f'walk-{i:02d}.png')
        paste(im,tile,(132,295),(178,328),1.215)
    else:
        phase=(i//3+CONTACT['near'])%8; left=DATA['cropX'][phase];hip=DATA['poses'][phase][7][0]
        tile=src.crop(tuple(round(z*scale) for z in [left+2,12,left+178,243])).convert('RGBA')
        paste(im,tile,((hip-2)*scale,225*scale),(178,328),1.48/scale)
    if zoom:
        im=im.crop((86,127,275,300)).resize((388,355),Image.Resampling.LANCZOS)
    return im


def frame(kind,i):
    zoom=kind==2; source=kind==1
    costume='ochre' if kind==3 else 'teal'
    if source: title='От съёмки к позе'; left='Мейбридж · таблица 5';right='Согласованный шаг';foot='Фазы двух ног сведены к единому циклу стража'
    elif zoom: title='Таз и верх бёдер · замедлено';left='Прежняя сборка';right='Цельный рисунок таза';foot='На широком шаге видна деформация складок'
    elif kind==3: title='Второй костюм';left='Прежняя сборка';right='Те же позы шага';foot='Оба новых костюма используют одну разметку движения'
    else: title='Походка стража';left='Прежняя сборка';right='По разметке съёмки';foot='В обеих колонках цикл занимает одну секунду'
    im=Image.new('RGB',(W,H),bg);d=ImageDraw.Draw(im)
    d.rectangle((0,0,W,65),fill=ink);d.text((20,13),title,font=font(30,True),fill='#f8f5e9')
    d.text((21,82),left,font=font(22),fill=quiet);d.text((424,82),right,font=font(22),fill=ink)
    d.line((400,83,400,480),fill='#babbb0',width=1)
    im.paste(panel('photo' if source else 'old',i,costume,zoom),(6,113))
    im.paste(panel('new',i if not source else i//3*3,costume,zoom),(406,113))
    d.text((20,489),foot,font=font(19),fill=quiet)
    return im


sections=[(0,3,1),(1,2,2),(2,2,2),(3,2,1)]
proc=subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24',
    '-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p',
    '-movflags','+faststart',str(args.out)],stdin=subprocess.PIPE)
for kind,cycles,dwell in sections:
    images=[frame(kind,i).tobytes() for i in range(24)]
    for _ in range(cycles):
        for img in images:
            for __ in range(dwell):
                proc.stdin.write(img)
proc.stdin.close()
if proc.wait():
    raise RuntimeError('ffmpeg failed')
