# Racing in Boadilla

On the first visit, enter a nickname of up to 16 characters and a plate of up to 10 on the driver's license. The plate accepts spaces, punctuation and emoji. It stays on all three cars in their parking bays, during the race and on the way home. The browser keeps one profile and separate records for each track in local storage. Clearing site data clears those records. If storage is unavailable, the profile lasts for this session.

Run `npm run game:dev` and open the URL printed by Vite in a desktop browser with WebGL 2. The loading screen stays visible while the map is read and the first view of the hatch is prepared. The standings and QUICK RACE button appear as soon as the game is ready and you have a license. The camera moves around the last car you chose behind them. The [game serving guide](game-serving.md) covers the separate game build and map cache.

Choose **Track 1** or **Track 2** below **QUICK RACE** to browse the standings for that circuit. Returning from a race brings up its standings. The standings change every ten seconds. Choose a dot or press the left or right key to switch immediately and restart the interval. Choose **QUICK RACE** to open **Select Track**. Each map shows the full course over local streets and buildings. **Track 1** (Easy) shows 2.29 km for the shorter way around the island. **Track 2** (Medium) covers 1.48 km. Select either circuit to see the garage. Point to a car or its name to move the camera toward it. Click either to drive, or use the arrow keys and Enter. All cars use the same timing gates and standings.

The **Rally Hatch** sits between the other cars in weight and acceleration. The red **Torino** has longer low gears, stronger brakes and more power at high speed. Its suspension settles sooner over bumps. The green **Mini Cooper** weighs 740 kg, accelerates quickest and turns more sharply at low speeds. Its quicker steering response tapers off between 35 and 75 km/h. Allow about 10% more stopping distance than in the Rally Hatch. The Mini jumps about 20% higher over the same test hump at 120 km/h. The chosen car pulls out of its own space as the *Magical Sound Shower* cover starts. The other cars stay parked. Your car stops just behind the start crossing. Pamela stands at its left end. She raises her jacket, waves it and brings it down. Two short beeps count in, and the third, long one sounds as the jacket comes down and the clock starts. Track 1 crosses the Nacedero bridge, allows either direction around the Mártires roundabout and finishes on the painted pedestrian crossing by the Palace. Track 2 takes the tighter streets through the old town and finishes at the crossing on Calle de los Mártires.

| Input | Action |
| --- | --- |
| **W** or **↑** | Accelerate |
| **S** or **↓** | Brake |
| **Space** | Pull the handbrake. Steer while holding it to bring the rear around, then release to regain grip. |
| **A** / **D** or **←** / **→** | Steer left or right. Follow either branch at Mártires and steer through each turn. |
| Hold left mouse, move and release | Grab the shifter and disengage the clutch, then select the indicated gear on release. |
| **Escape** | Return from car selection to track selection, or from track selection or driving to the main menu |

The drive starts in neutral, shown as **N**. Hold the left mouse button anywhere on the driving view to grab the lever and disengage the clutch. Use a short movement along the H pattern. The engaged gear is mint. Gold marks the next selection and coral warns of a dangerous or blocked shift. The knob snaps into the indicated gear once you move a little past halfway along a slot. Release to engage it, or release before that point to select neutral.

When you change between forward gears the lever gives way to a short rating. From best to worst the grades are **Perfect**, **Excellent**, **Great**, **Good**, **Good Enough!**, **Poor** and **Horrible**. Grabbing the lever again clears the rating. If a bad shift blows the engine, a still image of a broken piston appears briefly on its own at the lever.

In the Rally Hatch, grab the lever just before the 7,700 rpm cut and select the next gear. The window opens at 7,100 rpm in first, 7,400 in second, 7,550 in third and 7,625 in fourth. The game checks the revs when you grab the lever and takes road speed into account. Revving with the clutch open cannot improve the grade. Riding the limiter or skipping gears lowers it. On a downshift aim for 4,200 to 5,600 rpm in the new gear at release.

In the Mini Cooper the shift lamp comes on at 7,050 rpm. The window for a perfect upshift opens at 7,380, 7,630, 7,790 and 7,870 rpm in the first four gears. The limiter cuts power at 8,000 rpm. Aim for 4,550 to 5,900 rpm when you downshift.

In the Torino the shift lamp comes on at 5,900 rpm. Grab the lever just before the 6,500 rpm cut. Aim for 3,900 to 5,450 rpm when you downshift.

Lift off the throttle below 29 km/h and the car rolls to a stop sooner, because its rolling resistance grows as it slows down. In neutral this also happens while you rev the engine.

