"""Film the approved motion with the old and new trousers in matching phases."""
import argparse
import subprocess
from pathlib import Path
from PIL import Image,ImageDraw
from review_tracked import load_strip,grid,paste,font,PAPER,INK,MUTED
from tracked_walk import ADVANCE,DEPTH_ADVANCE,DURATION

W,H,FPS=780,516,48

def film(previous,painted,out):
    old=load_strip(previous/'teal','teal')
    new=load_strip(painted/'teal','teal')
    ochre=load_strip(painted/'ochre','ochre')
    proc=subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(out)],stdin=subprocess.PIPE)
    scenes=[('Походка стража',4*DURATION,1),('Ткань в движении',4*DURATION,.5),('Второй костюм',3.3,1)]
    for index,(title,duration,speed) in enumerate(scenes):
        for tick in range(round(duration*FPS)):
            phase=tick/FPS/DURATION*speed; k=int(phase*24)%24
            frame=Image.new('RGB',(W,H),PAPER);d=ImageDraw.Draw(frame)
            d.rectangle((0,0,W,68),fill=INK);d.text((24,12),title,font=font(32,True),fill='#faf6eb')
            if index==2:
                x=91+phase*ADVANCE*1.03;y=394+phase*DEPTH_ADVANCE*1.03
                grid(d,(0,W),394,ADVANCE,DEPTH_ADVANCE,0,91)
                paste(frame,ochre[k],(x,y),1.03)
                note='Те же три рисунка брюк · обычная скорость'
            else:
                for half,sprite,label in [(0,old[k],'Прежние брюки'),(1,new[k],'Новые рисунки')]:
                    d.text((24+390*half,83),label,font=font(23),fill=INK)
                    pane=Image.new('RGB',(386,338),PAPER);pd=ImageDraw.Draw(pane)
                    if index==0:
                        grid(pd,(0,386),311,ADVANCE*phase,DEPTH_ADVANCE*phase,1.08,193)
                        paste(pane,sprite,(193,311),1.08)
                    else:
                        # Keep a fixed crop and scale around the thighs, including
                        # the bottom of the tunic and the opening of each boot.
                        patch=sprite.crop((66,137,198,266)).resize((299,293),Image.Resampling.LANCZOS)
                        pane.paste(patch,(42,22),patch)
                    frame.paste(pane,(2+390*half,115))
                d.line((390,84,390,451),fill='#bbc1b3')
                note='Одни и те же 24 кадра шага · обычная скорость' if index==0 else 'Таз и колени крупным планом · ½ скорости'
            d.text((24,469),note,font=font(20),fill=MUTED)
            proc.stdin.write(frame.tobytes())
    proc.stdin.close()
    if proc.wait():raise RuntimeError('FFmpeg failed')
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ('previous','painted','out'):parser.add_argument('--'+name,required=True,type=Path)
    args=parser.parse_args();film(args.previous,args.painted,args.out)
