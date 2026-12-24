# Driving Track 1

Run `npm run game:dev` and open the URL printed by Vite in a desktop browser with WebGL 2. The loading screen stays visible while the map is read and the first view of the hatch is prepared. The camera circles the parked hatch before the menu opens at the top. Click the driving view during the intro to finish the remaining camera movement within one second. The [game serving guide](game-serving.md) covers the separate game build and map cache.

Choose **Calentar** to practice or **Competir** to race. Select **track 1** to start the *Magical Sound Shower* cover as the hatch pulls out of the bay. The car stops just behind the start crossing. The route crosses the Nacedero bridge, follows one of the two branches at Mártires and finishes by the Palace.

| Input | Action |
| --- | --- |
| **W** or **↑** | Accelerate |
| **S** or **↓** | Brake |
| **Space** | Pull the handbrake. Steer while holding it to bring the rear around, then release to regain grip. |
| **A** / **D** or **←** / **→** | Steer left or right. Follow either branch at Mártires and steer through each turn. |
| Hold left mouse, move and release | Grab the shifter and disengage the clutch, then select the indicated gear on release. |
| **Escape** | Return to the mode menu from selection or driving |

The drive starts in neutral, shown as **N**. Hold the left mouse button anywhere on the driving view to grab the lever and disengage the clutch. Use a short movement along the H pattern. The knob snaps into the indicated gear once you move past halfway along a slot. Release to engage it, or release on the crossbar to select neutral.

For **2 → 3**, sweep up and slightly right. The middle column catches the lever as you cross neutral, even on a diagonal. A straight upward pull goes from second to first. For **4 → 5**, sweep up and right into the outer column. Mouse travel stays the same at every window size.

```text
1   3   5
│   │   │
├───┼───┤
│   │   │
2   4   R
```

Brake to a stop before changing direction. Select **R** in the bottom-right slot and use **W** or **↑** to back up. Use **S** or **↓** to brake before selecting a forward gear.

The outer tachometer follows engine RPM and the inner speedometer shows kilometres per hour. As the clutch engages, the revs follow wheel speed through the selected ratio. At low revs under load, the engine shudders and loses pull. Shift down to bring the revs back up. The tuned hatch can reach 220 km/h in fifth on a long straight.

Throttle can rev the engine without driving the wheels while in neutral or while you hold the shifter open. Sustained rev limiter use in either state can damage the engine, as can downshifts that force it above its safe speed. The engine can die with a soft puff of black smoke or with a bang and long flames from both pipes. It can also survive on three cylinders, with half the power and 110 km/h at most, or on two, with a fifth of the power and 44 km/h. It can also seize and lock the front wheels: the car skids, smokes and leaves two black lines, and it barely steers. Hold the clutch or select neutral to free the wheels. The bonnet can also burst open and throw pistons, rods, the carburettor, the air filter and other parts over the roof, with steam and oil. A blown head gasket pours white smoke from the pipes while the engine fades away over several seconds. A burst radiator shoots a column of steam from the nose, and the engine stops shortly after. A thrown rod leaves oil on the road and on the rear tyres, so steer gently for the next few seconds. The exhaust can also fall and drag along the road behind the car in a fan of sparks, and an engine that still runs then sounds louder. The engine can catch fire too: flames rise from the bonnet and the front wheels, black smoke trails behind and the nose turns black. Violent failures can end in a film-style explosion: a fireball bursts under the car and throws it into the air, the bonnet flies off, and the car lands blackened and burning. An explosion under the bonnet can throw it high into the air and fold both front wheels outward, so the car scrapes to a halt and hardly steers. The engine itself can also shoot out of the car in flames and crash onto the road behind you. Burning fuel can leave two lines of fire behind the rear tyres. The drivetrain can lock and throw the car sideways across the road. Fire can also creep back to the fuel tank, which explodes a moment later, kicks the tail up and throws the rear bumper at the camera. A limping engine stumbles, smokes and pops, and abusing it again brings another failure. A more violent cause leads to a more violent failure. The most extreme ones come from engaging any gear that forces the engine past twice its maximum revs. If the engine fails, steer and brake while the car coasts, or return to the menu and select the track again.

The two exhaust pipes show what the engine is doing. They give off a light haze at idle, a dark puff when you open the throttle at low revs and black smoke while the engine lugs. They spit flames on the rev limiter, on a hard upshift and when you lift off at high revs. A downshift that over-revs the engine makes them fire almost continuously. A damaged engine trails blue-grey oil smoke that thickens as the damage grows.

The camera pulls back as the car builds speed. When the engine fails, the camera reacts too: it leans in, jumps back or tilts, and it moves further for a more violent failure. Every explosion goes off with a deep, rolling boom and a hard shake. It stays calm when your system asks for reduced motion. The suspension follows the terrain and the car can leave the ground over a crest. With a gear engaged, transmission and wheel inertia slow the rise in RPM in the air. The engine note follows throttle and RPM. The tyres scrub and leave fading rubber traces when they slip against the ground. The car follows your steering, including beyond the road edge.

Both modes measure elapsed time between forward passes across the start and finish crossings. Pass any marked checkpoints in order. After the run, choose **Menu** to return to the parked hatch.
