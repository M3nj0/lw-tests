# LOAD-01 · Download and reuse the driving map

**Status.** Confirmed · **Stage.** Complete · **Scope.** Game web client · **Opened.** 2026-12-23

## Reason

The maintainer requested a browser client that downloads the map before play and reuses local data on later visits. The game and creation viewport need separate web entry points and local ports.

## Explanation

The game groups its runtime files into content-addressed packs. A small revalidated manifest describes the packs and their file sizes. The client verifies downloaded or cached packs and stores them using the browser's Cache API. It can reuse any unchanged pack after a map update. The renderer reads files from local pack slices while continuing to decode scenery tiles as the camera moves.

Cache Storage is available in secure contexts. Browsers can evict default best-effort data under storage pressure. The loader therefore handles cache misses and storage errors while keeping already verified assets available for the current session. [Cache Storage](https://developer.mozilla.org/en-US/docs/Web/API/CacheStorage) · [Storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

Content-addressed filenames let the web server give packs long cache lifetimes while revalidating the manifest independently. The Cache API also lets the game handle its own pack expiry and reuse. [HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching) · [Cache interface](https://developer.mozilla.org/en-US/docs/Web/API/Cache)

## Evidence

The rendered map and tree directory contained 1,123 files and 81,281,566 bytes before adding the track catalog and definition. The build contained 1,125 files in 39 packs with 81,291,505 map payload bytes. The editor continued to use its existing streamed asset layout.

Desktop Chrome 159 with SwiftShader reached the first rendered frame in 46.9 seconds on a cold visit and 40.4 seconds on a warm visit while other software rendering jobs ran. The cold visit made 39 pack requests. The repeat visit made zero pack requests. Removing one entry caused exactly one pack request for 661,309 payload bytes. These timings include scene preparation and are specific to that environment. After three simulated HTTP 503 responses, the retry button recovered the missing map data.

## History

- 2026-12-23. ASTRA designed the versioned packs and the game handoff after reviewing the runtime map and browser storage APIs. A separate ASTRA designed the game flow and input. Two SOL agents took the implementations.
- 2026-12-23. The game browser checks confirmed cold loading, warm pack reuse, single-pack eviction recovery and retry. The standalone game and editor builds ran on their separate ports.

## Next step

Reopen if the map format changes or a target browser shows repeated pack downloads with retained cache data.
