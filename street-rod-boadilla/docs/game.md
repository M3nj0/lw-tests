# Driving Track 1

Run `npm run game:dev` and open the URL printed by Vite in a desktop browser with WebGL 2. The loading screen stays visible while the map is read and the first view of the hatch is prepared. The camera circles the parked hatch before the menu opens at the top. Click the driving view during the intro to finish the remaining camera movement within one second. The [game serving guide](game-serving.md) covers the separate game build and map cache.

Choose **Calentar** to practice or **Competir** to race. Select **track 1** to start the *Magical Sound Shower* cover as the hatch pulls out of the bay. The car stops just behind the start crossing. The route crosses the Nacedero bridge, follows one of the two branches at Mártires and finishes by the Palace.

| Input | Action |
| --- | --- |
| **W** or **↑** | Accelerate |
| **S** or **↓** | Brake |
| **Space** | Pull the handbrake. Steer while holding it to bring the rear around, then release to regain grip. |
| **A** / **D** or **←** / **→** | Steer left or right. Follow either branch at Mártires and steer through each turn. |
| Hold left mouse, pick up the knob, move and release | Open the shifter and clutch, then engage the indicated gear on release. |
| **Escape** | Return to the mode menu from selection or driving |

The playable drive starts in neutral, shown as **N** in the shifter. Hold the left mouse button anywhere on the driving view to open the selector and disengage the clutch. Move onto the knob to pick it up, then move it to the desired gear. The knob follows the pointer along the H guide, with room for small deviations. Release to engage the indicated gear. The crossbar selects neutral. Releasing before pickup or outside a gear or neutral keeps the current gear.

```text
1   3   5
│   │   │
├───┼───┤
│   │   │
2   4   R
```

Brake to a stop before changing direction. Select **R** in the bottom-right slot and use **W** or **↑** to back up. Use **S** or **↓** to brake before selecting a forward gear.

The outer tachometer follows engine RPM and the inner speedometer shows kilometres per hour. As the clutch engages, the revs follow wheel speed through the selected ratio. At low revs under load, the engine shudders and loses pull. Shift down to bring the revs back up. The tuned hatch can reach 220 km/h in fifth on a long straight.

Throttle can rev the engine without driving the wheels while in neutral or while you hold the shifter open. Sustained rev limiter use in either state can damage the engine, as can downshifts that force it above its safe speed. If the engine fails, steer and brake while the car coasts, or return to the menu and select the track again.

The camera pulls back as the car builds speed. The suspension follows the terrain and the car can leave the ground over a crest. With a gear engaged, transmission and wheel inertia slow the rise in RPM in the air. The engine note follows throttle and RPM. The tyres scrub and leave fading rubber traces when they slip against the ground. The car follows your steering, including beyond the road edge.

Both modes measure elapsed time between forward passes across the start and finish crossings. Pass any marked checkpoints in order. After the run, choose **Menu** to return to the parked hatch.
