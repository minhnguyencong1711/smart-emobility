import { INITIAL_SIMULATIONS } from '@/data';

import type { MobilitySliceCreator, SimulationSlice } from '../types';

export const createSimulationSlice: MobilitySliceCreator<SimulationSlice> = (
  set,
) => ({
  simulations: INITIAL_SIMULATIONS,

  createSimulationScenario: (scenario) =>
    set((state) => ({
      simulations: [scenario, ...state.simulations],
    })),
});
