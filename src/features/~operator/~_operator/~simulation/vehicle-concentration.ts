import type {
  MobilityHub,
  SimulationDisruption,
  SimulationRecommendation,
  VehicleConcentration,
} from '@/types';

const SAMPLE_MINUTES_PER_REQUEST = 30;

export function simulateVehicleConcentration({
  hubs,
  configuration,
  minutes,
  demandHubIds,
  travelMultiplier,
  disruptions,
}: {
  hubs: MobilityHub[];
  configuration: VehicleConcentration;
  minutes: number;
  demandHubIds: string[];
  travelMultiplier: number;
  disruptions: SimulationDisruption[];
}) {
  const sampleRequests = Math.floor(minutes / SAMPLE_MINUTES_PER_REQUEST);

  function run(concentrate: boolean) {
    let eligibleReturns = 0;
    const states = hubs.map((hub) => {
      const disruptionAmount = (type: SimulationDisruption['type']) =>
        concentrate
          ? (disruptions.find(
              (item) => item.hubId === hub.id && item.type === type,
            )?.amount ?? 0)
          : 0;
      const ready = Math.max(
        0,
        hub.sharedEvsReady - disruptionAmount('VEHICLES_UNAVAILABLE'),
      );
      const requests = Math.round(
        sampleRequests *
          (concentrate && demandHubIds.includes(hub.id) ? travelMultiplier : 1),
      );
      const departures = Math.min(ready, requests);
      const capacity =
        hub.coreBaysTotal +
        hub.bufferBaysTotal -
        disruptionAmount('CORE_BAYS_UNAVAILABLE') -
        disruptionAmount('BUFFER_BAYS_UNAVAILABLE');
      const occupied = Math.max(
        0,
        hub.coreBaysOccupied + hub.bufferBaysOccupied - departures,
      );
      let returnAttempts = departures;
      if (concentrate && hub.id !== configuration.hubId) {
        const previous = Math.floor(
          (eligibleReturns * configuration.returnSharePct) / 100,
        );
        eligibleReturns += departures;
        returnAttempts -=
          Math.floor((eligibleReturns * configuration.returnSharePct) / 100) -
          previous;
      }
      return {
        hubId: hub.id,
        readyAfterDepartures: ready - departures,
        unservedRentals: requests - departures,
        returnAttempts,
        freeBeforeReturns: Math.max(
          0,
          capacity - occupied - hub.reservedInboundBays,
        ),
      };
    });

    const redirectedReturns = Math.floor(
      (eligibleReturns * configuration.returnSharePct) / 100,
    );
    return states.map((state) => {
      const attempts =
        state.returnAttempts +
        (state.hubId === configuration.hubId ? redirectedReturns : 0);
      const parkedReturns = Math.min(attempts, state.freeBeforeReturns);
      return {
        hubId: state.hubId,
        returnAttempts: attempts,
        unparkedReturns: attempts - parkedReturns,
        ready: state.readyAfterDepartures + parkedReturns,
        freeBays: state.freeBeforeReturns - parkedReturns,
        unservedRentals: state.unservedRentals,
      };
    });
  }

  const baseline = run(false);
  const scenario = run(true);
  return scenario.map((result, index) => ({
    hubId: result.hubId,
    baseline: baseline[index],
    scenario: result,
  }));
}

export function recommendVehicleRebalance(
  rows: ReturnType<typeof simulateVehicleConcentration>,
  hubs: MobilityHub[],
  targetId: string,
): SimulationRecommendation[] {
  const source = rows.find(({ hubId }) => hubId === targetId);
  if (!source) return [];
  const surplus = source.scenario.ready - source.baseline.ready;
  const destination = rows
    .filter(({ hubId }) => hubId !== targetId)
    .map((row) => ({
      hubId: row.hubId,
      count: Math.min(
        surplus,
        row.baseline.ready - row.scenario.ready,
        row.scenario.freeBays,
      ),
    }))
    .sort((a, b) => b.count - a.count)[0];
  if (!destination || destination.count < 1) return [];
  const name = (id: string) =>
    hubs.find((hub) => hub.id === id)?.shortName ?? id;
  return [
    {
      id: 'vehicle-concentration-redistribution',
      title: `Consider moving ${destination.count} ${destination.count === 1 ? 'vehicle' : 'vehicles'} from ${name(targetId)} to ${name(destination.hubId)}`,
      summary:
        'This transfer would offset some of the simulated fleet imbalance. Review actual vehicle availability and parking capacity before dispatch.',
      targetType: 'REDISTRIBUTION',
      sourceHubId: targetId,
      destinationHubId: destination.hubId,
      vehicleCount: destination.count,
    },
  ];
}
