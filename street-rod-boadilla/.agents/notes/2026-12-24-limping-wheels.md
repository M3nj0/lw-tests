# Limp on hurt wheels

The maintainer wanted crashes to have consequences for the driving: a wing that brakes the wheel, a car that pulls to one side, a wheel that comes off. Fable designed the change and Opus implemented it.

The five troubles are rows of the damage catalogue. Each one changes a few numbers of one wheel in the ground model, and the car always stays drivable. A scrape never causes any, a hit seldom does and a crash usually does.

With the drags alone, a car on three wheels still reached 175 km/h. The troubles now also take a share of the pull of the engine, and that car tops out near 70. Hero landings spare the wheels, because an existing test and the maintainer expect that car to drive on at speed.

The [damage suite](../../tests/game-damage.test.mjs) covers it, and the [car damage](../../docs/architecture/car-damage.md) page has the numbers. To see it, press F2, open **Crashes** and hit a street lamp with a corner at `wreck` until a wheel breaks. The maintainer's review, on the road and by ear, remained pending.
