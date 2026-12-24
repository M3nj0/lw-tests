# Scratch the car for good

The maintainer asked that every contact leaves a permanent mark on the car, even a scrape. Fable designed it and Opus implemented it.

Every contact scraped the paint off at the exact place where the bollard touched, down to the primer and the metal. The mark grew with the tier and ran the way the stone had slid. The stone kept a smear of the car's paint. A new drive cleaned both, and repairing the engine in the lab did not.

The marks used the vertex colours that the soot already rewrote. The body had far too few vertices for a scratch, so the driven car got its lower outside [cut finely](../../src/car-paintwork.ts): 49,000 triangles in place of 8,400, in the same number of draw calls and with the same shape. The parked car kept its few triangles. The paint and the soot became two layers, so neither erased the other.

The first scratches in stills looked like white foam. Darker layers, some dirt lines, lines of uneven length and paint that shows through between them made them read as scraped metal. The height of a contact ignored the pitch of the car, which put marks on a slope 0.3 m too low, so it now follows the car.

The [collision suite](../../tests/game-collision.test.mjs) covered the place, size and direction of the marks in every zone and tier, and soot over scratches. All tests, the type check and the game production build passed.

To see it, press F2, open **Crashes** and press the **rear** and **side** rows. The maintainer's visual review remained pending.
