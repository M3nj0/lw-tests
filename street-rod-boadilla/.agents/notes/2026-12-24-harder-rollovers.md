# Make the car harder to roll

The maintainer found that the car rolled over far too easily and asked for twice the speed. Every threshold in the [rollover table](../../docs/architecture/collisions.md#rolling-over) was doubled, and the one for soft ground a little more, because grass brakes the slide.

That was not enough. A blow under a corner turned the car sideways in the air, and its tyres tripped it when it came down. In a row of bollards each stone hit from the air tipped it. The springs now take back a car that lands sideways, hits from the air hardly tip it below 150 km/h, and it straightens out on its way down.

Speeds from which most of 20 seeds rolled over, before and after, in steps of 20 km/h: sideways into a kerb 50 and 90, sideways over grass 90 and 150, a bollard on a door 90 and 170, one under a corner 110 and 230, a row of them 90 and 190. The end over end and the corkscrew now need more than the top speed, so only the lab shows them. The lab slides into a kerb at 100 and 150.

All tests and the type check passed. The maintainer's review remained pending.
