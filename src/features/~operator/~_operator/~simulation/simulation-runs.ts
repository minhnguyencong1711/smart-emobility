import type { SimulationScenario } from '@/types';

import type {
  analyzeSimulation,
  simulate,
  SimulationSnapshot,
} from './simulation-engine';

export type SimulationRun = {
  version: 1;
  id: string;
  scenarioId: string;
  snapshot: SimulationSnapshot;
  config: SimulationScenario;
} & (
  | { status: 'FAILED'; reason: string }
  | {
      status: 'COMPLETED';
      result: ReturnType<typeof simulate>;
      analysis: ReturnType<typeof analyzeSimulation>;
    }
);

const STORAGE_KEY = 'emobility_simulation_runs';
let unsavedFailure: Extract<SimulationRun, { status: 'FAILED' }> | undefined;

export function listSimulationRuns(): SimulationRun[] {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? '[]',
    );
    return Array.isArray(value)
      ? value.filter(
          (run) =>
            run?.version === 1 &&
            run.id &&
            run.snapshot &&
            run.config &&
            (run.status === 'FAILED' ||
              (run.status === 'COMPLETED' && run.result && run.analysis)),
        )
      : [];
  } catch {
    return [];
  }
}

export function getSimulationRun(id: string) {
  return unsavedFailure?.id === id
    ? unsavedFailure
    : listSimulationRuns().find((run) => run.id === id);
}

export function saveSimulationRun(run: SimulationRun) {
  try {
    const runs = listSimulationRuns().filter(({ id }) => id !== run.id);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([run, ...runs].slice(0, 20)),
    );
    if (unsavedFailure?.id === run.id) unsavedFailure = undefined;
  } catch (error) {
    if (run.status !== 'FAILED') throw error;
    unsavedFailure = run;
  }
}
