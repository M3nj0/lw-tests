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
- Distances in a pose and in a character file are in the metres it is drawn in. `height` scales all of them, and `figure.scale` and `sized` do the same for what surrounds the character: its prop, shadow, eye height and photo views. Pamela is 1.9 m so that the roof of the car, which is drawn large, reaches her shoulder as a real hatchback would.
- Judge motion on a strip of frames from the front, from behind and from the driving camera, never on one still.

## Colours

The sunset sun is strong and nothing limits the exposure. Write colours darker and less orange than you want them on screen, then check them in the game. `tone` darkens or lightens a whole character.

## Make the next one

1. Copy `pamela.ts` and change the palette, then the rings, hair and clothes. `height` scales the whole body and `scales` changes one part, such as the head.
2. Write a hold pose and look at it in the game. The development server shows a character where she stands with `?photo=<pose>`, and `&view=` takes `body`, `front`, `front-right`, `side`, `back`, `back-left` or `face`. `?photo=2.9` shows that second of the start.
3. Look at every side. Bend the knees and raise the arms to find skin that comes through the clothes.
4. Stay under 17,000 triangles for the body and three draw calls for the character with its prop and shadow.

Every character is original, never the likeness of a real person. The maintainer decides how each one looks. He wants Pamela attractive and not sexualised.

## Pamela gives the start

[starter.ts](../../src/game/starter.ts) places her from the start point and direction of the track, 3.6 m to the left, on the end of the crossing. The parked car, the camera or the moving car holds her gaze.

| Phase | What she does |
| --- | --- |
| Menu | She is not there. She appears once the player chooses a track |
| The car pulls out | Waves it in with her free hand |
| 0 to 2.2 s of driving | Raises the jacket, waves it and laughs, dancing from foot to foot with her hips |
| 2.2 to 2.9 s | Stretches up and holds still |
| 3 s | Brings the jacket down, a beep sounds and the clock starts |
| After | Jumps, turns after the car and waves goodbye |

The start pose depends only on the time of the drive, so it matches the clock at any frame rate and stops when the game pauses. `signalAt` in the [drive](../../src/game/course.ts) is what starts the clock. She only shows it. The signal does not hold the car: the maintainer chose to leave the player free to go early. She is not drawn or updated beyond 150 m from the camera.
