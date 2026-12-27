#!/bin/zsh
# Street-level pictures at several spots, stacked into one. usage: tools/pair.sh out.png "x,z[,pitch[,turn]]" ...
D=$(mktemp -d); O=$1; shift; i=0
for q in "$@"; do i=$((i+1)); a=(${(s:,:)q}); timeout 80 node tools/ev.mjs $a[1],$a[2] "game.me.become('foot');document.querySelectorAll('.hud').forEach(e=>e.hidden=true);game.cam.first=true;game.cam.pitch=${a[3]:-0.1};game.cam.yaw+=${a[4]:-0};await new Promise(r=>setTimeout(r,1800));return [Math.round(game.fps),game.tess.meshes.length,Math.round(game.me.x),Math.round(game.me.z)]" $D/$i.png 4500; done
factory/.venv/bin/python -c "
from PIL import Image; import sys,glob
f=sorted(glob.glob('$D/*.png')); c=1 if len(f)<3 else 2; w,h=(1280,720) if c==1 else (900,506); W=Image.new('RGB',(w*c,h*((len(f)+c-1)//c)))
for i,n in enumerate(f): W.paste(Image.open(n).convert('RGB').resize((w,h)),(w*(i%c),h*(i//c)))
W.save('$O')"
