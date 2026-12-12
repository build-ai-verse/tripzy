# Tripzy

Turn your trips into 3D globe videos. Add your stops, pick plane, train, car, bike, boat or walking for each leg, choose a look, a soundtrack and banners, and export an MP4 for Reels, TikTok, Shorts or YouTube.

Tripzy is free and open source (MIT). It is one static page: no backend, no database, no account. The map, the camera and the video encoding all run in the browser.

## Features

- **One page.** The landing page is the studio: search your first stop in the hero, and the 3D preview, editor panels, saved trips drawer and export all live on the same page. Share links open it at `/#t=…`.
- **Real 3D.** MapLibre globe projection, terrain with hillshading, sky and atmosphere. The camera starts in space, dives to the first stop, chases the ride with a tilted, sweeping view, then pulls back for the end card.
- **Realistic rides.** Planes climb, grow and cast a ground shadow mid-flight. Trains pull carriages that follow the track. Cars have headlights, bikes pedal, boats leave a wake, walkers swing their legs. The vehicle colour is up to you.
- **Travel modes for each leg.** Car, bike and walking legs follow real roads and paths (OSRM). Train legs follow real railway lines: instantly from a bundled world rail network, then refined from OpenStreetMap (see below). Flights and boats follow great-circle lines.
- **Your ride, your way.** Vehicle size (0.6×–2.5×), an Altroz-style hatchback picture for car legs that turns with the road, steers into bends and brakes into stops, train type (express, bullet, metro), any colour, or a photo of your own vehicle shown as a sticker that faces the way it travels. Photos stay on the device.
- **Soundtrack.** 10 songs in the library (energetic, upbeat or chill), or the user's own song. Volume, fades and a whoosh at each stop.
- **Banners.** Intro splash (Postcard, Bold or Ticket), stop banners with emoji and dates, emoji confetti, and an end card with km, stops and days.
- **Vibes.** One-tap presets that set map style, ride colour, intro look and music together.
- **Video shapes.** 9:16, 1:1 and 16:9 at 720p or 1080p, 30 fps.
- **Private.** Trips are saved in the browser (IndexedDB). Videos are encoded on the device.

## How it works

```
Stops + legs ──► leg paths (great-circle, or OSRM road routes, cached on the trip)
                    │
                    ▼
     lib/plan.ts: geometry + timeline (intro, legs, pauses, outro). Pure data.
                    │
                    ▼
     lib/engine.ts: a live MapLibre map used as a camera rig. Globe, terrain,
     sky and route layers. cameraAt(t) is a pure function of time.
                    │
     lib/overlay.ts: vehicles (lib/vehicles.ts), pins, emoji, banners and cards,
     drawn on a canvas above the map using map.project()
                    │
        ┌───────────┴─────────────────────────┐
        ▼                                     ▼
  Live preview (Player)         Export, frame by frame: move the camera, wait
  rAF loop + Web Audio          until every tile is drawn, composite
                                space + map + overlay, encode with Mediabunny
                                (WebCodecs → MP4 H.264 + AAC)
```

Because the camera is a function of time and the exporter waits for the map to finish drawing each frame, the export is frame-exact and never stutters. A slow device just takes longer.

## Running on Vercel's free plan

The only route is prerendered as a static page (`○ Static` in `next build`), so there are no serverless functions.

| What | Where it runs | Service | Cost |
|---|---|---|---|
| Map tiles and styles | Browser → OpenFreeMap | tiles.openfreemap.org | Free, no key |
| Terrain | Browser → AWS Open Data | Mapzen terrain tiles (terrarium) | Free, no key |
| Place search | Browser → Photon | photon.komoot.io | Free, fair use |
| Road routes | Browser → OSRM (FOSSGIS) | routing.openstreetmap.de | Free, fair use, cached per leg |
| Rail routes (instant) | Vercel static files | Natural Earth world railways in 10° tiles, `/public/rail` (~6.5 MB total, ~20–40 KB gzipped per tile) | Free |
| Rail routes (detailed) | Browser → Overpass API (several public instances, tried in turn) | OSM railway data; shortest path computed in the browser | Free, fair use, cached per leg |
| Satellite imagery | Browser → EOX | Sentinel-2 cloudless 2016 (CC BY 4.0) | Free, no key |
| Music | Vercel static files | `/public/music` (~26 MB, one song fetched at a time) | Free |
| Video and audio encoding | Browser | WebCodecs / Web Audio | Free |
| Storage | Browser | IndexedDB | Free |

If traffic grows, the public search and routing servers are the first thing to self-host. Both are open source.

## Development

```bash
npm install          # also copies MapLibre's worker into public/
npm run dev          # http://localhost:3000
npm run build        # production build (static)
npm run lint         # type-check
```

Requires Node 20 or newer. Styling is Tailwind CSS v4: theme tokens are in `app/globals.css` (`@theme`).

### Adding songs

