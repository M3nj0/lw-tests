# Crash finales

Most crashes only cost speed and bodywork. A few end the race of this car, and those are played like a stunt in a film. [wreck.ts](../../src/game/wreck.ts) decides which ones, inside the simulation. The [director](../../src/game/crash-director.ts) shows them, and it never writes to the drive. The [vision](../vision.md) says why crashes get all this attention.

## Which crashes count

`stepWreck` runs on every tick after the [damage](car-damage.md). It judges a crash on the tick of the blow and keeps the answer in `drive.wreck`.

| Cause | When |
| --- | --- |
| `square` | Into a wall, a grown tree, a lamp or a mast with 120 km/h or more against it, straight on. A post has to stand within 62 cm of the middle of the car. A lamp that comes out counts as well. |
| `embed` | The car stays stuck in the wall. |
| `stunt` | A [stunt](collisions.md#rolling-over) that ends on a side or the roof or goes over the roof end over end, and a roll that is planned with half a turn or a quarter too many. |
| `rolled` | The car comes down on its roof or its side in any other way. |
| `lostWheel` | A wheel comes off above 54 km/h. |
| `radiator` | A blow of 120 km/h or more bursts the radiator. |

Taps, scrapes, hits, kerbs, bollards that fly while the car drives on and a hero landing never count. One crash is one event, however often the car touches something on its way. A car that turns out to drive after all just drives on, and its next crash is judged again.

`rest` says how the wreck lies in the end: on its `roof`, on its `side`, on its `wheels` with a dead engine, or `embedded`. The seed in `drive.wreck` is a hash of the state of the crash generator. It takes no number from it, so the finale of a crash never changes what an obstacle does later.

## Slow motion

On the blow the game drops to a fifth of its speed within four frames, holds that for 0.5 s after a crash at 120 km/h and up to 1.2 s after one at 200 km/h, and takes 0.4 s to come back. These are real seconds. At the top of a tumble it slows to a third for another 0.35 s.

The simulation takes the same ticks of 1/120 s. The [clock](../../src/game/clock.ts) only lets more real time pass between them: `setRate` stretches the tick on the wall clock and keeps the part of a tick that has already begun. So a recorded drive replays exactly with the director and without it, and the run timer reads the same after the same ticks. The controls keep working. Particles, debris and everything else on the road follow the time of the game, and the shake of the camera slows down less.

The sound follows. Every voice sinks by an octave and a low-pass filter closes over the mix, and both snap back at full speed. With reduced motion none of this happens.

## Lab

The **Crashes** section of the [lab](collisions.md#crash-lab) has a switch for the director and a slider for the speed at the impact. The readout names the cause of the last destructive crash and how the wreck rests.
