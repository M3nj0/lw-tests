# Coast sweep: meter-by-meter visual verification

After the [buffer ring change](2026-12-22-buffer-ring.md) noted that surrounding
beaches were never re-checked frame by frame, this sweep walks the whole
waterline of the island and verifies the rendered coast chunk by chunk.

## Method

- The waterline was extracted numerically (`coast-chunks.mjs`): 720 rays cast
  from the island centroid (-1330, -2431), first crossing where `beach` goes
  from positive to negative, ordered by angle. Perimeter ≈ 34 264 m, cut into
  45 chunks of ≈ 700 m of arc each.
- For every chunk the camera is placed ≈ 140 m out over the sea from the
  waterline point at ≈ 50 m height, looking back at the beach and the land
  behind it (heading = inward normal), pitch −24°, and a 1280×800 screenshot
  is taken into `shots/sea/`.
- Each screenshot is reviewed visually by a fresh agent that specifically
  hunts for **ghost paths**: thin footway/track strokes that cross the sand
  into the water, lead nowhere, end abruptly mid-beach, float without a road
  bed, or otherwise make no sense; plus floating geometry, terrain holes,
  waterline seams and buildings standing in the water. Findings and any fix
  are recorded here before moving to the next chunk.
- Two earlier passes were thrown away (land looking out to sea, then 260 m
  offshore at 110 m): the coast was too small in frame to judge ghost paths.

## Numeric baseline (pre-sweep audit)

- 6 984 buildings (173 ring + 6 811 cadastral): 0 over ocean, closest
  footprint 3.9 m from the waterline (`osm1095673119`, tile `9_-4`).
- 184 531 trees: 0 over ocean, none within 40 m of the waterline.
- Ocean terrain: no land above water outside the coast (max ground −2.19 m
  where beach < −30 m).
- Road tiles: 38 fragments have samples over open ocean (~202 m total, mostly
  short overhangs); 40 road tips end 0.1–5.8 m over the water.
- 31 interior road tips land within 2 m of the municipal ring and do trigger
  the jersey-barrier caps (design intent, not a coast artifact).

## Chunk log

