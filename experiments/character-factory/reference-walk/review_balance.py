"""Compare the previous and current walk atlases at their native 24 fps."""
import argparse
import json
import subprocess
from functools import lru_cache
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from cycle import ADVANCE, CONTACT, FPS
from walk_study import MASTER_SCALE

W,H = 804,528
BG, INK, SOFT = '#dedbd2', '#243431', '#4b5a53'
ROOT_X,GROUND = 132,295


def font(size,bold=False):
    name = 'DejaVuSans-Bold.ttf' if bold else 'DejaVuSans.ttf'
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/'+name,size)


@lru_cache(None)
def strip(folder,skin):
    name = skin+'-reference-walk'
    atlas = Image.open(folder/(name+'.png')).convert('RGBA')
    entries = json.loads((folder/(name+'.json')).read_text())['frames']
    result = []
    for i in range(FPS):
        f = entries[f'walk-{i:02d}']['frame']
        result.append(atlas.crop((f['x'],f['y'],f['x']+f['w'],f['y']+f['h'])))
    return result


def paste_at(canvas, img, source_anchor, dest, scale):
    resized = img.resize(tuple(round(i*scale) for i in img.size),Image.Resampling.LANCZOS)
    xy = tuple(round(d-s*scale) for s,d in zip(source_anchor,dest))
    canvas.paste(resized,xy,resized)


def panel(mode, image, tick, scale, zoom=False):
    view = Image.new('RGB',(386,341),BG)
    if zoom:
        # Keep a fixed crop for the entire moving portrait.
        paste_at(view,image,(132,79) if mode=='painted' else (230,173),
                 (185,163),scale if mode=='painted' else scale*MASTER_SCALE)
    else:
        d=ImageDraw.Draw(view)
        d.line((10,321,375,321),fill='#b9b8ab',width=1)
        for j in range(10):
            x=22+46*j-(tick*ADVANCE/FPS*scale)%46
            if 12<x<372:
                d.line((round(x),322,round(x-4),326),fill='#a3a498',width=2)
        paste_at(view,image,(ROOT_X,GROUND),(183,317),scale)
    return view


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ('previous','teal','ochre','master','out'):
        parser.add_argument('--'+key,type=Path,required=True)
    args=parser.parse_args()
    master=Image.open(args.master).convert('RGBA').resize((1254,1254),Image.Resampling.LANCZOS).crop((0,0,410,905))
    previous=strip(args.previous,'teal')
    teal=strip(args.teal,'teal')
    ochre=strip(args.ochre,'ochre')
    # Previous photo exposure 4 is first heel strike of the near foot.
    offset=CONTACT['near']*3
    sections=[
        ('Походка · обычная скорость','Предыдущая версия','Исправленная версия','Один масштаб и темп. Штрихи отмечают движение земли.',4,1),
        ('Перенос веса · вдвое медленнее','Предыдущая версия','Исправленная версия','Обе ноги видны в переносе и в момент касания земли.',1,2),
        ('Шея и воротник','Исходный рисунок','Исправленная версия','Пропорции лица и высоту воротника можно сверить в движении.',3,1),
        ('Одна походка в двух костюмах','Бирюзовый','Охристый','Шаг показан в обычном темпе.',3,1)]
    proc=subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24',
        '-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p',
        '-movflags','+faststart',str(args.out)],stdin=subprocess.PIPE)
    for n,(title,lbl,rbl,note,cycles,dwell) in enumerate(sections):
        for tick in range(cycles*FPS):
            i=tick%FPS
            if n==2:
                left=panel('master',master,tick,3.2,True)
                right=panel('painted',teal[i],tick,3.2,True)
            else:
                left=panel('painted',teal[i] if n==3 else previous[(i+offset)%FPS],tick,1.16)
                right=panel('painted',ochre[i] if n==3 else teal[i],tick,1.16)
            frame=Image.new('RGB',(W,H),BG)
            draw=ImageDraw.Draw(frame)
            draw.rectangle((0,0,W,62),fill=INK)
            draw.text((21,11),title,font=font(30,True),fill='#fffaf0')
            draw.text((20,79),lbl,font=font(22),fill=SOFT)
            draw.text((421,79),rbl,font=font(22),fill=INK)
            draw.line((401,82,401,467),fill='#b6b9ae',width=1)
            frame.paste(left,(8,117))
            frame.paste(right,(409,117))
            draw.text((20,477),note,font=font(18),fill=SOFT)
            rendered=frame.tobytes()
            for _ in range(dwell):
                proc.stdin.write(rendered)
    proc.stdin.close()
    if proc.wait():
        raise RuntimeError('ffmpeg encoding failed')


if __name__=='__main__':
    main()
