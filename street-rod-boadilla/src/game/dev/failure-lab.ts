import './failure-lab.css'
import { combos, combosIn } from '../combos.ts'
import { extras, extrasIn } from '../extras.ts'
import type { Drive, Gear } from '../course.ts'
import { kinds, tiers, zones, type Contact, type Kind, type Outcome, type Side } from '../collision.ts'
import { aiModels, type AiModel } from './ai-driver.ts'
import { postKinds, stageSpeeds, wallAngles, wallSpeeds, type PostKind } from './crash-stage.ts'
import { surfaces, type SurfaceId } from '../surfaces.ts'
import { lamps, panes, parts } from '../damage.ts'
import { harmOutcomes } from '../damage-outcomes.ts'
import { angleIds, type AngleId } from '../crash-shots.ts'
import { slowest } from '../crash-director.ts'
import { driverBit, driverEvents, driverEventsIn, type DriverEventId } from '../driver-events.ts'
import { endingBit, endings, endingsIn, type Rest } from '../endings.ts'
import { crashCombos, type CrashComboId } from '../crash-combos.ts'
import { crashTouches, type CrashTouchId } from '../crash-touches.ts'
import { stunts, type Stunt } from '../chassis.ts'
import { catalogue, drawFailure, failureTier, outcomesIn } from '../failure.ts'

export type WallKind = 'wall' | 'parapet' | 'hedge'

export type LabHost = {
  drive(): Drive
  driving(): boolean
  blow(mask: number, severity: number, combos?: number, extras?: number): void
  arm(mask: number): void
  place(kmh: number, gear: Gear): void
  repair(): void
  repairBody(): void
  harm(mask: number, zone: Side): void // do an outcome of the damage catalogue to the car, without a crash
  boom(strength: number): void
  visitBollards(): void
  visitSurface(id: SurfaceId): void
  visitKerb(angle: number): void // degrees between the car and the kerb
  visitPost(kind: PostKind): void
  impact(zone: Side, kmh: number, plan?: number, kind?: PostKind): void // plant something and drive into it. `plan` forces its outcome
  vault(kmh: number): void // plant six bollards in a row and drive through them
  crashCombo(id: CrashComboId): void // stage everything that it needs, and force it
  crashTouch(id: CrashTouchId): void
  stunt(id: Stunt): void // hit a bollard and do this in the air
  tripKerb(kmh: number): void
  visitWall(kind: WallKind): void
  hitWall(kind: WallKind, angle: number, kmh: number, plan?: number): void // drive into the nearest one at an angle. `plan` forces its outcome
  rightCar(): void
  freeCar(): void
  showColliders(on: boolean): void
  direct(on: boolean): void // whether a destructive crash gets its slow motion
  wreckHere(rest: Rest, plan: number): void // lay the car down as a wreck. `plan` forces its endings, 0 draws them
  replay(angle: AngleId): boolean // play the last crash again and open with this angle. False when there was none
  angle(): string | undefined // on the screen now
  slowTo(share: number): void // of the normal speed, at the impact
  hideDriver(on: boolean): void
  seatDriver(): void // put him back at the wheel
  openOptions(): void
  forgetUser(): void
  aiDrive(on: boolean): void // the trained driver takes the wheel, or gives it back
  aiModel(name: AiModel): void // which trained driver that is, also in the ghost
  ghost(on: boolean): void // a second car with the trained driver, from the next start on
  aiFinish(): string | undefined // the time of its last finish
  stats(): { particles: number; debris: number; calls: number }
}

const presets = [['Limiter abuse', .1], ['140 into 2nd', .45], ['130 into 1st', .77], ['180 into 1st', .92], ['220 into 1st', 1]] as const

const aiNames: Record<AiModel, string> = { robust: 'robust, recovers', clean: 'clean, mostly on the road', fast: 'fast, one line' }

