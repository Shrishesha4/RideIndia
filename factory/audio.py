"""Cut the field recordings into seamless 70 s loops at an even loudness. Output: public/art/audio/*.m4a. Needs ffmpeg."""
import subprocess
from region import RAW
OUT = RAW.parent.parent / "public/art/audio"; OUT.mkdir(parents=True, exist_ok=True); L, X = 70, 4
for name, src, start in [("street", "WalkingUpMontiethRd", 22), ("street2", "WalkingUpMontiethRd", 118), ("busstand", "aporee_60186_69126", 160), ("mass", "aporee_59978_68884", 240), ("temple", "aporee_56009_64034", 40), ("dance", "aporee_62197_71586", 60), ("promenade", "aporee_59972_68876", 90), ("fishers", "aporee_62128_71513", 20), ("beach", "aporee_60201_69144", 30), ("friday", "aporee_55915_68883", 20), ("ganesh", "aporee_59971_71639", 60)]:
    f = RAW / f"audio/{src}.mp3"
    if not f.exists(): print(name, "not downloaded yet"); continue
    # the last seconds fade into the first ones, so the loop has no seam
    g = f"[0]atrim={start}:{start+L+X},asetpts=PTS-STARTPTS,highpass=f=45,loudnorm=I=-22:TP=-2:LRA=14,aresample=44100,asplit=3[a][b][c];[a]atrim=0:{X},asetpts=PTS-STARTPTS[h];[b]atrim={X}:{L},asetpts=PTS-STARTPTS[m];[c]atrim={L}:{L+X},asetpts=PTS-STARTPTS[t];[t][h]acrossfade=d={X}:c1=qsin:c2=qsin[j];[j][m]concat=n=2:v=0:a=1"
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", f, "-filter_complex", g, "-c:a", "aac", "-b:a", "96k", "-ac", "2", OUT / f"{name}.m4a"], capture_output=True, text=True); print(name, r.stderr.strip()[:200] or f"{(OUT / f'{name}.m4a').stat().st_size/1e6:.2f} MB", flush=True)
