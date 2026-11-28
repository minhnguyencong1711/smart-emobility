import type {
  MobilityHub,
  SimulationDisruption,
  SimulationDisruptionImpact,
  SimulationDisruptionType,
} from '@/types';

export const disruptionSettings = {
  VEHICLES_UNAVAILABLE: {
    label: 'Shared vehicles unavailable',
    field: 'Vehicles unavailable',
    limit: (hub: MobilityHub) => hub.sharedEvsReady,
  },
  CORE_BAYS_UNAVAILABLE: {
    label: 'Core parking bays unavailable',
    field: 'Core bays to close',
    limit: (hub: MobilityHub) => hub.coreBaysTotal,
  },
  BUFFER_BAYS_UNAVAILABLE: {
    label: 'Buffer parking bays unavailable',
    field: 'Buffer bays to close',
    limit: (hub: MobilityHub) => hub.bufferBaysTotal,
  },
  CHARGING_PORTS_OFFLINE: {
    label: 'Charging ports offline',
    field: 'Ports to take offline',
    limit: (hub: MobilityHub) => hub.chargerPortsActive,
  },
  POWER_CAPACITY_REDUCTION: {
    label: 'Charging power reduction',
    field: 'Power reduction (%)',
    limit: (hub: MobilityHub) => (hub.gridMaxKw > 0 ? 100 : 0),
  },
} satisfies Record<
  SimulationDisruptionType,
  { label: string; field: string; limit: (hub: MobilityHub) => number }
>;

export type DisruptionDraft = Omit<SimulationDisruption, 'amount'> & {
  id: string;
  amount: string;
};

export function validateDisruptions(
  drafts: DisruptionDraft[],
  hubs: MobilityHub[],
) {
  const errors = new Map<string, string>();
  const usedTypes = new Set<string>();
  for (const draft of drafts) {
    const hub = hubs.find(({ id }) => id === draft.hubId);
    const scopeKey = `${draft.hubId}:${draft.type}`;
    if (!hub) {
      errors.set(draft.id, 'Select a hub within Simulation Scope.');
    } else if (usedTypes.has(scopeKey)) {
      errors.set(
        draft.id,
        'This disruption is already configured for this hub. Edit the existing row.',
      );
    } else {
      const limit = disruptionSettings[draft.type].limit(hub);
      const amount = Number(draft.amount);
      if (limit < 1) {
        errors.set(
          draft.id,
          'No capacity is available for this disruption at the selected hub.',
        );
      } else if (!Number.isInteger(amount) || amount < 1 || amount > limit) {
        errors.set(draft.id, `Enter a whole number from 1 to ${limit}.`);
      }
    }
    usedTypes.add(scopeKey);
  }
  return errors;
}

export function calculateDisruptionImpacts(
  disruptions: SimulationDisruption[],
  hubs: MobilityHub[],
): SimulationDisruptionImpact[] {
  return disruptions.flatMap(({ hubId, type, amount }) => {
    const hub = hubs.find(({ id }) => id === hubId);
    if (!hub) return [];
    const isPowerReduction = type === 'POWER_CAPACITY_REDUCTION';
    const baseline = isPowerReduction
      ? hub.gridMaxKw
      : disruptionSettings[type].limit(hub);
    const scenario = isPowerReduction
      ? (baseline * (100 - amount)) / 100
      : baseline - amount;
    return [{ hubId, type, baseline, scenario }];
  });
}
