// Shows what the car has suffered: the shape of its bodywork for now. Presentation only. It watches the drive and never writes it.
import type { Crush } from '../car-bodywork.ts'
import type { Drive } from './course.ts'
import type { Dent } from './damage.ts'

export type DamagedCar = {
  dent(dent: Dent): void
  crush(crush: Crush): void
  beat(): void
}

export function createDamageEffects({ car }: { car: DamagedCar }) {
  let dents = 0, crushed = 0

  return {
    // Once per tick.
    observe({ harm }: Drive) {
      if (harm.dentCount < dents) this.reset()
      if (harm.dentCount !== dents) {
        for (const dent of harm.dents.slice(-Math.min(harm.dents.length, harm.dentCount - dents))) car.dent(dent)
        dents = harm.dentCount
      }
      const sum = harm.noseCrush + harm.tailCrush + harm.roofLeft + harm.roofRight
      if (sum !== crushed) car.crush(harm)
      crushed = sum
    },
    // Beat the car back into shape for the next drive.
    reset() {
      if (dents || crushed) car.beat()
      dents = crushed = 0
    },
  }
}
