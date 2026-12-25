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
| 4 | `getUp` | `daze` | 3 | He gets up, unsteady on his legs, and feels for his helmet. A reaction follows. |
| 5 | `stepOut` | in a wreck on its wheels | always | He opens his door and steps out, or the other one if something stands in front of it. |
| 6 | `climbOut` | in a wreck on its side | always | Up through the window that faces the sky, a rest on the edge, and a jump off the roof. |
| 7 | `crawlOut` | in a wreck on its roof | always | Out of the window on his hands and knees. |
| 8 | `tailgateOut` | in a wreck in a wall, or with both doors blocked | always | Through the car and out at the tailgate. |
| 9 | `handsOnHelmet` | an exit, `getUp`, a fire | 3 | Both hands on his helmet, he shakes his head at the wreck. |
| 10 | `kick` | an exit, `handsOnHelmet` | 3 | He kicks the car, a part falls off, and he hops about with his foot in his hands. |
| 11 | `sitOnKerb` | an exit, `getUp`, a fire, a reaction | 2 | He shrugs, walks to the nearest kerb within 9 m and sits down. Without one he sits down where he is. |
| 12 | `throwHelmet` | an exit, `getUp`, a fire, a reaction | 2 | Off comes the helmet and down it goes, and he stands there with his hands on his hips. |
| 13 | `wave` | an exit, `getUp`, a fire, a reaction | 1.5 | He waves at the camera that all is well. |
| 14 | `runClear` | an exit or a reaction, when the car burns | 6 in 8 | He runs up to 14 m, gets his breath back and ducks when it explodes. |
| 15 | `walkAway` | an exit, 1.3 to 6 s before an explosion | 1 in 8 | Rare. He walks off and does not look back when it explodes behind him. |
| 16 | `backForHelmet` | an exit, when there is time | 1 in 8 | Rare. He loses his helmet on the run, goes back for it and runs again. |
| 17 | `caughtByBlast` | the explosion, when he is still near | 1 in 8 | Rare. It throws him ahead into a roll. He gets up black, coughs a small cloud and smokes for a while. |

`throwAhead` needs a `square` crash with the nose that bursts the windscreen and leaves the car at less than 8 m/s, against a post or something lower than 1.6 m. In front of a house he stays in his belt, because there is no room for a flight. A car that a tree is going to come down on keeps him as well. `throwSide` needs a side window that has burst and looks up and out while the car rolls at 4 m/s or more.

A driver who is still in the car when the wreck lies still waits 1.8 to 3.2 s and gets out. In a car that has struck nothing and whose engine still runs he hopes for 6.5 to 8 s that it still goes, from the last time that the player pressed the throttle. The door, the window or the tailgate that he needs opens in the damage of the car, as `pilot.door` or a burst pane. Reactions follow each other until he sits down or waves, and none comes twice. A kick needs a part that is still on the car and a driver who is next to it, so not one who was thrown out.

## Fire

As soon as the wreck burns he waits no more than 0.4 s, gets out at 1.9 times the pace and runs. A fire that starts while he stands next to the car makes him drop whatever he does. One in eight times he looks at the flames until 0.95 s before the explosion, and it catches him.

Nobody is ever left in a car that explodes. If the tank goes while he is still inside, or on his way out, the blast takes him along, which is the only way that `caughtByBlast` comes more often than that.

## On the screen

[driver-acts.ts](../../src/game/driver-acts.ts) has one act for each event and [driver-body.ts](../../src/game/driver-body.ts) moves the body. It is no physics: a point flies or slides, the joints go from pose to pose, and the lowest place of the body rests on the ground. He takes the way with the longest free run past what the car struck, stops at whatever stands in his way, and keeps out of the way of the car. To add an event, append a row and give it an act.

His helmet is a joint of the same mesh, so it can fly without another draw call.

The director cuts to him when an act asks for it with `scenes`. That camera goes ahead of him and looks back, with the car behind him when it is near, and stays until he has nothing new to show. It keeps clear of the car and of the starter.

In the **Crashes** section of the [lab](collisions.md#crash-lab) every event has a button, **Put the driver back** seats him again, and **Hide the driver** takes him out of the picture.
