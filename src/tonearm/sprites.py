# render/*.png (from arm.py) -> ../*.webp. Run in this folder:
#   python arm.py 200 200 render silver   (then graphite)
#        (needs: pip install bpy pillow)
#   python sprites.py
from PIL import Image, ImageFilter
import os
for f in ('silver','graphite'): Image.open(f'render/knob-{f}.png').resize((240,240),Image.LANCZOS).save(f'../knob-{f}.webp',quality=88,method=6)
for n in ('arm-silver','base-silver','arm-graphite','base-graphite'):
    im=Image.open(f'render/{n}.png'); im.save(f'../{n}.webp',quality=88,method=6)
    if n.endswith('graphite'): continue  # same outline as silver, so the same shadow
    P=80; q=(im.width+2*P,im.height+2*P); a=Image.new('L',q); a.paste(im.getchannel('A'),(P,P))
    a=a.resize((q[0]//4,q[1]//4),Image.LANCZOS).filter(ImageFilter.GaussianBlur(2.2 if n[0]=='a' else 4))
    s=Image.new('RGBA',a.size,(0,0,0,0)); s.putalpha(a); s.save(f'../{n.split('-')[0]}-shadow.webp',quality=60,method=6)
    print(n,im.size,q,os.path.getsize(f'../{n}.webp'),os.path.getsize(f'../{n.split('-')[0]}-shadow.webp'))
