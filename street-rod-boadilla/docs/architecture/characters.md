# Characters

The game has a story, so it has people. Pamela is the first one and the model for the rest. Everything about her look sits in [pamela.ts](../../src/characters/pamela.ts). The other files in [src/characters](../../src/characters/) know nothing about her.

## How a character is built

- A character is a `Figure`: joints, a palette, lofts, pieces and faces. [buildFigure](../../src/characters/figure.ts) turns it into one skinned mesh, so the body costs one draw call.
- A **loft** is a stack of level rings along a body part. Each ring has a centre, half a width, a front depth and a back depth. Its colour paints the band up to the next ring, which gives crisp stripes and hems without textures.
- `detail` rounds a loft by adding rings and sides between the drawn ones. Set it on the figure, and raise it on the lofts that show most. `pair` adds depth on both sides of the front, for a chest. `bust` in `pamela.ts` scales all of hers at once. `square` turns a round ring towards a box, for a jaw.
- Light flows smoothly over the rounded parts, and only edges sharper than 62 degrees stay crisp. The maintainer does not want facets on Pamela. The rest of the game keeps its flat shading.
- Each ring names the joints that move it. Blend two joints at a knee, an elbow or the waist. `legs` makes the hem of a skirt follow the thighs.
- A **piece** is a small rigid box, outline or hoop that belongs to one joint: eyes, brows, buckle, laces.
- A **face** lists the joints that show for one expression. The joints of the other expressions shrink to nothing, so a smile, a laugh and a blink need no extra mesh.
- The jacket is a [cloth](../../src/characters/cloth.ts) with its own mesh. It hangs from the hand and never touches the simulation.

Characters use metres, face +Z and have their left along +X. In the bind pose they stand straight with the arms hanging. [pose.ts](../../src/characters/pose.ts) explains the sign of each turn. A pose puts the lowest foot on the ground by itself.

## How a character moves

- A pose turns joints. It can also move the pelvis with `sway` and an ankle with `steps`. Give the figure a `pelvis` and its `legs`, and the legs bend by themselves to keep the feet where the pose put them. Without that the body hangs from a fixed pelvis and only the limbs move, which the maintainer rejected.
- Move weight from the ground up. The hips go first and carry the pelvis over the standing foot. The trunk leans back the other way a moment later, then the shoulder, the arm and the hand follow, each a little later than the one before. The head stays level. `danceStep` in [starter.ts](../../src/game/starter.ts) is the example.
- The feet of a pose are placed with the pelvis level, so a turn of the pelvis never drags them. Lift a heel with `tiptoe`, which leaves the toes in place.
- Distances in a pose and in a character file are in the metres it is drawn in. `height` scales all of them, and `figure.scale` and `sized` do the same for what surrounds the character: its prop, shadow, eye height and photo views. Pamela stands about 2.2 m tall with her hair, because the maintainer found her true 1.75 m too small next to the car and the world and chose this from three sizes.
- A character that walks or turns has a **footing** for each foot: where the whole stance of the pose would stand for that foot to be where it is. A planted foot keeps its footing in the world while the body travels and turns over it, and a foot in the air moves its footing to the next place. `feet` in a pose carries it to the figure, which bends the legs. Never move or spin the body alone: the feet slide and it reads as a robot.
- For a walk, lay the footfalls along a path and let the body pass over the standing foot in the middle of each step. Lift the heel of the back foot before its step and land the front foot heel first. Let the pelvis sink only as far as the legs need to reach both feet, turn it with the leading leg and turn the shoulders against it. `walkIn` and `stride` in `starter.ts` are the example, and `turnFeet` turns on the spot with one foot opening and the other closing.
- To fade a character in, draw its depth first with a hidden copy of the mesh and then blend the colour over it, so that its far side and the inside of its clothes never show. Switch both off once it is solid.
- Judge motion on a strip of frames from the front, from behind and from the driving camera, never on one still.