const stuntNames: Record<Stunt, string> = { barrel: 'Barrel roll', flip: 'End over end', corkscrew: 'Corkscrew', side: 'Rest on its side', roof: 'Rest on its roof', hero: 'Hero landing', teeter: 'Balance on its side' }

const rares = (kinds.bollard.outcomes as readonly Outcome[]).filter(({ rare }) => rare), wallRares = (kinds.wall.outcomes as readonly Outcome[]).filter(({ rare }) => rare)

const postNames: Record<PostKind, string> = { bollard: 'bollard', sign: 'sign', lamppost: 'lamppost', tallLamp: 'roundabout light', tree: 'big tree', youngTree: 'young tree' }
const postRares = postKinds.slice(1).flatMap(kind => (kinds[kind].outcomes as readonly Outcome[]).filter(({ rare }) => rare).map(({ id, bit }) => ({ kind, id, bit })))

const driverNames: Record<DriverEventId, string> = {
  throwAhead: 'driver thrown ahead', throwSide: 'driver thrown sideways', daze: 'driver dazed', staySitting: 'driver stays sitting', getUp: 'driver gets up',
  stepOut: 'driver steps out', climbOut: 'driver climbs out of the window', crawlOut: 'driver crawls out', tailgateOut: 'driver leaves by the tailgate',
  handsOnHelmet: 'hands on his helmet', kick: 'kicks the car', sitOnKerb: 'shrugs and sits on the kerb', throwHelmet: 'throws his helmet', wave: 'waves that all is well',
  runClear: 'driver runs from the fire', walkAway: 'driver walks away', backForHelmet: 'driver goes back for his helmet', caughtByBlast: 'driver caught by the blast',
}

const comboNames: Record<CrashComboId, string> = {
  bowling: 'bowling', dominoes: 'dominoes', pinball: 'pinball', runaway: 'runaway wheel', encore: 'encore',
  boomerang: 'boomerang', christmasTree: 'christmas tree', convertible: 'convertible', chainReaction: 'chain reaction', lastStraw: 'last straw', softLanding: 'soft landing', buriedTwice: 'buried twice',
}

const touchNames: Record<CrashTouchId, string> = {
  plate: 'fluttering plate', wiper: 'wiper', birds: 'birds', alarm: 'alarm', nut: 'wheel nut', trickle: 'trickling wall',
}

const rests: readonly Rest[] = ['roof', 'side', 'wheels', 'embedded']

const vault = kinds.parapet.outcomes.find(({ id }) => id === 'vault')!.bit

function describe({ kind, zone, band, tier, closing, incidence, outcome }: Contact) {
  const { id } = (kinds[kind] as Kind).outcomes.find(({ bit }) => bit === outcome)!
  return `${kind} · ${zone}, ${band} · ${(closing * 3.6).toFixed(0)} km/h ${tier} · incidence ${incidence.toFixed(2)} · ${id}`
}

// Everything that is broken, in a line or two.
function ailments({ harm }: Drive) {
  const list = [
    ...lamps.flatMap((name, i) => harm.lamps[i] === 'whole' ? [] : `${name} ${harm.lamps[i]}`),
    ...panes.flatMap((name, i) => harm.panes[i].burst ? `${name} burst` : harm.panes[i].crack ? `${name} cracked` : []),
    ...parts.flatMap(id => harm.parts[id].state === 'fixed' ? [] : `${id} ${harm.parts[id].state}`),
    ...harm.limbs.flatMap(({ jam, flat, rim, bent, lost }, i) => {
      const states = lost ? ['lost'] : [jam && `jammed ${jam.toFixed(0)} s`, rim ? 'on its rim' : flat && 'flat', bent && 'bent'].filter(Boolean)
      return states.length ? `${['front left', 'front right', 'rear left', 'rear right'][i]} wheel ${states.join(', ')}` : []
    }),
    ...harm.bias ? [`steering off ${(harm.bias * 100).toFixed(0)}%`] : [],
    ...harm.steaming ? [harm.dead ? 'engine dead' : `engine stops in ${(harm.life - harm.steaming).toFixed(0)} s`] : [],
  ]
  return list.length ? `\n${list.join(' · ')}` : ''
}

