#!/bin/zsh
# Game views beside real photographs. usage: tools/beside.sh out.png "x,z,pitch,turn,photo" ...
D=$(mktemp -d); O=$1; shift; i=0
for q in "$@"; do i=$((i+1)); a=(${(s:,:)q}); echo $a[5] > $D/$i.txt; timeout 90 node tools/ev.mjs $a[1],$a[2] "game.me.become('foot');document.querySelectorAll('.hud').forEach(e=>e.hidden=true);game.cam.first=true;game.cam.pitch=$a[3];game.cam.yaw+=$a[4];await new Promise(r=>setTimeout(r,3000));return Math.round(game.fps)" $D/$i.png 5000; done
factory/.venv/bin/python - <<P
from PIL import Image; import glob
f=sorted(glob.glob('$D/*.png')); W=Image.new('RGB',(1600,450*len(f)))
for i,n in enumerate(f):
    for k,im in enumerate((Image.open(n),Image.open('data/raw/photos/'+open(n[:-3]+'txt').read().strip()+'.jpg'))):
        im=im.convert('RGB'); s=max(800/im.width,450/im.height); im=im.resize((round(im.width*s+.5),round(im.height*s+.5)),Image.LANCZOS); W.paste(im.crop((0,(im.height-450)//2,800,(im.height-450)//2+450)),(800*k,450*i))
W.save('$O')
P
