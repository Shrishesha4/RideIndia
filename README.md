# Chennai to Pondicherry, 1:1

Walk, ride, drive or fly a drone through the real streets from Pulicat to Pondicherry, in the browser. Non-commercial.

How it was made, with pictures and sources: [docs/MAKING-OF.md](docs/MAKING-OF.md). Everyone whose work it uses: [docs/CREDITS.md](docs/CREDITS.md).

    pnpm install
    pnpm dev          # play
    pnpm test         # checks the map files, the sky program and the tessellator
    pnpm wasm         # rebuild src/sky.wasm and src/tess.wasm (needs Rust with the wasm32-unknown-unknown target)
    pnpm world        # rebuild the map (needs factory/.venv; downloads about 0.9 GB the first time)

First-time factory setup: `cd factory && uv venv && uv pip install -r requirements.txt`

With `pnpm vite --port 5199` running: `node tools/ride.mjs` measures smoothness, `node tools/robot.mjs` looks for places to get stuck, `node tools/look.mjs` takes screenshots, `node tools/play.mjs` plays with real key presses, `node tools/retina.mjs` shows what automatic quality settles on, `tools/beside.sh` puts game views beside photographs, `node factory/trees.mjs` rebuilds the trees, `node factory/people.mjs` the people, `factory/get_heads.py`, `node factory/heads.mjs` and `factory/heads.py` their faces, `node tools/portrait.mjs` photographs them, `tools/mood.sh` takes pictures at a chosen time and weather, `node tools/train.mjs "Mambalam" -5619,1343 out` rides a train one stop, `node tools/menu.mjs` checks the time and weather settings. Run one at a time: each opens a full browser.

**Controls:** WASD and mouse. F gets in and out of vehicles, and on and off trains at a station, G launches the drone, V changes view, H horn, M map, Esc pause. Gamepads and touch work too. Time of day and weather are under Settings in the pause menu.

- `factory/`: Python. `get` downloads, `osm` reads roads and areas, `base` makes terrain, sea and flyover ramps, `footprints` sorts buildings, `packs` writes `public/world` (`packs.py rail` or `packs.py metro` for the lines alone).
- `src/`: the game. `worker` builds geometry off the main thread, `world` streams 1 km squares, `materials` draws walls and roads in shaders, `player` walks, drives and flies, `vehicle` describes each vehicle, `crowd` and `people` are pedestrians and traffic, `physics` is Jolt, `metro` runs the metro and the suburban trains, `trains` holds their shapes, `audio` makes the sound, `landmarks` builds the famous places, `mood` sets time and weather, `taa` and `post` finish the picture.
- `wasm/`: Rust source of the sky-visibility program and of the tessellator (`src/tess.js` drives it, `src/bumps.js` holds the shape of the street, `src/litter.js` what lies on it).

URL options: `?at=x,z` start point in metres from Marina Beach (east, south), `?q=0..3` fixed quality.

Data: OpenStreetMap contributors (ODbL), Overture Maps (ODbL; includes Google and Microsoft footprints), Google Open Buildings 2.5D (CC BY 4.0), Copernicus DEM GLO-30, Sentinel-2, Meta and WRI canopy heights (CC BY 4.0). Keep the credits on the loading screen and in the pause menu.