To start over in development, choose **Lab → Car → Forget this user**. Confirm to erase this license and its marks on all tracks, then return to registration. Cancel to keep them.

In the development build, open **Lab** and choose **Options** in the Car section to adjust sound levels or gearbox sensitivity. Higher sensitivity takes less mouse movement to change gears. Closing Options restores the screen that was open beforehand, including the initial start buttons, or returns focus to the driving view during a race.

For **2 → 3**, sweep up and slightly right. The middle column catches the lever as you cross neutral, even on a diagonal. A straight upward pull goes from second to first. For **4 → 5**, sweep up and right into the outer column. Mouse travel stays the same at every window size.

```text
1   3   5
│   │   │
├───┼───┤
│   │   │
2   4   R
```

Brake to a stop before changing direction. Select **R** in the bottom-right slot and use **W** or **↑** to back up. Use **S** or **↓** to brake before selecting a forward gear.

The outer tachometer follows engine RPM and the inner speedometer shows kilometres per hour. As the clutch engages, the revs follow wheel speed through the selected ratio. Build revs in neutral or with the clutch open before you select a gear to launch harder. At low revs under load, the engine shudders and loses pull. Shift down to bring the revs back up. On a long straight the Mini Cooper reaches 180 km/h, the Rally Hatch reaches 220 km/h in fifth and the Torino reaches 300 km/h.

