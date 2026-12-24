# Burst the radiator

The maintainer wanted some crashes to end the drive: a hard frontal one can leave the car steaming and dead. Fable designed the change and Opus implemented it.

The radiator bursts in a third of the frontal crashes and two thirds of the wrecks. The engine runs for a few seconds more, coughs and stops. This is a state of the crash. It sets none of the values of an engine failure, so no failure, combo or extra follows from it.

Without any engine braking the car rolled for almost two minutes before it stopped. A dead engine in gear now holds it back.

The first steam was so white that it glared like an explosion from the chase camera. It is darker and thinner now.

The lab has a button for every outcome of the damage catalogue, at any side or corner, and its readout lists what is broken. The [damage suite](../../tests/game-damage.test.mjs) covers it, and the [car damage](../../docs/architecture/car-damage.md) page describes it. To see it, press F2, open **Crashes**, choose `front` under **Damage at the** and press `radiator`. The maintainer's review remained pending.
