# The making of Chennai to Pondicherry, 1:1

A running record of how this was built, what went wrong, and where everything came from. Newest chapter last. Full credits: [CREDITS.md](CREDITS.md).

## 1. The idea (26 December 2026)

The spark was [Bike Around NYC](https://bikenyc.netlify.app/), a browser game that recreates Manhattan. A [teardown](https://ai.satyajit.si/articles/bike-around-nyc) showed how: 94 map squares of about 1 km, 59,689 buildings, 13.8 MB in total, with only the squares around the rider loaded.

The goal here: the same idea for **Greater Chennai down to Pondicherry, at full 1:1 scale**, as a non-commercial fun project.

First check: does the data exist? Counts from OpenStreetMap for 2×2 km patches showed it was uneven. George Town had 9,322 buildings. Poonamallee had 299. So OpenStreetMap alone was not enough.

## 2. Finding the city in open data

| Need | Source | What we learned |
|---|---|---|
| Building outlines | Overture Maps | 3,099,453 in our box. OpenStreetMap alone has 448,381 |
| Heights | Google Open Buildings 2.5D | Almost no building has a recorded height, so satellite estimates fill the gap |
| Roads, water, places | OpenStreetMap | 222,008 roads and tracks read, with Tamil names |
| Hills | Copernicus DEM | St Thomas Mount and the Pallavaram hills meant we could not pretend Chennai is flat |

Two shortcuts saved hours. Reading only the needed parts of the 1 GB building files cut that download by two thirds. And the height files contain a small 4 m copy, which made a Google Earth Engine account unnecessary.

## 3. The map factory

Python scripts in `factory/` turn the raw data into 9,320 squares, 48 MB in all, in about 35 seconds.

- **Flyovers:** the map only says "this is a bridge". The factory walks the road network and raises each deck on a 6% ramp, so Kathipara really climbs.
- **Streets:** satellite outlines spill over lanes, so buildings are trimmed back to keep every street rideable.
- **Coast:** the beach slopes to exactly zero on the mapped shoreline.

**Bug worth remembering:** every hill came out exactly 50 m tall. The beach-slope rule was being applied to the whole region.

## 4. First ride

![Park Town and Chennai Central's rail yards, first version](images/01-first-aerial-central.jpg)
*First view from the air: Central's rail yards, the Buckingham Canal and Park Town.*

![Kathipara and the metro viaduct](images/03-kathipara.jpg)
*Kathipara interchange, with the metro viaduct on the left.*

![Pondicherry](images/04-pondicherry.jpg)
*Pondicherry's seafront, from the same continuous world.*

![Triplicane, first version](images/02-first-street-triplicane.jpg)
*Street level gave it away: correct places, but toy buildings.*

![The map screen](images/05-map.jpg)

What kept it smooth: worker threads build everything, at most one square reaches the graphics card per frame, and the world re-centres around the rider so nothing shakes 150 km from Marina. Measured on an Apple M4: 60 fps in eight test runs, no frame over 17 ms. A robot rider did 32 rides without getting stuck.

## 5. "I want it to be realistic, like real life"

Right placement was not enough. The next step was to study the real place.

### What the photographs taught us

| | |
|---|---|
| ![](references/024.jpg) | ![](references/025.jpg) |
| ![](references/026.jpg) | ![](references/021.jpg) |
| ![](references/041.jpg) | ![](references/031.jpg) |

*Photographs from Wikimedia Commons; makers and licences are in [CREDITS.md](CREDITS.md), marked "shown".*

- Signs climb every floor, in Tamil and English, with tall blade signs sticking out.
- Every window has a concrete sunshade, and most have grilles.
- Walls are cream, stained dark by the monsoon under every ledge.
- Kerbs are striped black and white. Dust eats the edge of every road.
- Autos are yellow with black tops. Motorbikes park in long rows.
- Big rain trees arch over the street, and wires cross it.

### Materials

![Photographed surfaces](images/09-surfaces.jpg)
*32 photographed surfaces from Poly Haven. Wall photos are made neutral first, so the game can paint them any colour and keep every crack.*

**Bug worth remembering:** the first version of this sheet came out scrambled, because the image tool quietly added a transparency channel.

### Auditioning models

![Model audition 1](images/07-model-audition-1.jpg)
![Model audition 2](images/08-model-audition-2.jpg)
*Every candidate was looked at before use. Kept: the Pulsar, autos, Ambassador, painted Tata lorry, bus, palms, neem, zebu. Dropped: a pedal rickshaw, a lone coconut, a scan of a head.*

### Real sound

Archive.org holds public-domain field recordings from the real places, including a walk up Montieth Road in Egmore and Puducherry's bus station. YouTube audio was ruled out because it belongs to its uploaders.

The recordings carry GPS positions, so each one plays where it was made: Tamil mass at the Basilica of the Sacred Heart, a blessing at the Vedapureeswarar temple, a Bharatanatyam class on the same street, musicians outside the mosque on Hyder Ali Street, the Ganesh ceremony on the pier, the promenade, the bus stand, and the beach at Mahabalipuram.

Everything mechanical is built, not recorded. An engine is a row of firing pulses that each ring a tailpipe, slightly uneven, played faster or slower with the revs. A Pulsar fires once every two turns; a bus fires three times a turn. Horns, the drone's rotors, the metro's motor whine, footsteps and crashes are made the same way.

## 6. Why the houses looked pasted on

![Sky visibility off and on](images/14-sky-visibility-off-on.jpg)
*Left: every surface gets the same skylight. Right: each one gets only the sky it can see.*

Skylight was falling equally on a wall in the open and a wall in a narrow lane. The fix is a small WebAssembly program, [`wasm/sky.rs`](../wasm/sky.rs), written in Rust with 4-wide SIMD.

- It takes a height map of one square kilometre with one cell per metre.
- For each cell it looks in 12 directions and asks how high the roofs rise, at four heights above the street at once.
- That is about 50 million checks, done in **78 ms** in a worker thread. The program is **3.4 KB**.
- The answers go into one 2 km map on the graphics card that wraps round, so walls, roads, people and vehicles all read the same light.

Other parts of the same repair:

- **Relief.** Paving, cracked plaster and brick are traced through their real height maps, so joints have depth.
- **Plinths, sills, window frames and compound walls with gates**, because no Chennai house rises straight out of sand.
- **Temporal anti-aliasing**, [`src/taa.js`](../src/taa.js). Each frame looks through a slightly different part of the pixel, and past frames are carried along to where their surface is now. Wires and window grilles stopped shimmering.

## 7. People

![Eleven outfits](images/15-people.jpg)
*One of each outfit. Colours, checks, height, build, skin and grey hair come from a number each person carries.*

The bodies are [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) avatars (MIT licence), re-dressed for Chennai: a veshti and a lungi modelled as wrapped cloth, and a saree moved from another model onto the same skeleton (replaced in chapter 13 by one made here). All poses sit in one picture on the graphics card, so 85 people cost about as much as one.

People keep to the edge of the street, chat, take calls, turn when you sound the horn, look up at a low drone, and run when a vehicle comes at them.

**Bugs worth remembering:**

- The first rider wore his trousers on his arms. The clothing picture was upside down.
- The first ragdolls stretched like toffee. Joints were stored in metres and skin in centimetres.

## 8. Physics

![Ragdolls](images/16-ragdolls.jpg)
*A person is handed to physics in exactly the pose they were in, then falls.*

![Thrown from the bike](images/18-thrown.jpg)
*Hit a wall fast on two wheels and you part company with the bike. You get up again.*

[Jolt Physics](https://github.com/jrouwe/JoltPhysics.js), also WebAssembly, runs the falls. Bodies have 11 parts with limited joints; knees only bend one way. Parked scooters become solid bodies when you touch them, and their neighbours with them, so a whole row can go over. With nothing falling, physics costs nothing.

Cloth is a soft body: flags on street poles are nets of 60 points that Jolt keeps from stretching while the wind pulls at them. Fly the drone into one and it folds round you.

Cars, autos, buses and lorries use a tyre model: grip builds with slip, then lets go. The drone tilts to move, holds its height and drifts slightly in the wind.

## 9. The metro, as it stood in December 2026

![Barricades on OMR](images/17-metro-works-omr.jpg)
*Rajiv Gandhi Salai at Kandanchavadi, where Corridor 3 is being built.*

What the research found:

- **Blue and Green Lines** run in full, as in the map data.
- **Yellow Line:** Poonamallee Bypass to Vadapalani opened on 11 October 2026, with 11 elevated stations over about 15 km and a train every 10 minutes.
- **Still being built:** Corridor 3 (Madhavaram to SIPCOT), Corridor 5 (Madhavaram to Sholinganallur) and the underground Yellow Line to Light House. The map holds 157 km of track under construction.

Sources: [Wikipedia, Yellow Line](https://en.wikipedia.org/wiki/Yellow_Line_(Chennai_Metro)), [Railway Supply on the opening](https://www.railway.supply/chennai-metro-opens-11-phase-ii-stations-between-poonamallee-and-vadapalani/), [Urban Acres](https://urbanacres.in/chennai-metro-phase-2-opens-15-km-vadapalani-poonamallee-stretch/), [My Property Point, status of Corridors 3, 4 and 5](https://mypropertypoint.com/blog/chennai-metro-phase-2-opening-date-corridor-3-4-5-status-2026), [Talking Lands, station list](https://www.talkinglands.com/chennai/chennai-metro-phase-2-station-list-route-map-2026), and the [OpenStreetMap](https://www.openstreetmap.org) route relations.

![A Yellow Line train](images/23-yellow-line-porur.jpg)
*A Yellow Line train pulling out of Porur Bypass, ten weeks after the line opened.*

In the game, trains follow the real tracks on a timetable, with real acceleration limits and 26-second stops. Lines still being built show bare columns, capped columns, finished stretches, barricades and cranes. Which stretch is at which stage is made up; that it is unfinished is real.

## 10. Landmarks

| Reference | In the game |
|---|---|
| ![](references/037.jpg) | ![](images/20-central.jpg) |

![Kapaleeshwarar temple](images/21-kapaleeshwarar.jpg)
*The Kapaleeshwarar gopuram over Mylapore.*

![Matrimandir](images/19-matrimandir.jpg)
*The Matrimandir at Auroville.*

Also modelled: the Marina lighthouse, San Thome Basilica, the Shore Temple, the Gandhi statue on Pondicherry's promenade, and the Parthasarathy, Vadapalani and Vedapureeswarar towers. Smaller temples, churches and mosques stand where the map says there is one.

![Triplicane](images/22-triplicane.jpg)
*Veeraraghava Street, Triplicane. The second picture in chapter 4 is the same neighbourhood.*

## 11. Making it run

All this detail first ran at 30 frames a second, with stops of half a second. What fixed it:

| Problem | Fix | Result |
|---|---|---|
| Shaders were prepared the first time something came into view | Draw one of everything behind the loading screen | Slow frames in a 14-second flight: 42 down to 5 |
| Every part of every model cast its own shadow | One merged shadow shape per model, and none beyond 80 m | 8.6 million triangles a frame down to 3.1 million |
| Distant autos were as detailed as near ones | A lighter copy past 30 m | Part of the same saving |
| Every pedestrian checked for walls every frame | Far ones check one frame in six | Crowd cost halved |
| Sharp screens have four times the pixels | Resolution follows the measured frame time | 60 fps at 1512 x 900 on a 2x screen |

Measured on an Apple M4 in Chrome: 59 to 60 fps in eight rides and flights across George Town, T Nagar, East Coast Road and Pondicherry; longest frame 67 ms. A robot rider did 22 rides, two of them over flyovers, without getting stuck. A second robot got in and out of all 14 vehicles.

**Bug worth remembering:** that second robot is how we learned that getting into an auto crashed the game.

## 12. Putting it beside real photographs

The test that finally worked: put the game next to photographs of the same places and write down everything that gives it away. The first sheet was harsh. Empty dirt plots, flat painted footpaths, shops full of coloured "books", bare walls, no cables. Each one became a job.

### 2.1 million missing houses

![An empty plot in Triplicane, before and after](images/24-empty-plot-before-after.jpg)
*The same spot in Triplicane. Left: before. Right: after.*

Triplicane is one of the most crowded places in the city, so why was there an empty field in it? The outline data had holes. Google's satellite **height** map, already on disk, showed buildings standing there.

![Built-up area with no outline](images/25-missing-houses-triplicane.jpg)
*One square kilometre of Triplicane. Green and yellow: an outline exists. Dark red: the satellite measured a building and nobody had drawn it. That was a third of the whole square.*

`infill()` in [`factory/packs.py`](../factory/packs.py) finds those areas, cuts each block into plots along the direction of its street, and gives every plot its own measured height. The map went from 3.1 to **5.2 million buildings**. The blocks and heights are measured. Where one house ends and the next begins is a guess.

### Real tessellation

![The same lane, then with its triangles showing](images/26-tessellation-wireframe.jpg)
*Right: the triangles under your feet and on the wall beside you.*

Browsers have no tessellation stage on the graphics card, so this one is written in Rust and runs as WebAssembly in a worker: [`wasm/tess.rs`](../wasm/tess.rs), **3 KB**.

- It takes the ground, roads and house walls near you and splits every edge that is too long for its distance. Beside you the pieces are about 6 cm.
- Whether an edge is split depends only on that edge. Two triangles that share it always agree, so no crack can open. [A test](../test/tess.test.js) checks this on 283,000 triangles, which take about 15 ms.
- The graphics card then moves the new points: potholes sink, patches stand proud, tar breaks off at the edge, plaster swells and flakes.
- [`src/bumps.js`](../src/bumps.js) holds the same shapes in JavaScript, so your wheels drop into the potholes you can see.

### Shops with real shelves

![Shops before, after, and the sheet of shelves](images/27-shops-before-after-sheet.jpg)
*Left: before. Middle: after. Right: the shelves, ten cut from photographs and six drawn (replaced in chapter 14).*

[`factory/shops.py`](../factory/shops.py) cuts shelves out of openly licensed photographs, squares them up, and matches them to the signs: the chemist sells medicine, the bookshop sells books. Only shelves were used, never a person. Most are Indian shops; the medicine shelf is Brazilian, because no openly licensed Indian one was good enough. Rice sacks, fruit crates, drums and strips of sachets stand and hang outside.

### Everything else on the list

- Raised footpaths with black and white kerbs and gaps for driveways. People, wheels and parked bikes stand on them.
- Boards stacked up the walls, rows of the same poster, cables from house to house, paper flags across some streets.
- Grass, weeds, fallen leaves, stones, litter, rubble and bricks, thickest along walls and kerbs, where they really gather.
- 150 people around you instead of 85, and rain trees large enough to arch over a main road.

### Matching the light with numbers

[`factory/match.py`](../factory/match.py) compares brightness, contrast and colour in game pictures with ten daylight street photographs.

| | Photographs | Game before | Game now |
|---|---|---|---|
| Darkest parts | 0.05 | 0.12 | 0.07 |
| Brightest parts | 0.92 | 0.79 | 0.92 |
| Contrast | 0.25 | 0.19 | 0.24 |
| Colour strength | 0.23 | 0.18 | 0.23 |

The view also opens up in a narrow lane and closes again in the sun, as an eye does. It reads how much sky is open from the map made in chapter 6.

### Paying for it

All this first cost a third of the frame rate. What brought back 60 frames a second:

![75% rebuilt beside 100%](images/30-upscaling-75-against-100.jpg)
*Left: drawn at 75% size and rebuilt. Right: drawn in full.*

- **Temporal upscaling** in [`src/taa.js`](../src/taa.js). The scene is drawn at three quarters of the size, from a slightly different sub-pixel each frame, and a sharp full-size picture is put together from several frames. On a slow computer the inner size shrinks further while the picture stays the same size.
- Soil hidden under tar is no longer worked out, and only surfaces that are really present are looked up.
- People and parked things behind you are not drawn. Bars and wires too thin to see from afar are left out.

![Beside real photographs](images/28-beside-real-photographs.jpg)
*Left: the game. Right: real streets. Photos from Wikimedia Commons, listed in [the credits](CREDITS.md). The first three are Triplicane; the fourth is Kolkata and the fifth Old Delhi, used for the light and the crowd.*

![Mylapore from the air](images/29-mylapore-from-the-air.jpg)
*Mylapore from the drone.*

## 13. Night, monsoon, and a closer look

After chapter 12, three things still gave the game away: people looked like plastic up close, house designs repeated, and it was always a dry afternoon.

### Sunset, night and rain

![Night, sunset and monsoon](images/31-night-sunset-monsoon.jpg)
*Rainy night and dry night, sunset and rainy sunset, monsoon afternoon and a chemist in the rain.*

Choose the time of day and the weather under Settings in the pause menu. The work is in [`src/mood.js`](../src/mood.js).

- **Lamp light.** A city has thousands of lamps, and a graphics card can handle a few. So the light around you is painted from above into one picture, 256 m across, in every frame: street lamps, tube lights, shop fronts, bulbs over doors and headlights. Every wall, road and person reads its light from that picture. The cost is the same for one lamp or 1,500.
- **Wet roads.** Rain darkens tar and mud and fills the hollows. Puddles look up their reflection in the picture you saw one frame earlier.
- **People change too.** Many open umbrellas, fewer are out, signs and windows light up, and you hear rain and crickets.
- **A mistake worth noting.** For a while every night had a bright white band on the horizon. The haze had kept a private copy of its midday colour, so changing the time never reached it. Pictures taken at street level hid this; the first one from the drone showed it at once.

### House designs

![Glass fronts, tiled roofs and a street of roofs](images/32-house-designs.jpg)
*Glass offices by day, tiled roofs, the first office again at night, and roofs from the air.*

Added: tiled gable roofs, mirrored glass offices, two-tone walls, columns faced in stone, tile or brick, sheds on terraces, six kinds of parapet, and dish aerials. Glass mirrors a made-up row of houses 18 m away with sky above it, which slides past as you walk.

### Clothes

![Clothes before and after](images/33-clothes-before-after.jpg)
*Left: before, with blouse and shirt tearing through the cloth at the waist. Right: after.*

- Skin and cloth now have fine relief from the original Rocketbox normal maps, prepared by [`factory/people_normals.py`](../factory/people_normals.py). Light bleeds a little through skin where it turns away from the sun.
- The saree is a pleated skirt, a band over the shoulder and a loose end down the back, all built around the wearer's own measurements in [`tools/people.html`](../tools/people.html).
- Shirts and blouses are tucked in, and the cloth rolls over at the waist.

### Traffic at crossings

[`tools/bumper.js`](../tools/bumper.js) counts vehicles standing inside one another. At a busy T Nagar junction there were 0.64 a second, because a bus seen side-on was treated as 2.8 m wide. Now its true shape counts and one of the two always gives way: 0.08 a second in the four places measured.

### What it costs

Rides and drone flights through George Town, T Nagar, the East Coast Road and Pondicherry averaged 59 to 60 frames a second at 1280 by 720 on an Apple M4, in the afternoon and on a rainy night. When new map squares load, a single frame can take up to 83 milliseconds.

## 14. Leaves, shelves and faces

![Six streets](images/38-streets-now.jpg)

### Trees from photographs of leaves

![Trees and the sprigs they are made of](images/34-trees-from-real-leaves.jpg)
*Top: rain trees. Bottom left: a gulmohar in flower. Bottom right: the sprigs.*

The old trees were painted clumps. [`tools/trees.html`](../tools/trees.html) now builds sprigs from photographed leaves (Poly Haven, CC0) and hangs them on generated branches.

- The rain tree and gulmohar use jacaranda fronds, which have the same feathery build. The neem and pongam use broad leaves from another tree, narrowed for the neem.
- For every leaf the builder works out how much sky reaches it through the others, so crowns are dark inside and bright outside. Gaps let branches and sky show.
- Coconut palms are new: a leaning ringed trunk, 30 fronds from upright to dead, and nuts.
- From afar the gaps between leaflets are smaller than a pixel, and each sprig turned into one giant leaf. Leaves are now thinned at random in every frame, and the frame blending averages that into the right see-through look.

### Every shelf is a photograph

![The 16 shelf pictures](images/35-shop-shelves-all-photographs.jpg)

The six drawn interiors are gone. New from Wikimedia Commons: sarees, cloth on sale in Chennai, vegetables in Gudalur, a fruit shop, two sweet shops, bangles, and an internet cafe. Each of the 32 trades on the signs has goods to match.

### The saw-tooth bug

![Edges before and after](images/36-saw-edges-before-after.jpg)
*The same shop pillar, magnified. Left: before. Right: after.*

Upright edges all over the game had fine teeth. The step that blends frames looks up where each pixel was one frame ago, and that sum had a tiny rounding error. Repeated for many frames, it bent straight edges. Joining the two camera matrices in double precision before the graphics card sees them fixed it, and small text became readable too. See [`src/taa.js`](../src/taa.js).

### People from here

![People up close](images/37-people-of-chennai.jpg)

All the heads share one layout, so each person's seed can add a moustache, stubble, grey hair, a bindi or sacred ash. Skin is less red, eyes no longer glow, saree borders hang straight. Autos carry number plates and "பிரசவத்திற்கு இலவசம்", free for childbirth, as many real ones do.

### What it costs

With all of this in, on an Apple M4: 60 frames a second on eight afternoon legs at 1280 by 720, 57 to 60 on a rainy night, and 56 to 60 at 2268 by 1350. Hiding every tree saves about a millisecond at most. Measure on a quiet computer: with other programs building in the background, the same street once read 35.

## 15. Trains you can ride, and people you recognise

### The suburban lines

![Photographs on the left, the game on the right](images/40-suburban-trains.jpg)
*Left: photographs from Wikimedia Commons, by the people named in the [credits](CREDITS.md). Right: the game.*

Chennai's green and cream electric trains now run on the suburban lines and on the elevated MRTS, twelve cars long, following the tracks and stops in OpenStreetMap. Everything was drawn after photographs: open doors, barred windows, hanging rings, maroon seats, yellow name boards. The shapes are in [`src/trains.js`](../src/trains.js).

The track is no longer painted on the ground. It has a bank of stones, sleepers, rails and masts with overhead wires, built in 50 metre stretches around you.

![A platform by day and by night](images/41-platform-day-night.jpg)

### Stepping aboard

![Metro entrances and the view from inside](images/42-metro-from-the-street.jpg)
*Top: AG-DMS and High Court. Bottom: inside the metro at Shenoy Nagar, underground, and at Guindy.*

Press F at a station to board, look around while it runs, and press F at a stop to get off. The metro passes through tunnels and tiled halls where the sun does not reach. `node tools/train.mjs "Mambalam" -5619,1343 out` does all of this like a player would and fails if any step goes wrong. Aboard, the game holds 60 frames a second.

### What the map got wrong

- **Houses on the tracks.** The satellite data took station roofs for buildings, so a 15 metre "house" stood through Guindy metro station. [`packs.py`](../factory/packs.py) now keeps tracks, platforms and viaducts clear.
- **Viaducts with a step.** The two directions of a viaduct could sit at different heights. They are now levelled together, with ramps of at most 3.5 percent.
- **Four stations had no point on the map:** Thirumangalam, Anna Nagar Tower, Anna Nagar East and Shenoy Nagar. They were added by hand, so they may be some metres off.

### Hair and clothes of Chennai

![People from the front and from behind](images/39-women-of-chennai.jpg)

The two bodies used for sarees and kurtis came with a bob haircut. Two others from the same library already had dark hair tied back.

- Saree wearers have a plait. Kurti wearers have a bun. Both wear a string of jasmine.
- The kurti is a new piece of cloth to the knee over leggings, because the original wore a short dress with boots.

### Eighteen real faces

![The same eight people before and after](images/43-faces-before-after.jpg)
*Top two rows: before. Bottom two rows: after. Same spot, same light.*

Up close, everyone looked like clay. Three things were wrong.

**The lips buckled because of one rounding error.** Every point of a body follows up to four bones, and how much it follows each one was stored in a rounded byte. The four bytes rarely added up to exactly 1. At head height an error of half a percent moves a point by almost a centimetre, so lips, eyelids and fingers were crumpled on every person since the first one. Dividing by the real sum fixed it. The source model, drawn on its own without any of our code, is what gave it away: it was perfect.

**The faces were painted, not photographed.** The people library, Microsoft Rocketbox (MIT licence), has over a hundred heads, and they all share one picture layout. So any head can be worn by any body. [`factory/heads.mjs`](../factory/heads.mjs) and [`factory/heads.py`](../factory/heads.py) prepare 18 of them, chosen to suit Chennai:

- The skin is kept at full detail, with pores, moles and real moustaches, and divided by the colour of its own cheek. The game lays each person's own skin tone under it. The tones were measured from the brown-skinned heads in the library.
- The shape of the head is stored too, as a small map of where each spot of the face is. Noses, cheeks and chins really differ.

**The eyes were pale.** They reflected the sky. They are now brown, shaded by the lids, with a dark ring around the iris.

![Eight portraits](images/44-portraits.jpg)

People also blink, and move their mouths and eyebrows when they talk. The motion files used for walking had been bending faces as well, since they were recorded for someone else's face. That is switched off.

Faces are shaped only for people within 14 metres. Switched on and off in turn on the same rainy night, they made less than 2 frames a second of difference on the busiest streets. On a quiet Mac the game runs at 58 to 60. When other programs are busy, the same streets have read as low as 25. `node tools/portrait.mjs out.png "saree,shirt"` takes these portraits.

### Traffic that does not overlap

Cars used to pass through each other where roads meet. Each vehicle now checks the real outline of those around it. In 25 seconds at T Nagar, with about 20 vehicles nearby, a pair overlapped 0.12 times a second on average. It is rare, not gone.

## 16. What is real and what is made up

- **Real:** streets, names, 3.1 million building outlines, the blocks and heights of 2.1 million more, 5.1 million tree positions, ground colour, coast, metro and suburban tracks and stations, landmark positions, field recordings.
- **Made up, in local style:** where one recovered house ends and the next begins, wall colours, windows, shop names, compound walls, parked vehicles, people, traffic, and which metro stretch is at which stage of building.
- **Simplified:** train times (a suburban train every 12 minutes), station boards without Hindi, metro doors that stay shut, and rails that sink into the road at level crossings.
- **Limits up close:** 11 bodies and 18 faces make up everyone, so you will meet the same face twice. Hair is drawn in solid locks, not single strands.