| # | Arc (m) | Waterline point | Heading | Verdict |
| --- | --- | --- | --- | --- |
| 00 | 0–703 | (3181, -2195) | 93 | **Artifact: ghost paths.** Thin pale footway strokes cross the vegetation and end abruptly on the sand: one long stroke from (14%,12%) to (21%,38%), short strokes at (39%,26%), (49%,26%) and (79%,25%)–(83%,27%). They connect to nothing and read as stray lines on the beach. |
| 01 | 703–1426 | (3830, -1660) | 99 | **Artifact: ghost paths.** Path stroke across open sand (20%,40%)–(40%,36%) ending mid-beach with a lone post at (27%,40%); hairline stroke (44%,30%)–(47%,28%) with no road bed; pale stroke (30%,31%)–(38%,29%) fading into trees with no origin. Beach itself continuous. |
| 02 | 1426–2137 | (3922, -1122) | 104 | Clean: the thin upper-right lines are a connected road plus power-line run to poles; the left sand streak is wet-sand sheen parallel to the shore; single surf line, no holes or floating geometry. |
| 03 | 2137–2841 | (3996, -493) | 110 | Clean: single continuous surf band, sand free of hairline trails, hillside marks are broad natural dirt patches; no floating geometry or buildings in water. |
| 04 | 2841–3544 | (4164, 249) | 116 | Clean: roads confined to the hill crest, no hairline strokes on sand or vegetation, single surf line, nothing floating or in water. |
| 05 | 3544–4258 | (3883, 827) | 122 | **Artifact: ghost paths.** ~4 dashed hairline strokes run down the open sand from the vegetation edge and end abruptly (17–27%, 34–45%), continuing faintly into the treeline with no origin (20–26%, 28–34%). |
| 06 | 4258–4972 | (3560, 1462) | 128 | **Artifact: ghost paths.** Footway leaves the vegetation edge (33%,30%) and terminates in the surf (43%,43%); a pole-flanked stroke fades out along the right beach (74%,40%)–(93%,36%); disconnected hairline at (41%,39%). |
| 07 | 4972–5686 | (3181, 2073) | 134 | Clean: surf, sand band and hillside tracks render coherently; faint pale lines are natural dirt tracks/erosion; no floating geometry or holes. |
| 08 | 5686–6400 | (2740, 2620) | 140 | Clean: sand band clear of hairlines, nothing reaches the surf, hillside tracks tie into the road network; single surf line. |
| 09 | 6400–7114 | (2213, 3020) | 146 | **Artifact: ghost path.** Thin pale stroke floating on the sea seaward of the surf, (0%,53%)–(50%,47%), merging into the waterline; no bed, no connection. Matches the audited over-water road fragments. |
| 10 | 7114–7828 | (1652, 3204) | 152 | Clean: surf/sand/shoreline continuous, no stray strokes; pale marks are formed dirt tracks and scree on the hillside; nothing floating or in water. |
| 11 | 7828–8542 | (1063, 3186) | 158 | Clean: single continuous shoreline with natural surf; no stray strokes on sand; hillside pale lines are ordinary dirt tracks; nothing floating or in water. |
| 12 | 8542–9256 | (466, 3060) | 164 | Clean: beach free of stray strokes; ridge track and hillside road are wide, marked and connected; offshore pale streak is a stylized wave crest; no holes or floating geometry. |
| 13 | 9256–9970 | (-128, 2852) | 170 | Clean: surf follows the beach consistently, no stray strokes on sand or water, no floating geometry or buildings in water. |
| 14 | 9970–10684 | (-733, 2560) | 176 | Clean: one legitimate formed road ties into the urban road at the top edge; single surf line; open sand free of hairlines; nothing floating or in water. |
| 15 | 10684–11398 | (-1310, 2160) | 182 | Clean: continuous surf band, intact sand strip, vegetated hills without stray strokes; UI overlays are interface, not map defects. |
| 16 | 11398–12112 | (-1830, 1663) | 188 | Clean: continuous surf, unbroken sand band with scattered rocks/shrubs only, one legit ridge road; no stray strokes or floating geometry. |
| 17 | 12112–12826 | (-2280, 1073) | 194 | Clean: marked paved road plus one connected dirt track, single shoreline with continuous foam, wave streaks and scattered pebbles only; no stray paths. |
| 18 | 12826–13540 | (-2560, 462) | 200 | Clean: surf, sand and hillside render continuously; no stray strokes, holes, unlit patches or doubled shoreline; overlays are HUD only. |
| 19 | 13540–14254 | (-2660, -152) | 206 | Clean: only pale track is a hillside dirt track tied to the ridge road; left offshore streak is wave foam; no holes or floating geometry. |
| 20 | 14254–14968 | (-2596, -767) | 212 | Clean: the pale track branches from the ridge road (60%,5%) down to the beach edge (61%,25%) so it connects; single surf line, intact sand, nothing floating. |
| 21 | 14968–15682 | (-2380, -1372) | 218 | Clean: single surf line, paved road hugs the hillside with a connected ridge track; foam streaks are stylized surf; no stray strokes or floating geometry. |
| 22 | 15682–16396 | (-2020, -1935) | 224 | Clean: sealed road and dirt track link properly through the trees; continuous surf, no stray strokes, holes or floating geometry. |
| 23 | 16396–17110 | (-1490, -2440) | 230 | Clean: continuous surf/foam edge, unbroken sand band, continuous vegetation and shadow bands; nothing floating or in water. |
| 24 | 17110–17824 | (-880, -2790) | 236 | Clean: continuous surf, unbroken sand, hill roads/houses connect properly; only pale strokes are the legitimate foam band. |
| 25 | 17824–18538 | (-250, -3020) | 242 | Clean: continuous surf, unbroken sand with scattered rocks, vegetated hills; no stray strokes or floating geometry. |
| 26 | 18538–19252 | (390, -3130) | 248 | Clean: surf, sand and hills consistent; rocks and dune shading are normal stylization; no stray strokes or holes. |
| 27 | 19252–19966 | (1020, -3060) | 254 | Clean: pale lines are the surf foam band and connected dirt tracks/roads on the inland plain; no stray strokes or defects. |
| 28 | 19966–20680 | (1630, -2870) | 260 | **Artifact: ghost path.** Pale stroke crosses the surf into shallow sea (65–78%, 42–52%) and continues offshore (80%,44%) with no beach source. Also flagged: dark unlit linear band across the hill base (5–95%, 15–18%, maybe shadow) and stepped/doubled shoreline edge (80–92%, 38–42%). |
| 29 | 20680–21394 | (2200, -2620) | 266 | Clean: continuous surf band on a single shoreline, sand free of stray strokes, unbroken treeline; nothing floating or in water. |
| 30 | 21394–22108 | (2680, -2260) | 272 | Clean: single continuous surf line, unbroken sand, no hairline strokes; nothing floating, in water or doubled. |
| 31 | 22108–22822 | (3080, -1830) | 278 | Clean: only path-like feature is a legitimate hill track entering from off-screen; no stray strokes or defects. |
| 32 | 22822–23536 | (3400, -1350) | 284 | Clean: single surf line on uniform sand; only wide formed roads on the hillside, connected; no stray strokes or floating geometry. |
| 33 | 23536–24250 | (3620, -830) | 290 | Clean: sea plane, surf foam, sand and hill read consistently; rocks/trees normal; no stray strokes or defects. |
| 34 | 24250–24964 | (3760, -290) | 296 | **Artifact: ghost paths.** Pale stroke down the hillside (33%,19%)–(55%,26%) with no bed; hairline track across the sand (30%,40%)–(47%,33%) ending near buildings; faint stroke parallel to the surf (55%,27%)–(78%,21%). |
| 35 | 24964–25678 | (3830, 260) | 302 | **Artifact: ghost paths.** Track ends mid-beach at a lone post (10%,46%); hairline descends the slope onto open sand (54%,34%); faint strands near the apartments with no link (74%,27%); footway strands crossing vegetation with no junction (35%,24%). |
| 36 | 25678–26392 | (3800, 810) | 308 | Clean: roads wide with markings and connected; slope strokes are linked tracks among trees; no ghost hairlines or other defects. |
| 37 | 26392–27106 | (3660, 1360) | 314 | **Artifact: ghost paths.** Hairline runs parallel to the shoreline for the full frame width (19%,25%)–(100%,37%) with an abrupt end in scrub; cluster of 2–3 short hairlines at (5%,29%)–(13%,34%) ending in open sand. |
| 38 | 27106–27820 | (3420, 1900) | 320 | **Artifact: ghost paths.** Hairline across open sand (57–67%, 34–35%) ending abruptly with an unconnected tick/post at (68%, 33–37%); hill road is legitimate. |
| 39 | 27820–28534 | (3100, 2410) | 326 | **Artifact: ghost paths.** Hairline parallel to the shore (0%,45%)–(65%,33%) with post ticks, terminating on empty sand; faint winding stroke on the right hillside (62–76%, 14–28%) with no connection. |
| 40 | 28534–29248 | (2680, 2870) | 332 | **Artifact: ghost path.** Hairline with pole ticks runs diagonally down the open sand (12%,54%)–(67%,26%), lower-left end abrupt on bare beach with no connection. |
| 41 | 29248–29962 | (2170, 3190) | 338 | Clean: continuous single surf, unbroken sand; thin pale marks are hillside water tracks and building shadows; nothing reaching the water. |
| 42 | 29962–30676 | (1600, 3200) | 344 | **Artifact: ghost paths.** ~3 thin vertical lines mid-beach (11–13%, 35–40%) plus an isolated dash (16%, 36%) connecting to nothing; rest clean. |
| 43 | 30676–31390 | (1030, 3120) | 350 | **Artifact: ghost paths.** Track descends the hillside and dies on open beach (66%, 20–38%); vertical hairline on sand (66%, 25–37%); faint stroke near the beach houses (63–70%, 32–35%). |
| 44 | 31390–34264 | (2969, -2769) | 86 | Clean: hillside strokes form a connected footpath network tied into the roads; beach, surf and sea free of stray hairlines. |

## Outcome

45 chunks reviewed from the sea: **31 clean, 14 with ghost paths** (00, 01,
05, 06, 09, 28, 34, 35, 37, 38, 39, 40, 42, 43). The artifacts are always the
same kind of thing: thin `path`/`footway`/`track` strokes that cross the sand,
die mid-beach, run parallel to the surf or extend into the shallow sea, with no
road bed and no connection at one or both ends.

This matches the pre-sweep numeric audit (38 road fragments with samples over
open ocean, 40 tips ending 0.1–5.8 m over the water) and the generator's 260 m
buffer-ring clip (`scripts/osm/generate.py`, `tile_parts(shape, ring, …)`):
OSM fragments that really ended inland now terminate on the fictional beach
after the clip, leaving dangling hairlines on the sand.

Watch items, to re-shoot after the fix: chunk 28's dark unlit linear band at
the hill base (probably a shadow band) and its stepped shoreline edge.

Next step: trim or drop dangling thin road fragments at the shoreline in the
generator, regenerate the tiles, and re-shoot the 14 affected chunks.