1. Put the MP3 in `public/music/<artist>-<id>.mp3`. Normalising loudness keeps songs level with each other:
   `ffmpeg -i in.mp3 -map_metadata -1 -af loudnorm=I=-14:TP=-1.5:LRA=11 -ar 44100 -b:a 160k public/music/<artist>-<id>.mp3`
2. Add an entry to `MUSIC` in `lib/music.ts`. `start` (seconds) skips a quiet intro.
3. Credit it in `docs/music-credits.md`.

### Deploy

1. Push the repo to GitHub and import it in Vercel. The defaults work, and no environment variables are required.

## Project layout

```
app/            the single page (studio hero + landing sections), layout, Tailwind theme
components/     Studio (state, nav, drawer), Player (3D preview), Panels, ExportDialog, Icons
lib/
  types.ts      trip data model
  trip.ts       defaults, distances, dates
  samples.ts    sample trips (Euro Summer, Japan by Rail, Pacific Coast)
  store.ts      IndexedDB (trips + user's own song)
  geo.ts        place search, leg paths (incl. background rail jobs), bounds
  rail.ts       detailed railway routing over OSM track data (Overpass + Dijkstra)
  railnet.ts    instant offline railway routing over the bundled Natural Earth network
  photo.ts      user vehicle photos → stickers
  mapStyles.ts  OpenFreeMap styles with Tripzy colours
  plan.ts       geometry + timeline + motion
  engine.ts     MapLibre 3D camera rig (globe, terrain, sky, route layers)
  overlay.ts    pins, banners, cards, confetti, space backdrop
  vehicles.ts   plane / train / car / bike / boat / walker drawings
  music.ts      song library
  audio.ts      song decoding, whoosh, mixing, audition
  exporter.ts   frame-stepped WebCodecs export via Mediabunny
  share.ts      share links in the URL hash
public/music/   bundled songs (credits in docs/music-credits.md)
scripts/        copy-maplibre-worker.mjs
```

### How rail routing works

There is no free public rail router, so Tripzy routes trains itself, in two layers:

1. **Instant, offline:** `lib/railnet.ts` routes over Natural Earth's world railway network (public domain), shipped as static tiles in `public/rail/`. No server is needed, so every train leg gets a railway path right away, even when the public servers are down. The network is generalised, so a few routes take a detour where a line is missing.
2. **Detailed, background:** `lib/rail.ts` asks the public Overpass servers for OpenStreetMap railway data and finds the path in the browser. It tries train-service relations serving both stops first, then main/branch lines in a corridor, then all tracks for trips up to 600 km. When this answers, it replaces the instant route and is saved on the trip. Export waits up to 30 s for it.

Both use the same Dijkstra router, which can start from any track near each stop. To rebuild the rail tiles:

```bash
curl -L -o ne_10m_railroads.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_railroads.geojson
node scripts/build-rail-data.mjs ne_10m_railroads.geojson
```

## Browser support and known limits

- **Best:** recent Chrome and Edge, Safari 16.4+ (WebCodecs gives MP4 with H.264 and AAC).
- **Firefox:** exports may come out as WebM when AAC/H.264 encoding isn't available.
- **No WebCodecs, no export.** The preview and share links still work; the export dialog says so.
- **3D needs WebGL.** On weak GPUs, turn off "3D globe + terrain" in Style for a flat map.
- **Emoji** use the device's emoji font, so they look slightly different on Apple, Android and Windows.
- **Road routing** depends on a public demo server. If it doesn't answer, the leg falls back to a geodesic line.

## Credits and licences

- Map data © OpenStreetMap contributors (ODbL). Tiles: OpenFreeMap, OpenMapTiles. Terrain: Mapzen terrain tiles via AWS Open Data.
- Satellite: [Sentinel-2 cloudless 2016](https://s2maps.eu) by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016), CC BY 4.0. The 2016 layer is used because later years are non-commercial only.
- Railway network: [Natural Earth](https://www.naturalearthdata.com) 10m railroads (public domain).
- [MapLibre GL JS](https://maplibre.org) (BSD-3-Clause), [Mediabunny](https://mediabunny.dev) (MPL-2.0), [turf](https://turfjs.org) (MIT), [idb-keyval](https://github.com/jakearchibald/idb-keyval) (Apache-2.0), [lz-string](https://github.com/pieroxy/lz-string) (MIT), [Next.js](https://nextjs.org) (MIT), [Tailwind CSS](https://tailwindcss.com) (MIT).
- Icons adapted from [Lucide](https://lucide.dev) (ISC). Fonts: Bricolage Grotesque and Geist (SIL OFL).
- **Music:** songs in `public/music` are from [Pixabay](https://pixabay.com/music/), used under the Pixabay Content License. They are **not** covered by the MIT licence. You can use them in videos made with Tripzy, but you can't redistribute them on their own. See [docs/music-credits.md](docs/music-credits.md).

The Tripzy code is released under the MIT licence; see [LICENSE](LICENSE).
