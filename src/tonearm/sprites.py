# render/*.png (from arm.py) -> ../*.webp. Run in this folder:
#   python arm.py 150 200 render   (needs: pip install bpy pillow)
#   python sprites.py
from PIL import Image, ImageFilter
import os
for n in ('arm','base'):
    im=Image.open(f'render/{n}.png'); im.save(f'../{n}.webp',quality=88,method=6)
    P=60; q=(im.width+2*P,im.height+2*P); a=Image.new('L',q); a.paste(im.getchannel('A'),(P,P))
    a=a.resize((q[0]//4,q[1]//4),Image.LANCZOS).filter(ImageFilter.GaussianBlur(2.2 if n=='arm' else 4))
    s=Image.new('RGBA',a.size,(0,0,0,0)); s.putalpha(a); s.save(f'../{n}-shadow.webp',quality=60,method=6)
    print(n,im.size,q,os.path.getsize(f'../{n}.webp'),os.path.getsize(f'../{n}-shadow.webp'))
