#!/bin/sh
# Pictures of the landmarks. usage: sh tools/tour.sh outdir name ...   (needs the dev server on port 5199)
D=$1; shift; for n in "$@"; do case $n in
kapali) a=-960,1837; v="[-945,9,1862,-1.1,-.12]";; lighthouse) a=60,1240; v="[45,6,1225,-.95,-.2]";; central) a=-430,-3480; v="[-410,7,-3462,-.12,-.08]";; shore) a=-8800,47957; v="[-8822,5,47985,-.95,-.03]";; matri) a=-51372,115300; v="[-51372,9,115275,0,-.05]";; santhome) a=-250,1837; v="[-240,8,1845,1.35,-.3]";; gandhi) a=-48640,123289; v="[-48630,5,123298,1.15,-.05]";; partha) a=-260,-389; v="[-262,7,-378,-1.3,-.2]";; esac
timeout 100 node tools/play.mjs $a $D "js (()=>{const [x,y,z,h,p]=$v,g=game;g.me.become('drone');g.me.drone.root.scale.setScalar(.001);g.me.hover=()=>{};g.me.x=x;g.me.z=z;g.me.y=(g.world.terrain(x,z)??0)+y;g.me.heading=h;g.cam.yaw=h;g.cam.pitch=p;g.cam.first=true;return [g.me.y,g.landmarks.up.size]})()" "wait 2600" "shot $n" 2>&1 | cut -c1-240; done
