# Harbourlight

A browser game set in a real-world Sydney CBD, where you walk, run and swing between buildings as an ordinary guy in a hoodie. Work in progress.

Controls: WASD or arrows to move, Shift to run, Space to jump, hold Space again in the air (or hold the mouse button or E) to swing and let go on the way up, mouse to look, Esc for the menu, M for the map and travel, T for the time of day, N to mute, R if stuck. On touch, hold the Swing button, and slide the same thumb right onto Boost for a burst of speed. The buttons are icons (`src/icons.js`); hints that name one show its icon. Gamepads work too: right trigger swings.

Swinging uses an original gadget: stringers, a pair of rigger's leather cuffs that shoot a pale, stretchy fibre. It fans out and sticks to real building walls (`src/grapple.js`). In the air there are flips, dives, wall runs and boosts (`src/stunts.js`), which score points (`src/style.js`). Between jobs, small emergencies turn up on the streets (`src/surprises.js`). Points buy upgrades and outfits, and 16 brass rivets are hidden on Sydney's landmarks (`src/rewards.js`); everything is earned by playing. Hold the mouse button and Space, or slide up from the Swing button, to pull yourself up the strand and over the edge of a roof.

The story: eight chapters, first on the job sheet (J or Jobs), about a courier, Eddie Marlow, his grandmother's invention, and a rival, Juno Vale. Chapters, talk, races and choices are in `src/story.js`. Three times Eddie has to choose what to do for Juno (`WEIGHT`), and that decides which side she is on in the last chapter, which has two versions (`sides`). Juno flies a recorded run from `data/races.json`, as a rival or as a partner; after changing one of her routes, the map or the swing, record it again with `node tools/build_races.cjs [run]`. Progress is kept by chapter name in `harbourlight.saga`, so chapters can be added in between: a player who had finished gets the new ones, and then the ending again.

Runs with a rule of their own (`src/missions.js`): following Harker without being seen, crossing the city without touching the street, and carrying eggs that break on hard landings. A run asks for one with `rule`.

The opening (`src/opening.js`) plays once per browser, before the first chapter: a sunset chase up George Street that teaches the swing by nearly stopping time until each button is found. It can be replayed from the job sheet once a chapter is done.

Drones (`src/drones.js`): Meridian's quadcopters hunt Eddie from the end of the second chapter, and in the notebooks chapter. They only follow what they can see. A long enough look jams the cuffs for two seconds; buildings, awnings, bridges and dives break it, and tricks shake it. They never join courier runs or races.

Nell's letter (`src/letter.js`): the 16 brass rivets are hollow, and each holds the next page of why Nell hid the cuffs. Pages open once Eddie is standing on something between jobs, and can be read again under Upgrades.

Before each commit run `python3 tools/stamp.py`, which gives every file a versioned address, so browsers never mix files from two updates. `src/lean.js` halves the memory the city needs and mends textures an iPhone has dropped; the `memory` test keeps it under a limit.

The menu: four pages (Jobs, Upgrades, Map, Settings) behind one bar of tabs, along the bottom, or down the right side on a phone held sideways, so that a thumb reaches it. `page()` in `src/main.js` shows them. Start over, in Settings and on the start screen, clears every saved `harbourlight.` key except the sound settings and calls `forget()` on each part that keeps progress; anything new that is saved needs the same.

The look: the logo's lettering (Unbounded) with Barlow, orange cable, amber lamp and cream courier dockets over harbour teal. The colours and shapes are the variables at the top of the styles in `index.html`; `src/brand.js` draws the logo's mark for things in the city, such as street banners and landing pads.

Courier runs: press J or Jobs. Collect a parcel, pass the amber beacons, and land on the green pad before the clock runs out. Up to three stamps a run; best times are kept in the browser. Runs are plain data at the top of `src/jobs.js`; `tests/pilot.js` flies each one to prove it can be finished.

Streets: cars, vans, buses, trams and ferries are built in code and painted by shaders (`src/vehicles.js`), generic on purpose, with no real makes or badges; `src/traffic.js` drives them. Tyre tracks, iron covers and gutters are laid out around the player by `src/wear.js`.