// Development only. The client loads it behind import.meta.env.DEV.
export function mountFailureLab(root: HTMLElement, signal: AbortSignal, host: LabHost) {
  const lab = document.createElement('aside')
  lab.className = 'srb-failure-lab'
  const section = (name: string, content: string, note = '') => `
      <details><summary>${name}${note}</summary><div class="srb-failure-lab-section">${content}
      </div></details>`
  lab.innerHTML = `
    <button type="button" class="srb-failure-lab-toggle" aria-expanded="false" title="F2">Lab</button>
    <div class="srb-failure-lab-panel" hidden>${section('Outcomes', `
        <div class="srb-failure-lab-outcomes">${catalogue.map(({ id, bit, rare }) => `
          <label><input type="checkbox" value="${bit}"> ${id}${rare ? ' <em>rare</em>' : ''}</label>`).join('')}
        </div>
        <label class="srb-failure-lab-severity">Severity
          <input type="range" min="0" max="1" step="0.01" value="0.45"></label>
        <button type="button" data-lab="blow">Blow selected</button>
        <button type="button" data-lab="random">Blow random at severity</button>
        <button type="button" data-lab="works">The works</button>
        <button type="button" data-lab="arm">Arm selected for next failure</button>`, ' <span></span>')}${section('Combos', `
        <div class="srb-failure-lab-buttons">${combos.map(({ id, index }) => `
          <button type="button" data-lab="combo" data-combo="${index}">${id}</button>`).join('')}
        </div>`)}${section('Extras', `
        <div class="srb-failure-lab-buttons">${extras.map(({ id, index }) => `
          <button type="button" data-lab="extra" data-extra="${index}">${id}</button>`).join('')}
        </div>`)}${section('Gear mistakes', `
        <div class="srb-failure-lab-buttons">${presets.map(([name, severity]) => `
          <button type="button" data-lab="preset" data-severity="${severity}">${name}</button>`).join('')}
        </div>`)}${section('Boom', `
        <div class="srb-failure-lab-buttons">${[.5, 1, 1.5, 2].map(strength => `
          <button type="button" data-lab="boom" data-strength="${strength}">${strength}</button>`).join('')}
        </div>`)}${section('Crashes', `
        <button type="button" data-lab="bollards">Go to the bollards</button>
        <div class="srb-failure-lab-buttons">${surfaces.slice(1).map(({ id }) => `
          <button type="button" data-lab="surface" data-surface="${id}">Go to ${id}</button>`).join('')}
          <button type="button" data-lab="kerb" data-angle="70">Face a kerb</button>
          <button type="button" data-lab="kerb" data-angle="15">Kerb at 15°</button>
        </div>
        <div class="srb-failure-lab-buttons">${postKinds.slice(1).map(kind => `
          <button type="button" data-lab="post" data-kind="${kind}">Go to a ${postNames[kind]}</button>`).join('')}
        </div>
        <label>Hit a <select data-post>${postKinds.map(kind => `<option value="${kind}">${postNames[kind]}</option>`).join('')}</select></label>
        <div class="srb-failure-lab-crashes"><span></span>${tiers.map(tier => `<span>${tier}</span>`).join('')}${zones.map(zone => `
          <span>${zone}</span>${tiers.map(tier => `<button type="button" data-lab="impact" data-zone="${zone}" data-kmh="${stageSpeeds[tier]}"
            title="${zone}, ${tier}">${stageSpeeds[tier]}</button>`).join('')}`).join('')}
        </div>
        <div class="srb-failure-lab-buttons">${rares.map(({ id, bit }) => `
          <button type="button" data-lab="impact" data-zone="front" data-kmh="${stageSpeeds.wreck}" data-plan="${bit}" data-kind="bollard">Rare: ${id}</button>`).join('')}${postRares.map(({ kind, id, bit }) => `
          <button type="button" data-lab="impact" data-zone="front" data-kmh="${stageSpeeds.wreck}" data-plan="${bit}" data-kind="${kind}">${postNames[kind]}: ${id}</button>`).join('')}
        </div>
        <div class="srb-failure-lab-buttons">${[90, 150, 220].map(kmh => `
          <button type="button" data-lab="vault" data-kmh="${kmh}">Six bollards at ${kmh}</button>`).join('')}
${[70, 100].map(kmh => `
          <button type="button" data-lab="trip" data-kmh="${kmh}">Side trip on a kerb at ${kmh}</button>`).join('')}${stunts.map(id => `
          <button type="button" data-lab="stunt" data-stunt="${id}">${stuntNames[id]}</button>`).join('')}
          <button type="button" data-lab="right">Put the car back on its wheels</button>
          <button type="button" data-lab="free">Free the car</button>
        </div>
        <button type="button" data-lab="walls" data-kind="wall">Go to a wall</button>
        <button type="button" data-lab="walls" data-kind="parapet">Go to the bridge parapet</button>
        <button type="button" data-lab="walls" data-kind="hedge">Go to a hedge</button>
        <div class="srb-failure-lab-crashes" title="Angle to the wall, and km/h"><span></span>${wallSpeeds.map(kmh => `<span>${kmh}</span>`).join('')}<span></span>${wallAngles.map(angle => `
          <span>${angle}°</span>${wallSpeeds.map(kmh => `<button type="button" data-lab="wall" data-kind="wall" data-angle="${angle}" data-kmh="${kmh}"
            title="${angle}° at ${kmh}">${kmh}</button>`).join('')}<span></span>`).join('')}
        </div>
        <div class="srb-failure-lab-buttons">${wallRares.map(({ id, bit }) => `
          <button type="button" data-lab="wall" data-kind="wall" data-angle="90" data-kmh="${stageSpeeds.wreck}" data-plan="${bit}">Wall: ${id}</button>`).join('')}
          <button type="button" data-lab="wall" data-kind="parapet" data-angle="30" data-kmh="60">Parapet at 30°</button>
          <button type="button" data-lab="wall" data-kind="parapet" data-angle="90" data-kmh="${stageSpeeds.crash}">Parapet: chunk</button>
          <button type="button" data-lab="wall" data-kind="parapet" data-angle="90" data-kmh="${stageSpeeds.wreck}" data-plan="${vault}">Parapet: vault</button>
          <button type="button" data-lab="wall" data-kind="hedge" data-angle="90" data-kmh="60">Through a hedge</button>
          <button type="button" data-lab="wall" data-kind="hedge" data-angle="5" data-kmh="60">Along a hedge</button>
        </div>
        <label>Damage at the <select data-place>${zones.map(zone => `<option value="${zone}"${zone === 'rear-right' ? ' selected' : ''}>${zone}</option>`).join('')}</select></label>
        <div class="srb-failure-lab-buttons">${harmOutcomes.map(({ id, bit, rare }) => `
          <button type="button" data-lab="harm" data-mask="${bit}">${rare ? 'Rare: ' : ''}${id}</button>`).join('')}
        </div>
        <label>Wreck the car here <select data-rest>${rests.map(rest => `<option value="${rest}">${rest}</option>`).join('')}<option value="next">at the next crash</option></select></label>
        <button type="button" data-lab="wreck" data-plan="0">Draw an ending</button>
        <div class="srb-failure-lab-buttons">${endings.map(({ id, bit, rare }) => `
          <button type="button" data-lab="wreck" data-plan="${bit}">${rare ? 'Rare: ' : ''}${id}</button>`).join('')}
        </div>
        <div class="srb-failure-lab-buttons">${crashCombos.map(({ id }) => `
          <button type="button" data-lab="crash-combo" data-combo="${id}">Combo: ${comboNames[id]}</button>`).join('')}
        </div>
        <div class="srb-failure-lab-buttons">${crashTouches.map(({ id }) => `
          <button type="button" data-lab="crash-touch" data-touch="${id}">Touch: ${touchNames[id]}</button>`).join('')}
        </div>
        <button type="button" data-lab="body">Repair body</button>
        <label><input type="checkbox" data-director checked> Crash director</label>
        <label>Slow motion <input type="range" min="0.05" max="1" step="0.05" value="${slowest}" data-slow></label>
        <div class="srb-failure-lab-buttons">${angleIds.map(id => `
          <button type="button" data-lab="angle" data-angle="${id}">Last crash: ${id}</button>`).join('')}
        </div>
        <div class="srb-failure-lab-buttons">${driverEvents.map(({ id, rare }) => `
          <button type="button" data-lab="driver" data-event="${id}">${rare ? 'Rare: ' : ''}${driverNames[id]}</button>`).join('')}
          <button type="button" data-lab="seat">Put the driver back</button>
        </div>
        <label><input type="checkbox" data-hide-driver> Hide the driver</label>
        <label><input type="checkbox" data-colliders> Show colliders and the last contact</label>`)}${section('AI driver', `
        <label><input type="checkbox" data-ai> Let the AI drive</label>
        <label><input type="checkbox" data-ghost> Ghost car</label>
        <label>Driver <select data-ai-model>${aiModels.map(name => `<option value="${name}">${aiNames[name]}</option>`).join('')}</select></label>
        <span>Last finish: <output data-ai-finish>none yet</output></span>`)}${section('Car', `
        <button type="button" data-lab="place">Place at 220 in 5th</button>
        <button type="button" data-lab="repair">Repair engine</button>
        <button type="button" data-lab="options">Options</button>
        <button type="button" data-lab="forget-user">Forget this user</button>`)}
      <p class="srb-failure-lab-readout"></p>
    </div>`
  root.append(lab)
  const toggle = lab.querySelector<HTMLButtonElement>('.srb-failure-lab-toggle')!
  const panel = lab.querySelector<HTMLDivElement>('.srb-failure-lab-panel')!
  const slider = lab.querySelector<HTMLInputElement>('input[type=range]')!
  const output = lab.querySelector('summary span')!
  const readout = lab.querySelector('.srb-failure-lab-readout')!
  const target = lab.querySelector<HTMLSelectElement>('select[data-post]')!
  const place = lab.querySelector<HTMLSelectElement>('select[data-place]')!
  const lying = lab.querySelector<HTMLSelectElement>('select[data-rest]')!
  const aiModel = lab.querySelector<HTMLSelectElement>('select[data-ai-model]')!
  const aiFinish = lab.querySelector<HTMLOutputElement>('output[data-ai-finish]')!
  let notice = ''

  // The combos and extras use the selection and the severity too, so the summary shows both.
  function summarise() {
    const value = Number(slider.value), count = lab.querySelectorAll('.srb-failure-lab-outcomes input:checked').length
    output.textContent = `${count ? `${count} selected · ` : ''}${value.toFixed(2)} ${failureTier(value)}`
  }

  function setSeverity(value: number) {
    slider.value = String(value)
    summarise()
  }

  function selected() {
    let mask = 0
    for (const box of lab.querySelectorAll<HTMLInputElement>('.srb-failure-lab-outcomes input')) if (box.checked) mask |= Number(box.value)
    return mask
  }

  function refresh() {
    const drive = host.drive()
    aiFinish.textContent = host.aiFinish() ?? 'none yet'
    const names = outcomesIn(drive.failures).map(({ id }) => id).join(', ')
    const together = combosIn(drive.combos).map(({ id }) => id).join(', ')
    const touches = extrasIn(drive.extras).map(({ id }) => id).join(', ')
    const event = names && `\n${drive.failureSeverity.toFixed(2)} · ${failureTier(drive.failureSeverity)} · ${names}${together && `\nCombo: ${together}`}${touches && `\nExtra: ${touches}`}`
    const armed = drive.failurePlan && `\nArmed: ${outcomesIn(drive.failurePlan).map(({ id }) => id).join(', ')}`
    const contact = drive.contacts.at(-1)
    const crash = contact && `\nContact ${contact.serial}: ${describe(contact)}`
    const { flying, asleep, altitude, launches } = drive.flight, degrees = (angle: number) => (angle * 180 / Math.PI).toFixed(0)
    const pose = `\n${asleep ? 'Lying still' : flying ? 'Off its wheels' : 'On its wheels'} · ${altitude.toFixed(2)} m up · roll ${degrees(drive.roll)}°, pitch ${degrees(drive.pitch)}° · ${launches} launches`
    const { dentCount, noseCrush, tailCrush, roofLeft, roofRight } = drive.harm, cm = (metres: number) => (metres * 100).toFixed(0)
    const body = `\n${dentCount} dents · nose ${cm(noseCrush)} cm shorter, tail ${cm(tailCrush)} · roof ${cm(roofLeft)} | ${cm(roofRight)} cm lower${ailments(drive)}`
    const [fl, fr, rl, rr] = drive.wheels.map(({ surface }) => surfaces[surface].id)
    const { cause, crashes, rest, live, endings: begun, coming } = drive.wreck
    const wreck = crashes && cause ? `\nCrash ${crashes}: ${cause}${rest ? ` · rests on ${rest}` : live ? ' · goes on' : ' · drives on'}${host.angle() ? ` · camera ${host.angle()}` : ''}` : ''
    const finale = begun | coming ? `\nEnding: ${endingsIn(begun).map(({ id }) => id).join(', ')}${coming ? ` · to come: ${endingsIn(coming).map(({ id }) => id).join(', ')}` : ''}` : ''
    const { begun: tied } = drive.crashCombos, { begun: small } = drive.crashTouches
    const moment = (tied ? `\nCrash combo: ${crashCombos.filter(({ bit }) => bit & tied).map(({ id }) => id).join(', ')}` : '') + (small ? `\nTouch: ${crashTouches.filter(({ bit }) => bit & small).map(({ id }) => id).join(', ')}` : '')
    const { aboard, begun: done, event: doing } = drive.pilot, man = aboard ? '' : `\nDriver: ${driverEvents[doing].id} · so far ${driverEventsIn(done).map(({ id }) => id).join(', ')}`
    const { particles, debris, calls } = host.stats()
    readout.textContent = `Seed ${drive.seed}${event || '\nNo failure yet'}${armed || ''}${crash || ''}${pose}${wreck}${finale}${moment}${man}${body}\nFront ${fl} | ${fr} · rear ${rl} | ${rr}\n${particles} / 2048 particles · ${debris} / 96 parts · ${calls} draw calls${notice && `\n${notice}`}`
  }

  function act(button: HTMLButtonElement) {
    if (!host.driving()) return
    const severity = Number(slider.value), mask = selected()
    notice = ''
    // An ending that was asked for by its button is not for the next crash.
    if (lying.value !== 'next' && button.dataset.lab !== 'angle') host.drive().wreck.plan = 0
    if (button.dataset.lab !== 'angle') host.drive().pilot.plan = host.drive().crashCombos.plan = host.drive().crashTouches.plan = 0
    switch (button.dataset.lab) {
      case 'blow':
      case 'arm':
        if (!mask) notice = 'Select an outcome first.'
        else {
          if (outcomesIn(mask).some(({ excludes }) => excludes & mask)) notice = 'This selection breaks an exclusion.'
          if (button.dataset.lab === 'blow') host.blow(mask, severity)
          else host.arm(mask)
        }
        break
      case 'works':
        setSeverity(1)
        host.blow(catalogue.reduce((mask, { rare, bit }) => rare ? mask | bit : mask, 0), 1)
        break
      case 'combo': {
        const { bit, needs, spark } = combos[Number(button.dataset.combo)]
        // The lowest bit of the spark is the mildest outcome that completes it. Selected ones join in.
        const extra = mask & spark ? 0 : spark & -spark
        // A combo without outcomes of its own goes with the selected ones, or with a draw.
        host.blow(mask | needs | extra || drawFailure(host.drive(), severity), severity, bit)
        break
      }
      case 'extra':
        host.blow(mask || catalogue[0].bit, severity, 0, extras[Number(button.dataset.extra)].bit)
        break
      case 'random':
        host.blow(drawFailure(host.drive(), severity), severity)
        break
      case 'preset': {
        const preset = Number(button.dataset.severity)
        setSeverity(preset)
        host.blow(drawFailure(host.drive(), preset), preset)
        break
      }
      case 'place':
        host.place(220, 5)
        break
      case 'repair':
        host.repair()
        break
      case 'harm':
        host.harm(Number(button.dataset.mask), place.value as Side)
        break
      case 'body':
        host.repairBody()
        break
      case 'bollards':
        host.visitBollards()
        break
      case 'surface':
        host.visitSurface(button.dataset.surface as SurfaceId)
        break
      case 'kerb':
        host.visitKerb(Number(button.dataset.angle))
        break
      case 'impact':
        host.impact(button.dataset.zone as Side, Number(button.dataset.kmh), Number(button.dataset.plan ?? 0), (button.dataset.kind ?? target.value) as PostKind)
        break
      case 'post':
        host.visitPost(button.dataset.kind as PostKind)
        break
      case 'vault':
        host.vault(Number(button.dataset.kmh))
        break
      case 'trip':
        host.tripKerb(Number(button.dataset.kmh))
        break
      case 'walls':
        host.visitWall(button.dataset.kind as WallKind)
        break
      case 'wall':
        host.hitWall(button.dataset.kind as WallKind, Number(button.dataset.angle), Number(button.dataset.kmh), Number(button.dataset.plan ?? 0))
        break
      case 'crash-touch':
        host.crashTouch(button.dataset.touch as CrashTouchId)
        break
      case 'crash-combo':
        host.crashCombo(button.dataset.combo as CrashComboId)
        break
      case 'stunt':
        host.stunt(button.dataset.stunt as Stunt)
        break
      case 'wreck': {
        const plan = Number(button.dataset.plan)
        if (lying.value === 'next') {
          host.drive().wreck.plan = plan
          notice = plan ? 'Every crash that ends the race has this ending, until you draw one again.' : 'The next crash draws its ending.'
          break
        }
        // These need something to run into.
        if (plan & (endingBit.wrapAround | endingBit.teeterOver | endingBit.buried)) {
          host.drive().wreck.plan = plan
          if (plan & endingBit.wrapAround) host.impact('front', 150, 0, 'tree')
          else host.hitWall('wall', 90, 160, plan & endingBit.buried ? kinds.wall.outcomes.find(({ id }) => id === 'embed')!.bit : kinds.wall.outcomes.find(({ id }) => id === 'crack')!.bit)
          break
        }
        const wanted = lying.value as Rest, able = endingsIn(plan)[0]?.rests
        // Some endings need the car to lie another way.
        const rest = !able || able.includes(wanted) ? wanted : able[0]
        host.wreckHere(rest, plan)
        if (rest !== wanted) notice = `This ending needs the car on: ${able!.join(', ')}.`
        break
      }
      case 'driver': {
        const id = button.dataset.event as DriverEventId, { pilot } = host.drive()
        // What comes after a throw needs one.
        const { group, rests: ways } = driverEvents.find(one => one.id === id)!, burns = group === 'escape' || group === 'blast', leaves = burns || group === 'exit' || group === 'reaction'
        pilot.plan = driverBit[id] | (id === 'throwSide' || leaves ? 0 : driverBit.throwAhead)
        if (leaves) {
          // He reacts to a wreck that lies as the selection says.
          const chosen: Rest = lying.value === 'next' ? 'wheels' : lying.value as Rest
          host.wreckHere(ways && !ways.includes(chosen) ? ways[0] : chosen, burns ? endingBit.fuelFire : endingBit.ticking)
        } else if (id === 'throwSide') host.stunt('roof')
        else {
          // No tree may come down on him.
          host.drive().wreck.plan = endingBit.ticking
          host.impact('front', stageSpeeds.wreck, 0, 'tree')
        }
        break
      }
      case 'seat':
        host.seatDriver()
        break
      case 'angle':
        if (!host.replay(button.dataset.angle as AngleId)) notice = 'Set up a crash first.'
        break
      case 'free':
        host.freeCar()
        break
      case 'right':
        host.rightCar()
        break
      case 'boom':
        host.boom(Number(button.dataset.strength))
    }
    refresh()
  }

  function open(shown = panel.hidden) {
    panel.hidden = !shown
    toggle.setAttribute('aria-expanded', String(shown))
    if (shown) refresh()
  }

  function backToGame() {
    root.querySelector('canvas')?.focus({ preventScroll: true })
  }

  // What needs the pointer or the focus for itself.
  const untouched = (element: EventTarget | null) => element === slider || element === target || element === slow || element === lying || element === aiModel

  setSeverity(Number(slider.value))
  lab.addEventListener('input', summarise, { signal })
  const colliders = lab.querySelector<HTMLInputElement>('input[data-colliders]')!
  colliders.addEventListener('change', () => host.showColliders(colliders.checked), { signal })
  const unseen = lab.querySelector<HTMLInputElement>('input[data-hide-driver]')!
  unseen.addEventListener('change', () => host.hideDriver(unseen.checked), { signal })
  const ai = lab.querySelector<HTMLInputElement>('input[data-ai]')!
  ai.addEventListener('change', () => host.aiDrive(ai.checked), { signal })
  const ghost = lab.querySelector<HTMLInputElement>('input[data-ghost]')!
  ghost.addEventListener('change', () => host.ghost(ghost.checked), { signal })
  aiModel.addEventListener('change', () => host.aiModel(aiModel.value as AiModel), { signal })
  const directed = lab.querySelector<HTMLInputElement>('input[data-director]')!, slow = lab.querySelector<HTMLInputElement>('input[data-slow]')!
  directed.addEventListener('change', () => host.direct(directed.checked), { signal })
  slow.addEventListener('input', () => host.slowTo(Number(slow.value)), { signal })
  for (const control of [slider, slow, aiModel]) control.addEventListener('change', backToGame, { signal })
  lab.addEventListener('click', event => {
    const button = (event.target as Element).closest('button')
    if (button?.dataset.lab === 'forget-user') return host.forgetUser()
    if (button === toggle) open()
    else if (button?.dataset.lab === 'options') host.openOptions()
    else if (button) act(button)
    if (!untouched(event.target) && button?.dataset.lab !== 'options') backToGame()
  }, { signal })
  // Keep the game from reading the panel as driving input. Key releases still
  // pass, so a pedal held while clicking here cannot stick.
  for (const type of ['pointerdown', 'keydown']) lab.addEventListener(type, event => event.stopPropagation(), { signal })
  lab.addEventListener('mousedown', event => { if (!untouched(event.target)) event.preventDefault() }, { signal })
  window.addEventListener('keydown', event => {
    if (event.code !== 'F2' || event.repeat) return
    event.preventDefault()
    open()
  }, { signal, capture: true })
  const timer = setInterval(() => { if (!panel.hidden) refresh() }, 250)
  signal.addEventListener('abort', () => {
    clearInterval(timer)
    lab.remove()
  }, { once: true })
}
