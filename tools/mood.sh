#!/bin/zsh
# One spot in chosen light and weather. usage: tools/mood.sh out.png "x,z,time,weather,pitch,turn" ...
D=$(mktemp -d); O=$1; shift; i=0
for q in "$@"; do i=$((i+1)); a=(${(s:,:)q}); timeout 90 node tools/ev.mjs $a[1],$a[2] "game.settings.time='$a[3]';game.settings.weather='$a[4]';game.mood.set();game.me.become('foot');document.querySelectorAll('.hud').forEach(e=>e.hidden=true);game.cam.first=true;game.cam.pitch=${a[5]:-0.05};game.cam.yaw+=${a[6]:-0};await new Promise(r=>setTimeout(r,4000));return Math.round(game.fps)" $D/$i.png 4000; done
factory/.venv/bin/python -c "
from PIL import Image; import glob
f=sorted(glob.glob('$D/*.png')); W=Image.new('RGB',(1800,506*((len(f)+1)//2)))
for i,n in enumerate(f): W.paste(Image.open(n).convert('RGB').resize((900,506)),(900*(i%2),506*(i//2)))
W.save('$O')"
