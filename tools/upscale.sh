#!/bin/zsh
# The same view drawn at 75% and rebuilt (left) and drawn at 100% (right). usage: tools/upscale.sh out.png x,z
D=$(mktemp -d); for s in .75 1; do timeout 90 node tools/ev.mjs $2 "game.post.rescale($s);game.me.become('foot');document.querySelectorAll('.hud').forEach(e=>e.hidden=true);game.cam.first=true;await new Promise(r=>setTimeout(r,2500));return [game.fps,game.post.scale]" $D/$s.png 3000; done
factory/.venv/bin/python -c "
from PIL import Image
a=Image.open('$D/.75.png').convert('RGB'); b=Image.open('$D/1.png').convert('RGB'); W=Image.new('RGB',(1280,1000))
for i,im in enumerate((a,b)): W.paste(im.crop((0,200,640,700)),(640*i,0)); W.paste(im.crop((640,100,1280,600)),(640*i,500))
W.save('$1')"
