# Add the Mini Cooper and tune its low-speed steering

Astra built the green [Mini Cooper](../../src/mini.ts) with a cream roof, stripes and auxiliary lamps. The maintainer asked for a slightly larger model after trying it. Its final visual scale of 0.943 is 9% above the first version. The [garage](../../src/game/garage.ts) makes room for a third car, with individual click regions, camera framing and paths checked against both neighbours.

Sol tuned the 740 kg [profile](../../src/game/car-physics.ts) and its [shift windows](../investigations/shift-01.md). The Mini reached 100 km/h in 2.73 s and topped out at 180 km/h. On the [test hump](../../tests/game-car-physics.test.mjs) it rose 0.932 m at 120 km/h, about 20% higher than the hatch. Its stopping distances from 100 and 160 km/h exceeded the hatch by 10.6% and 9.4%. The tighter steering reduced its 25 km/h turning radius from 4.91 to 3.57 m. The extra response fades out at 75 km/h.

An isolated Chrome run checked the landscape and portrait selection, hovered the Mini, clicked the car and followed it to the start. The Lab finished with all three cars without repositioning. The hatch recorded zero contacts, the Torino two and the Mini one. All 794 tests passed under Node 26.7.0. The game build passed with a bundle size warning.
