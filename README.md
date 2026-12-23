# Harbourlight

A browser game set in a real-world Sydney CBD, where you walk, run and jump around as an ordinary guy in a hoodie. Work in progress.

Controls: WASD or arrows to move, Shift to run, Space to jump, mouse to look, M for the map and travel, T for the time of day, R if stuck. Touch and gamepads work too.

Run it with any static server, for example `python3 -m http.server`, then open the page. There is no build step.

## Rebuilding the data
- `tools/fetch_map.py <cache>` then `tools/build_city.py <cache> data/city.json`: map geometry and baked sky light.
- `tools/fetch_ground.py <ga5m.npz>` then `tools/build_ground.py <cache> <ga5m.npz> data/ground.json`: the hills. Run these before `build_city.py`, because the baked light uses them.
- `tools/build_hero.py <makehuman/makehuman/data> <makehuman assets>/data assets/hero/hero.glb`: the hero model.
- `tools/build_people.py <same two folders> assets/people.json`: the passers-by.

## Tests
`node tests/play.cjs [screenshot folder] [desktop|traffic|phone]` plays the game in headless Chromium.

## Credits
- Map data © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright), via Overture Maps Foundation. Some heights are estimated.
- Hills: Geoscience Australia 2015, Digital Elevation Model (DEM) of Australia derived from LiDAR 5 Metre Grid, [doi 10.4225/25/5652419862E23](https://doi.org/10.4225/25/5652419862E23), © Commonwealth of Australia (Geoscience Australia), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resampled and smoothed.
- Facts about George Street, Martin Place, Pitt Street Mall and Circular Quay (materials, tree types, layout, building sizes) come from written sources: City of Sydney design documents (George Street, Martin Place Urban Design Study), Tony Caro Architecture's notes on Pitt Street Mall, Grimshaw's notes on the light-rail stops, the NSW heritage register and Wikipedia. The wharf roofs and some facade details are approximations. Public artworks are left out. No photos or street-level imagery were copied or traced.
- Hero body, jeans, shoes and hair: MakeHuman, CC0. The hoodie is original. Passers-by: MakeHuman, CC0. Vehicles are original.
- Textures: Poly Haven (granite, sandstone, concrete, reflection photo) and ambientCG (asphalt), all CC0.
- Three.js, MIT.
- Shop names are invented.
