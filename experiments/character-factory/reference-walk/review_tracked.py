"""Film the previous and measured walks plus their source guide. Requires FFmpeg."""
import argparse
import json
import subprocess
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from tracked_walk import ADVANCE,DEPTH_ADVANCE,DURATION,frame_pose
from cycle import ADVANCE as PREVIOUS_ADVANCE
W,H=780,516
PAPER='#e9e5d9'
INK='#263a36'
MUTED='#53655f'
FPS=48

def font(size,bold=False):
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans'+('-Bold' if bold else '')+'.ttf',size)

def load_strip(folder,skin):
    name=skin+'-reference-walk'
    atlas=Image.open(folder/(name+'.png')).convert('RGBA')
    entries=json.loads((folder/(name+'.json')).read_text())['frames']
    frames=[]
    for i in range(24):
        r=entries[f'walk-{i:02}']['frame']
        frames.append(atlas.crop((r['x'],r['y'],r['x']+r['w'],r['y']+r['h'])))
    return frames

def grid(draw,xrange,base_y,travel,depth,scale,origin_x):
    slope=depth/travel if travel else 0
    for xx in range(xrange[0]+12,xrange[1]-7):
        yy=base_y+(xx-origin_x)*slope
        draw.point((xx,round(yy)),fill='#c7c7b7')
    phase=(origin_x-travel*scale)%38
    for j in range(-2,24):
        x=j*38+phase
        if xrange[0]+8<x<xrange[1]-8:
            y=base_y+(x-origin_x)*slope
            draw.line((int(x)-3,int(y+4),int(x)+2,int(y)),fill='#a8ad9e',width=2)

def paste(frame,sprite,root,scale):
    img=sprite.resize((round(sprite.width*scale),round(sprite.height*scale)),Image.Resampling.LANCZOS)
    frame.paste(img,(round(root[0]-132*scale),round(root[1]-295*scale)),img)

def guides(frame,p,x,y,scale):
    def xy(k):
        a,b=p[k];return (round(x+(a-132)*scale),round(y+(b-295)*scale))
    d=ImageDraw.Draw(frame)
    for side,color in [('far','#93a29b'),('near','#336d64')]:
        for chain in [('Hip','Knee','Ankle','Heel','Toe','Ankle'),('Hip','Shoulder','Elbow','Wrist')]:
            pts=[xy(side+k) for k in chain];d.line(pts,fill=color,width=5,joint='curve')
            for px,py in pts:
                d.ellipse((px-4,py-4,px+4,py+4),fill=color)
    for name in ['Hip','Shoulder']:
        d.line((xy('far'+name),xy('near'+name)),fill=INK,width=4)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for k in ('previous','current','out'):
        parser.add_argument('--'+k,type=Path,required=True)
    arg=parser.parse_args()
    old,new=load_strip(arg.previous,'teal'),load_strip(arg.current,'teal')
    titles=[('Походка стража','Предыдущая версия','По записи движения'),
            ('Проход по земле','',''),
            ('Перенос веса · ½ скорости','Ориентиры записи','Та же фаза на страже')]
    proc=subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',str(arg.out)],stdin=subprocess.PIPE)
    for mode,seconds in enumerate([4*DURATION,3.55,4*DURATION]):
        for n in range(round(seconds*FPS)):
            t=n/FPS;phase=t/DURATION/(2 if mode==2 else 1);i=int(phase*24)%24
            frame=Image.new('RGB',(W,H),PAPER);d=ImageDraw.Draw(frame)
            d.rectangle((0,0,W,68),fill=INK);d.text((24,12),titles[mode][0],font=font(32,True),fill='#faf6eb')
            if mode==1:
                x=90+phase*ADVANCE*.98;y=399+phase*DEPTH_ADVANCE*.98
                # Fixed world marks: the actor crosses them at captured progression.
                grid(d,(0,W),399,ADVANCE,DEPTH_ADVANCE,0,90)
                paste(frame,new[i],(x,y),.98)
                d.text((24,469),'Записанный темп · неподвижная камера',font=font(20),fill=MUTED)
            else:
                d.text((23,87),titles[mode][1],font=font(22),fill=MUTED);d.text((413,87),titles[mode][2],font=font(22),fill=INK)
                d.line((390,80,390,454),fill='#c0c6b8')
                for k,x in enumerate((190,584)):
                    old_side=mode==0 and k==0
                    adv,dep=(PREVIOUS_ADVANCE,0) if old_side else (ADVANCE,DEPTH_ADVANCE)
                    # In-place camera follows movement on the projected ground.
                    grid(d,(k*390,(k+1)*390),428,adv*phase,dep*phase,1.05,x)
                    if mode==2 and k==0:guides(frame,frame_pose(i),x,428,1.05)
                    else:paste(frame,(old if old_side else new)[i],(x,428),1.05)
                note='Один масштаб · фазы совмещены по касанию пятки' if mode==0 else 'Таз, колени и стопы · справа тот же цикл в одежде'
                d.text((22,469),note,font=font(20),fill=MUTED)
            proc.stdin.write(frame.tobytes())
    proc.stdin.close()
    if proc.wait():raise RuntimeError('FFmpeg failed')
if __name__=='__main__':main()
