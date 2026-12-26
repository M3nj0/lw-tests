# Serve the game client

Run `npm run game:dev` and open `http://localhost:5174/`. Start the creation viewport separately with `npm run dev`, normally on `http://localhost:5173/`. The [driving guide](game.md) covers the menu and controls.

## Capture one calibration lap

For Track 1 on the machine running the development game, create an empty `.tmp/calibration-armed` file before crossing the finish. Every checkpoint and the finish keep their regular deadlines. A timeout ends the race and leaves the capture armed for a retry. For unlimited calibration, write `unlimited` into the flag before selecting the track. The manual run shows infinity for Time and keeps LAP and the crossing times running. The tally and daily standings still appear. The calibration does not update personal records. The first valid finish consumes the flag, so the next run uses normal deadlines again.

The [local timing middleware](../game/calibration.mjs) accepts a single manual finish from the game on that machine. It writes the track ID, four cumulative checkpoint seconds and total seconds to `.tmp/calibration.json` and consumes the flag. The ghost can run beside the driver. Handing control to the AI disqualifies the lap.

For Track 2 use `.tmp/calibration-track-2-armed` instead. Set its contents to `unlimited` for practice. Each manual finish replaces `.tmp/calibration-track-2.json` until you remove that flag. Reload before selecting the track to pick up catalogue changes. For both tracks subtract each previous crossing from the next, starting at zero and including the finish. Round each difference up to whole seconds and put the five credits in [the catalogue](../public/tracks/index.json).

Subtract consecutive marks at full precision starting at zero, then round each difference up to the next whole second to obtain the opening time and four checkpoint credits. Move the previous capture out of the way before arming another run. The game development server blocks direct file requests for these scratch files. The deployed game has no timing endpoint.

## Build and preview

Run `npm run game:build` to write the standalone web client to `dist-game/`. Run `npm run game:preview` to serve that build locally on `http://localhost:4174/`. The creation viewport uses `npm run build`, `dist/` and `npm run preview`. [Vite static deployment guide](https://vite.dev/guide/static-deploy)

Deploy `dist-game/` to a static web server over HTTPS. Serve the HTML and `map-manifest.json` with revalidation, and give the content-addressed `map/*.bin` files a long immutable cache lifetime. Publish new packs before publishing the new manifest. [HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching)

## Map download and reuse

The first launch downloads the complete rendered driving map, trees and track definitions. The loader shows verified map bytes against the total size using the supplied cover art. Once the files are local, the renderer prepares the first scene and opens on the parked rally car. It decodes nearby tiles from those local files as the camera moves.

On later visits to the same origin, the client validates the current manifest and reads retained packs from the browser's Cache Storage. A map update can reuse unchanged packs. Deleted or evicted packs download again as needed. Cache Storage requires a secure context, such as HTTPS or localhost. The loader can still hold the map in session memory when persistent browser storage is unavailable. [Cache Storage](https://developer.mozilla.org/en-US/docs/Web/API/CacheStorage) · [Storage limits and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)
