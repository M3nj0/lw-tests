# What the driver does

The driver may leave the car. From then on nobody drives it: `stepMotion` gets the input of an empty seat, so the steering comes back to the middle, no pedal and no gear answers, and the car rolls out, falls, burns or stops by itself. Nothing ends the race because of it, and Escape works as always.

[pilot.ts](../../src/game/pilot.ts) holds this state in `drive.pilot` and steps it after the wreck on the 120 Hz tick. `aboard` says whether somebody is at the wheel, `event` what he does outside, and `begun` what he has done so far. The seed of the crash decides all of it as hashes, so a drive ends the same way every time and no other draw moves. He is no obstacle: nothing collides with him.

The tone is a stunt film. He is never hurt, never lies still and always at least sits up.

## Events

[driver-events.ts](../../src/game/driver-events.ts) is the catalogue, built like the one of the [endings](crash-finales.md#endings), so that another feature can count and combine them. Each row has a fixed bit, a weight among the events that fit at the same moment, what it may follow, and how long it lasts. It has nothing to do with the engine failures. `pilot.plan` forces events.

| Bit | Event | Follows | Weight or chance | What happens |
| ---: | --- | --- | --- | --- |
| 0 | `throwAhead` | in the car | 1 in 8 | Rare. Out through the windscreen, over himself in the air, on in a forward roll and to a stop on his seat. |
| 1 | `throwSide` | in the car | 1 in 14 | Rare. The same through a side window of a car that rolls. |
| 2 | `daze` | a throw | always | He sits there, shakes his head, and small stars go round his helmet. |
| 3 | `staySitting` | `daze` | 2 | He stays there with his arms on his knees. |
| 4 | `getUp` | `daze` | 3 | He gets up, unsteady on his legs, and feels for his helmet. |

`throwAhead` needs a `square` crash with the nose that bursts the windscreen and leaves the car at less than 8 m/s, against a post or something lower than 1.6 m. In front of a house he stays in his belt, because there is no room for a flight. A car that a tree is going to come down on keeps him as well. `throwSide` needs a side window that has burst and looks up and out while the car rolls at 4 m/s or more.

## On the screen

[driver-acts.ts](../../src/game/driver-acts.ts) has one act for each event and [driver-body.ts](../../src/game/driver-body.ts) moves the body. It is no physics: a point flies or slides, the joints go from pose to pose, and the lowest place of the body rests on the ground. He takes the way with the longest free run past what the car struck, stops at whatever stands in his way, and keeps out of the way of the car. To add an event, append a row and give it an act.

The director cuts to him when a row has `scene`. That camera goes ahead of him and looks back, with the car behind him when it is near, and stays until he has nothing new to show.

In the **Crashes** section of the [lab](collisions.md#crash-lab) every event has a button, **Put the driver back** seats him again, and **Hide the driver** takes him out of the picture.