Outfits (`src/outfits.js`): each is its own small file of clothes in `assets/outfits`, worn on Eddie's skeleton and loaded only when put on. `src/figure.js` shades his skin, hair and cloth, and draws the small shadow picture that puts the hat's shadow on his face. If his stance, bones or body change in `tools/figure.py`, build every outfit again. Juno always wears her own jacket.

Moving: running into anything between knee and chest height vaults or steps onto it, a ledge just in reach is pulled up onto (`src/moves.js`), and a fast landing on the run turns into a roll. Poses are in `src/pose.js`. Walking and running are worked out from the ground up in `src/stride.js`: a foot on the ground stays where it landed, and the table at the top holds what a stride looks like at each speed.

After the city is drawn, `src/lens.js` works on the picture: soft shade where things meet, streets that mirror the city (wet at night, puddles at golden hour, dry by day), glow, shafts of sun and colour. While some of the harbour shows, the city is drawn a second time upside down for the water to mirror. Beams of light in the haze come from asking the shadow map along each line of sight, and fast movement blurs the picture (Settings has a switch). On a device that can't hold 30 frames a second, the mirror, beams and blur go first, then shade and wet streets, and only then sharpness (`src/quality.js`). Drifting leaves, specks, dust and spray are in `src/particles.js`; shadows that soften with distance are in `src/sky.js`. Devices that can't draw into such a picture get the plain one. Add `?plain` to the address to compare.

Pictures on a phone: `src/pack.js` packs them into ASTC while the game loads (the packer is `src/astc.js`, in a worker), which takes a quarter of the graphics memory and adds nothing to the download. It first draws two tiny packed pictures to see that the right colours come out; if not, or on a computer, pictures stay as they are. Add `?unpacked` to the address to compare.

Sound: the effects are recordings, all CC0, in `audio/effects.mp3` (`tools/build_sounds.py` cuts it, `src/sound.js` plays it). The music is four original boom-bap beats, written as notes in `tools/build_music.py` and played with CC0 instrument recordings. It writes each one to `audio/beat-N.mp3` as four-bar loops, and `src/music.js` arranges them while the game runs, fuller as Eddie speeds up. One beat takes about 8 MB of memory; at most two are held. The Sound button has mute and separate music and effects volumes; N also mutes.

Run it with any static server, for example `python3 -m http.server`, then open the page. There is no build step.

