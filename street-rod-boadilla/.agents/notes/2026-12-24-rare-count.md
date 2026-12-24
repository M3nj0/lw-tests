# Draw more rare failures the faster the over-rev

The maintainer chose how many extreme outcomes play: one or two just past twice the maximum revs, more with speed, and all six every time at 220 km/h into first gear. Before, the top gave three, and all six only one time in eight. Fable designed the change and Opus implemented it.

The [failure model](../../src/game/failure.ts) now draws the number from `rareCount`. The Hollywood blast also waits for the slide, because it used to lift the car before the slide began. The development lab has buttons for 130 and 180 km/h into first.

The generator keeps its name, `srb-failure-1`. Extreme draws change, mild and serious ones do not. No drive has been recorded yet, because the replay proposal still awaits review.

In the lab, ten failures at each speed gave no rare outcome at 140 km/h into second, one or two at 130 into first, four or five at 180 and six at 220. A real shift from fifth into first at 220 gave all six. Stills showed the slide before the blast at 140 km/h. At 220 km/h, a crest in the road lifted the car before it could slide much.

All tests, the type check and the game production build passed. The maintainer's visual review remained pending.