Throttle can rev the engine without driving the wheels while in neutral or while you hold the shifter open. Sustained rev limiter use in either state can damage the engine, as can downshifts that force it above its safe speed. See [when the engine blows](#when-the-engine-blows).

## Starting and racing

The clutch and left mouse button move together, as do the accelerator and W. Both hints appear when the car leaves the bay. They stay until it is in position and you have pressed a key. Pressing a key on the way out counts.

The countdown starts during the pullout. The last three seconds follow Pamela's jacket. Once the car reaches the grid you can engage first and go at any time. Crossing the line before the jacket drops ends the run with **FALSE START** and returns you to the menu after the results. A legal run starts on the long beep.

Follow the white course outline at the top right. It turns around your car. A gold arrow warns of a major turn below the clocks. If you cross a checkpoint at the same time, the arrow follows **CHECKPOINT** while the turn is still ahead. On Track 1 a single left arrow on the approach to the roundabout indicates the exit. Either direction around the island counts. The frame rate stays above the map.

**Time** counts down to the next checkpoint or the finish, rounding the display up to whole seconds. **LAP** shows elapsed time beside it. Track 1 starts with 24 seconds. The four checkpoints add 13, 16, 13 and 13 seconds in order, for a total of 79 seconds. Track 2 starts with 18 seconds. The checkpoints at 300, 595, 865 and 1,180 m add 16, 8, 12 and 14 seconds, for a total of 68 seconds. Unused time carries forward. A fast sector gives you more time to complete the next one. Cross each one in order. A yellow band 40 cm wide lights up the road at the next checkpoint. Its centre marks the timed crossing. It follows the road surface and switches to the next crossing as you pass. A gold **CHECKPOINT** flashes below the clocks at each crossing. Running out of time ends the run.

**OFF TRACK** appears after two continuous seconds with the entire car off the road. Distance is the gap between the nearest part of the car and the road edge. The distance limit is 2 m on the inside of a bend and 5 m on the outside or along a straight. You have two consecutive seconds beyond that distance to correct your line. Moving back within the limit resets this grace period immediately, even while still off the road. More than ten consecutive seconds entirely off the inside edge also triggers a return. Touching the road clears the warning and all timers. The paved part of the roundabout is open in both directions.

When either driving limit expires, the game places the car up to 10 m back on the road, facing forward at the same speed. You have control immediately. The car blinks four times while protected from collisions for 1.5 seconds. With reduced motion the car stays visible. The clock keeps running, checkpoints still count and the car keeps its damage.

After finishing Track 2 the car follows the west side of the Palace roundabout to join the return route. On both tracks the car drives back across the bridge, crosses the start and reverses into its original space. The automatic driver selects a gear for the current speed, shifts into reverse for parking and idles in neutral in the bay. Pamela stays at the start and watches the car return. The full-screen results count up to the final time, cumulative checkpoint times, top speed and distance. Each value settles with a click. With reduced motion enabled the numbers appear immediately. During a rollover, the clock keeps running while the car tumbles. If it lands on all four wheels with the driver aboard and the car still drivable, you can carry on. If it comes to rest on its roof or side, the run ends. After a wreck, a blown engine, a false start or a timeout, the game returns to the menu ten seconds after the results appear. While the blown-engine report is on screen, you can still steer, brake, pull the handbrake and use the clutch as the car coasts. The engine stays off and the result is final. Press Escape to return sooner.

### Points and standings

Only a completed manual race updates your records. A ghost can race alongside you. If the Lab driver takes the wheel, the game still shows the tally and the daily standings but keeps your personal records unchanged. Once the clocks settle, one award appears at a time above the gold running score. Each item settles below the total so you can read the entire breakdown together. After a short pause, the breakdown gives way to the tables where your position changed. They appear in pairs during the return drive. Your row moves from the previous position to the new rank before the next pair appears. If all your positions stayed the same, you see **Best Time Today** and **Top Score Today**. The menu replays improved ranks when you return.

| Action | Points |
| --- | ---: |
| Perfect, Excellent, Great, Good or Good Enough! | +200, +140, +100, +65 or +25 |
| Poor or Horrible shift | −40 or −100 |
| Sector without a collision or a trip off the road | +100 |
| Whole second remaining on the clock at the finish | +1 |
| Each continuous OFF TRACK warning or recovery, counted once | −250 |
| Finish with zero engine damage, four working cylinders and an intact radiator | +100 |
| Bodywork remaining after dents, crush, damaged glass, lights and loose or missing panels | 0 to +300 |
| Slide across the finish with the handbrake on | +350 |
| Stay on the road throughout | ×2 |

Brief trips that end before the warning keep your clean run. Deductions can take driving points down to zero. Spare time, an intact engine, bodywork and a drift finish are added afterwards. A handbrake slide continues briefly beyond the line while the timer stays frozen. The automatic driver takes over from the moving car.

**Best Time Ever** keeps the fastest finish to the millisecond. **Top Players** keeps the highest single-race score. A first mark appears at the foot of the table before the row climbs. The menu shows your name on tables where you have a mark, including a zero score. Only an improved mark can move you up. The ten opponents use names from the [Rally Finland 2024 entry list](https://juwra.com/finland_2024_entries.html) with fictional plates, times and points.

Each track keeps its own records in this browser. The daily time and score reset on the local calendar day. The other tables keep the fastest clean run, fastest run without contact, longest streak of perfect shifts, least time left at the line, highest finish and handbrake drift finish speeds, smallest difference between successive finishes, largest gain on a personal time record and fastest three-finish average. Sector tables compare each split with the previous crossing, including the final stretch. Each circuit starts with ten synthetic marks on every table. Existing personal records set the difficulty for this browser once per track. The best rival trails a saved lap by 0.100 seconds and a positive score by one point. Categories without a usable record have starter targets. Small integer records can leave ties at zero. New categories use only finishes recorded since they were added.

## Driving effects

The two exhaust pipes show what the engine is doing. They give off a light haze at idle, a dark puff when you open the throttle at low revs and black smoke while the engine lugs. They spit flames on the rev limiter, on a hard upshift and when you lift off at high revs. A downshift that over-revs the engine makes them fire almost continuously. A damaged engine trails blue-grey oil smoke that thickens as the damage grows.

### When the engine blows

How bad it gets depends on what you did to the engine. A long stay on the rev limiter gives one or two mild failures. A downshift that forces the revs too high gives worse ones, and speed adds to it. Engaging any gear that forces the engine past twice its maximum revs, such as first gear above 127 km/h or second above 191 km/h, always brings at least one of the rare failures. The faster you go, the more of them you get: one or two just past that point, about four at 180 km/h into first gear, and all six from 210 km/h.

- **Puff.** Three balls of black smoke and silence.
- **Limping.** The engine survives on three cylinders, with half the power and 110 km/h at most, or on two, with a fifth of the power and 44 km/h. More abuse brings another failure.
- **Backfire.** A bang and long flames from both pipes.
- **Head gasket.** White smoke pours from the pipes while the power fades over several seconds.
- **Burst radiator.** A column of steam shoots from the nose, and the engine stops shortly after.
- **Open bonnet.** The bonnet bursts open and throws pistons, rods, the carburettor, the air filter and other parts over the roof, with steam and oil.
- **Seizure.** The front wheels lock, and the car skids and barely steers. Hold the clutch or select neutral to free the wheels.
- **Thrown rod.** Oil covers the road and the rear tyres. Steer gently for the next few seconds.
- **Dragging exhaust.** The pipes scrape along the road in a fan of sparks. It always comes with another failure.
- **Engine fire.** Flames rise from the bonnet and the front wheels, black smoke trails behind and the nose turns black.
- **Film-style explosion (rare).** A fireball bursts under the car and throws it into the air.
- **Flying bonnet (rare).** An explosion throws the bonnet high into the air and folds both front wheels outward. The car scrapes to a halt and hardly steers.
- **Ejected engine (rare).** The engine shoots out of the car in flames and crashes onto the road behind you.
- **Fire trails (rare).** Two lines of fire follow the rear tyres.
- **Broadside (rare).** The drivetrain locks and throws the car sideways across the road.
- **Tank blast (rare).** Fire creeps back to the fuel tank. It explodes a moment later, kicks the tail up and throws the rear bumper at the camera.

Some failures react to each other, and then you see something that neither does alone:

- **Oil fire.** The spilled oil catches fire behind the car, and the flames chase you along your own trail.
- **Machine gun.** A limping engine with a loose exhaust fires a volley of shots every time you lift off the throttle.
- **Smoke rings.** The backfire blows white rings out of the pipes, and the camera flies through them.
- **Pressure cooker.** The bonnet rattles and hisses until the steam blows it open.
- **Fuse (rare).** The tank leaks a line of fuel, and the flame races up the road until it reaches the car.
- **Torch.** The wind blows the engine fire over the roof in one long flame, until the burning bonnet tears off.
- **Exhaust cannon.** The backfire shoots the loose exhaust off the car, right past the camera.
- **Fire out, or not.** The fire bursts the radiator and the steam puts it out. Sometimes it comes back.
- **Piston shot.** One piston leaves through the bonnet and climbs into the sky. A few seconds later you hear it land.
- **False alarm (rare).** The engine dies with a puff. Two seconds of silence. Then the real failure comes.
- **Return to sender (rare).** The engine shoots up into the sky and comes back down on the roof of the car.

Small touches change from one failure to the next: smoke from the bonnet or in another colour, a late flame, a line of oil, a few lost parts or a burst of sparks.

You can keep racing with a damaged engine while it still runs. When a failure stops it, the time and splits freeze. The engine sequence plays out before **ENGINE BLOWN** appears with the results and the game returns to the menu.

### Leaving the asphalt

Each wheel feels its own ground. The stone of the palace avenue holds a little less than asphalt, and the pavements less again. Gravel lets the tail slide out. Grass has half the grip, slows you down and answers the steering late. Stones, dust and torn turf fly from the wheels, and your tracks stay for the whole run. You can run over a kerb with a tap and a slight rock, and one that you catch at a shallow angle at speed turns the car. With two wheels off the road, the car pulls to that side when you brake or accelerate.

### Hitting things

Buildings, bridge parapets and garden walls are solid. A wall that lies almost along your way scrapes the car and turns it along the wall, and you keep most of your speed. At a steeper angle the car bounces off with its tail swinging. Square on, it stops. From 60 km/h its tail rises off the ground and drops, and above 120 km/h it may stand on its nose, fall on its roof or get stuck in the wall. A new run frees it. For as long as the car rubs it throws sparks, and it leaves its paint on the wall and a scratch along its flank until the next run.

Walls show what hit them. Plaster comes off and shows the brick, harder blows crack it, and from 120 km/h into the wall you break a hole in it and bricks pile up below. Now and then a piece of the cornice comes down after that. The damage stays until the next run.

The parapets of the bridge stop you as well, and lose a piece to a hard blow. One wreck in nine goes over them. Hedges only slow you down: the car ploughs through in a burst of leaves, and the gap stays.

Trees, street lamps, signs and the flagpole are solid as well. Square on, a trunk stops the car like a wall. Off the middle of the nose the car turns round it, and a corner of the car folds back and lets you slip past sideways.

A sign is no match for the car. Nudge it and it quivers, push it and it stays crooked, and from 30 km/h it folds flat or cartwheels away over your roof, with scratches to show for it. Now and then its plate sails on ahead of you, or the pole gets caught under the car and drags along in a shower of sparks. What comes down stays where it lies.

A street lamp is serious. A gentle hit shakes it, and its lantern flickers and rains sparks. Up to 80 km/h it stops you, and stays crooked and dark or blinking. Faster than that you tear it out, and it falls across the road or on your roof. One time in ten the pole wins: it stays, and the lantern comes down on the car. Catch it with a corner and it only throws you aside.

A grown tree never gives way. It shudders, showers you with leaves, and keeps the pale scar where you took its bark off. A crash also brings a branch down beside you, and a wreck now and then a big one on your roof. Young trees lean, and from 50 km/h they snap or come out by the roots. With luck one rides along on your bonnet for a while.

All of it works from the air as well. A flying car can clip the lantern off a lamp, fold a sign with its roof or end against a trunk in the middle of a roll.

The granite bollards on the palace approach are solid at low speed. Below 6 km/h you only nudge them: the car rocks a little and nothing gets a mark. The car stops or bounces off, and an off-centre hit turns it. From 20 km/h the bollard stays crooked, and from 40 km/h you tear it out of the ground. It tumbles away with its shadow below it, bounces off the bollards that still stand, leaves a pit in the paving and stays where it stops, where you can hit it again. Above 120 km/h it sometimes does something rarer. The harder the blow, the louder it cracks, the more the camera shakes and the more dust, chips and paving fly. The car dives into a gentle blow, or heels over away from it, and rocks back on its springs. From about 60 km/h a bollard that comes out from under the nose throws it up, and at 150 km/h the whole car vaults, nose high, for tens of metres. A row of them throws it higher. In the air the pedals and the steering do nothing to your path. It mostly comes down on its wheels and drives on. Slide sideways into a kerb, plough sideways through the grass or take a bollard on a door, and the car rolls over, up to four times. A kerb taken sideways does it most easily. A bollard under a corner of the nose needs a lot more speed, and a square blow near top speed can throw the car end over end. It may land on its wheels and drive on, and now and then it rolls once in the air and does just that. Bodywork that slides along the road screeches and throws sparks, and the camera backs off to show the flight. A roll can end on the roof or side, or the car can rock back onto its wheels. A destructive impact ends the run. Any harder contact scrapes the paint off your car at the spot where it happened, and so does the road when the car slides on its side or its roof, and the marks stay until the next drive.

From about 20 km/h a blow also bends the car. A pole leaves a groove, and a wreck folds up the whole nose or tail. A car that rolled keeps a flattened roof. The dents add up until the next drive.

Lamps crack, go dark or hang from their wire. Windows crack from where the blow came, and burst into small lumps of glass. A violent hit on the side bursts that side at once, and a car that rolls loses its windows one by one. A scrape cracks a lens at most.

Bumpers, bonnet, tailgate, doors, mirrors, spoiler, grille, plate and exhaust can come loose. They drag, flap and swing for a while, and then fall off and stay on the road.

A solid blow can hurt a wheel too. The wing can press on the tyre, which smokes and howls until it rubs itself free or bursts. A flat tyre goes to pieces and leaves the rim, a bent wheel wobbles, and a bent steering pulls to one side. The worst crashes can tear a wheel off. The car still drives after any of them, only worse, and you can hold it with the steering.

A crash after which your car will not race on plays like a stunt in a film. The action drops into slow motion at the blow, the sound sinks with it, and both come back within two seconds. The camera cuts to other angles: beside the car, low in front of it, from the wall or the tree, from above, at the wheels or slowly round the wreck. Then it travels back behind the car. A conclusive wreck stops the clock at impact. A rollover can still resolve on the tyres. All of it stays off when your system asks for reduced motion.

A wreck has a last word. A wheel in the air spins until it stops. A hubcap rolls away, circles and rings flat on the road. Hot metal ticks and steams, the horn sticks until the battery dies, or the lights flicker and go out. A door drops open, one more part falls off after a pause, or something runs out under the car. Several of them can follow each other.

Some wrecks burn. A small fire under the bonnet grows, or fuel runs out behind the car until a spark sends the flames back to the tank. Then it goes up: a ball of fire, a boom, the car in the air, and its doors, its bonnet, its seats and a wheel all over the road. Once in a while the crash does that at once, or the car explodes again just when the fire seems to be over. What is left is a black shell that smokes for the rest of the run, and it does not drive again.

And now and then a wreck puts on a show. The car stays wrapped round a tree, which cracks and comes down across it. The wall over the hole buries its nose. It turns on its roof like a top, or stands on its nose, rocks and falls over. Or it sits there as if nothing had happened, until all four wheels fold out and the bumpers drop off.

A hard frontal crash can burst the radiator. Steam pours out, the engine dies a few seconds later and the car rolls to a stop. Press Escape to leave.

The camera pulls back and rises as the car builds speed, and sinks back to its place behind the car as you slow down. When the engine fails, the camera reacts too: it leans in, jumps back or tilts, and it moves further for a more violent failure. Every explosion goes off with a deep, rolling boom and a hard shake. It stays calm when your system asks for reduced motion. The suspension follows the terrain and the car can leave the ground over a crest. With a gear engaged, transmission and wheel inertia slow the rise in RPM in the air. The engine note follows throttle and RPM. The tyres scrub and leave fading rubber traces when they slip against the ground. The car follows your steering, including beyond the road edge.
