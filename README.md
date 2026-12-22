# Harbourlight

A browser game set in a real-world Sydney CBD, starring an original hero, the Currawong. Work in progress: the page renders the city, but there are no player controls yet.

Run it with any static server, for example `python3 -m http.server`, then open the page. There is no build step.

## Rebuilding the data
- `tools/fetch_map.py <cache>` then `tools/build_city.py <cache> data/city.json`: map geometry and baked sky light.
- `tools/build_hero.py <makehuman/makehuman/data> <makehuman assets>/data assets/hero/currawong.glb`: the hero model.

## Credits
- Map data © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright), via Overture Maps Foundation. Some heights are estimated.
- Hero body, suit, shoes and hair: MakeHuman, CC0. Coat tails, scarf and goggles are original.
- Textures: Poly Haven (granite, sandstone, concrete, reflection photo) and ambientCG (asphalt), all CC0.
- Three.js, MIT.
- Shop names are invented.