## Rebuilding the data
- `tools/fetch_map.py <cache>` then `tools/build_city.py <cache> data/city.json`: map geometry and baked sky light.
- `tools/fetch_ground.py <ga5m.npz>` then `tools/build_ground.py <cache> <ga5m.npz> data/ground.json`: the hills. Run these before `build_city.py`, because the baked light uses them.
- `tools/build_outfits.py <makehuman/makehuman/data> <flat folder> [grey|outfit ...]`: cuts and paints the clothes; their patterns are in `tools/outfits.py` (`grey` is Eddie's own hoodie and jeans). Then `tools/build_figure.py <makehuman/makehuman/data> <flat folder> assets [grey|outfit ...]` hangs them on him and writes `assets/hero/hero.glb` and `assets/outfits`: his body and stance are in `tools/figure.py`, the falling cloth in `tools/drape.py`, his face and hair in `tools/face.py`. Then `node tools/outfits.cjs` takes the pictures for the workbench. His shoes, eyes and brows come from `tools/source/hero.glb`, the first Eddie, made by `tools/build_hero.py`.
- `node tools/title.cjs`: the start screen's two stills (`assets/title`), shown while the city loads. They are the opening view of `src/title.js`, so take them again after changing how the harbour, sky or Eddie look, then stamp.
- `tools/build_people.py <same two folders> assets/people.json assets/people.webp`: the passers-by.

## Tests
`node tests/play.cjs [screenshot folder] [title|opening|menu|drones|desktop|traffic|swing|rewards|outfits|jobs|story|juno|missions|solid|cliffs|moves|sound|pacing|phone|memory]` plays the game in headless Chromium.

## Credits
- Map data © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright), via Overture Maps Foundation. Some heights are estimated.
- Hills: Geoscience Australia 2015, Digital Elevation Model (DEM) of Australia derived from LiDAR 5 Metre Grid, [doi 10.4225/25/5652419862E23](https://doi.org/10.4225/25/5652419862E23), © Commonwealth of Australia (Geoscience Australia), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resampled and smoothed.
- Facts about George Street, Martin Place, Pitt Street Mall, Circular Quay, Darling Harbour, Central, Chinatown and the landmarks (materials, tree types, layout, building sizes) come from written sources: City of Sydney design documents (George Street, Martin Place Urban Design Study), Tony Caro Architecture's notes on Pitt Street Mall, Grimshaw's notes on the light-rail stops, the NSW heritage register and Wikipedia. Central Station (`src/central.js`) follows the mapped outlines, platforms and tracks and the published height of the clock tower; its inside, the heights of its banks and bridges and the parked trains are approximations. In Chinatown (`src/chinatown.js`) the Dixon Street gates follow written descriptions, with estimated sizes and a plain "Chinatown" board (唐人街) instead of the real mottoes; the place of the corner turret on Paddy's Markets, the church spire's height and the trees in Belmore Park are estimates, and the shop names are invented. The wharf roofs and some facade details are approximations. Public artworks are left out. Light rail: grooved rails with a ground-level power strip north of Bathurst Street and overhead wires south of it, as on the real line. Sydney Tower follows published dimensions (309 m, 6.7 m shaft, 56 cables). `tests/audit.js` compares what is drawn with what can be stood on across the whole map. No photos or street-level imagery were copied or traced.
- Hero body, shoes, eyes and skin picture: MakeHuman, CC0, reshaped. His hair and all clothes are original. Passers-by: MakeHuman, CC0. Vehicles are original.
- Textures: Poly Haven (granite, sandstone, concrete, reflection photo, skies, shop interiors) and ambientCG (asphalt, grass, leaves), all CC0. `tools/build_look.py` lists the originals of the skies, interiors, leaves and lawn.
- Music: original, written for the game in `tools/build_music.py`; no samples from existing tracks. The instruments are recordings released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/); each library's own CC0 statement was checked on 24 December 2026. The faint record crackle is made in code.
  - Drums: [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums) by Versilian Studios and Karoryfer Samples.
  - Double bass: [double-bass](https://github.com/sfzinstruments/dsmolken.double-bass) by D. Smolken.
  - Upright piano, vibraphone, electric piano (Yamaha TX81Z) and tenor saxophone: [VCSL](https://github.com/sgossner/VCSL) by Versilian Studios.
  - Trumpets, trombone, flute, violins and cellos: [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) by Versilian Studios.
- Logo: drawn for the game. The name is set in [Unbounded](https://github.com/w3f/unbounded), SIL Open Font License 1.1, as outlines there. Headings use a cut-down copy of the font, and other text one of [Barlow](https://github.com/jpt/barlow), both SIL Open Font License 1.1, with their licences in `assets/fonts`.
- Sound effects: recordings released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), so no credit is required. Files were downloaded from GitHub copies; each author's own CC0 statement (on the source page, in the pack or in the file) was checked on 23 December 2026.
  - Shoes, cloth, scuffs, a hand on cloth: [Sound Effects Pack](https://opengameart.org/content/sound-effects-pack) by OwlishMedia (Natalie Kirk).
  - Cable reel, launcher, release click, swishes, thumps and moving air: the Smol Mechanisms, Organic Wooshes, Toolbox Rummaging and Fans and Drones packs by Ben Burnes (abstractionmusic.com).
  - Birds in a park in Adelaide: [Park ambiences](https://opengameart.org/content/park-ambiences) by Thimras.
  - Street: [High traffic road sounds](https://opengameart.org/content/high-traffic-road-sounds) by IgnasD. Splash: 6 Short water splashes, recorded by Ezwa and edited by Iwan Gabovitch (qubodup), on OpenGameArt.
  - Piano notes for scoring: Meta Piano, from [Meta Open Sound](https://github.com/facebookincubator/Meta-open-sound) (its instruments are CC0; its Oculus Audio Pack is CC BY and is not used).
- Three.js, MIT.
- Shop names are invented.