## A character with a rig

A figure that sits, flies, tumbles or crawls has no ground to stand on. [rig.ts](../../src/characters/rig.ts) moves such a figure from its hips. A pose is baked once to a buffer of numbers, `pose` goes to it or a part of the way, `turn` adds to one joint, and `write` hands the result to the bones. `reach` then bends an arm or a leg so that its wrist or ankle gets to a place in the world, and `clearance` says how far the body is above the ground. None of it allocates after it is built.

[The driver](../../src/characters/driver.ts) is the example: an adult in a helmet, red overalls, gloves and boots, 2.1 m tall with his helmet on. He has 6,600 triangles in one draw call. His [poses](../../src/characters/driver-poses.ts) are apart from his looks. `setFace` takes his helmet off and shows his hair, his eyes and his moustache.

## The driver at the wheel

[driver-show.ts](../../src/game/driver-show.ts) seats him in the car. He belongs to the driven car alone: the parked one is empty until the player chooses a track. In the car he is drawn at 87 % of his size, because the car is small next to the people of this world.

- His hands hold the steering wheel, which turns 2.7 times as far as the front wheels.
- A spring leans him against every corner and every push, and his head goes further than his trunk. Gravity pulls him towards the lowest side of a car on its side or its roof.
- A blow throws him towards what the car struck, and he swings 45 % further once a window has gone.
- He sits as far back as in a rally car, so that one sees his helmet and his shoulders through the rear window from the chase camera.

The cabin of the driven car is open. The glass is a tint in the shader of the [shell](../../src/car-parts.ts): it leaves out part of the samples of each pixel, so it shows what is behind it without a pass or a draw call of its own. Without multisampling it is opaque. The seats, the dashboard and the steering wheel are pieces of the shell.

## Colours

The sunset sun is strong and nothing limits the exposure. Write colours darker and less orange than you want them on screen, then check them in the game. `tone` darkens or lightens a whole character.

## Make the next one

1. Copy `pamela.ts` and change the palette, then the rings, hair and clothes. `height` scales the whole body and `scales` changes one part, such as the head.
2. Write a hold pose and look at it in the game. The development server shows a character where she stands with `?photo=<pose>`, and `&view=` takes `body`, `front`, `front-right`, `side`, `back`, `back-left`, `face`, `wide` or `wide-back`. `?photo=2.9` plays the start up to that second, and `?photo=walk&at=.4` shows that part of her walk in.
3. Look at every side. Bend the knees and raise the arms to find skin that comes through the clothes.
4. Stay under 17,000 triangles for the body and three draw calls for the character with its prop and shadow.

Every character is original, never the likeness of a real person. The maintainer decides how each one looks. He wants Pamela attractive and not sexualised.

## Pamela gives the start

[starter.ts](../../src/game/starter.ts) places her from the start point and direction of the track, 3.6 m to the left, on the end of the crossing. The parked car, the camera or the moving car holds her gaze.

| Phase | What she does |
| --- | --- |
| Menu | She is not there. She appears once the player chooses a track |
| The car pulls out | Walks in from the pavement along a curve, fading in over her first steps, and waves the car in with her free hand as she stops. She is at her place by 0.8 of the pull-out |
| 0 to 2.2 s of driving | Raises the jacket, waves it and laughs, dancing from foot to foot with her hips |
| 2.2 to 2.9 s | Stretches up and holds still |
| 3 s | Brings the jacket down on the third beep, and the clock starts. The first two sound at 1 and 2 s |
| After | Jumps, turning in the air, and waves goodbye. She keeps facing the car with small steps |

The start pose depends only on the time of the drive, so it matches the clock at any frame rate and stops when the game pauses. `signalAt` in the [drive](../../src/game/course.ts) is what starts the clock. She only shows it. The signal does not hold the car: the maintainer chose to leave the player free to go early. She is not drawn or updated beyond 150 m from the camera.
