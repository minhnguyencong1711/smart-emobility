import type {
  ChargingPoint,
  MobilityHub,
  SimulationRecommendation,
  SimulationScenario,
  SystemPolicyConfig,
} from '@/types';

type HourlyDemand = {
  rental: number;
  parking: number;
  charging: number;
};

type Profile = {
  regular: HourlyDemand;
  morning: HourlyDemand;
  evening: HourlyDemand;
};

// Illustrative requests per hour for the campus demo, in ICT.
const profiles: Record<string, Profile> = {
  'hub-suoi-tien': {
    regular: { rental: 6, parking: 4, charging: 3 },
    morning: { rental: 18, parking: 10, charging: 5 },
    evening: { rental: 12, parking: 9, charging: 6 },
  },
  'hub-dorm-a': {
    regular: { rental: 5, parking: 5, charging: 4 },
    morning: { rental: 11, parking: 5, charging: 4 },
    evening: { rental: 7, parking: 10, charging: 9 },
  },
  'hub-dorm-b': {
    regular: { rental: 4, parking: 4, charging: 3 },
    morning: { rental: 9, parking: 4, charging: 3 },
    evening: { rental: 6, parking: 8, charging: 7 },
  },
  'hub-hcmut-2': {
    regular: { rental: 6, parking: 5, charging: 3 },
    morning: { rental: 12, parking: 9, charging: 5 },
    evening: { rental: 10, parking: 6, charging: 4 },
  },
  'hub-vnu-admin': {
    regular: { rental: 3, parking: 4, charging: 3 },
    morning: { rental: 5, parking: 6, charging: 4 },
    evening: { rental: 5, parking: 5, charging: 4 },
  },
};

function hourlyDemand(hubId: string, minuteOfDay: number): HourlyDemand {
  const profile = profiles[hubId];
  if (!profile) return { rental: 4, parking: 4, charging: 3 };
  if (minuteOfDay >= 7 * 60 && minuteOfDay < 9 * 60) return profile.morning;
  if (minuteOfDay >= 16 * 60 && minuteOfDay < 20 * 60) return profile.evening;
  return profile.regular;
}

export type SimulationSnapshot = {
  capturedAt: number;
  source: 'live' | 'sample';
  hubs: MobilityHub[];
  chargingPoints: ChargingPoint[];
  policy: SystemPolicyConfig;
  hourlyDemandOverride?: HourlyDemand;
};

const MINUTES_PER_DAY = 1440;
const CHARGE_KW = 3.7;

export function simulate(
  snapshot: SimulationSnapshot,
  config: SimulationScenario,
) {
  const stepMinutes = config.timeStepMins;
  const horizonMinutes = Math.round(config.durationHours * 60);
  const demandMinutes = horizonMinutes - 120;
  if (
    stepMinutes !== 15 ||
    !Number.isFinite(demandMinutes) ||
    demandMinutes <= 0 ||
    demandMinutes >= MINUTES_PER_DAY
  ) {
    throw new Error('Unsupported simulation window or time step.');
  }
  const [hours, minutes] = config.demandStartTime.split(':').map(Number);
  const startMinute = hours * 60 + minutes;
  const demandHubs = new Set(config.demandHubIds ?? config.selectedHubIds);

  function run(hypothetical: boolean) {
    const concentration = hypothetical
      ? config.vehicleConcentration
      : undefined;
    const states = snapshot.hubs.map((hub) => {
      const disruption = (
        type: NonNullable<SimulationScenario['disruptions']>[number]['type'],
      ) =>
        hypothetical
          ? (config.disruptions?.find(
              (item) => item.hubId === hub.id && item.type === type,
            )?.amount ?? 0)
          : 0;
      const ports =
        hub.chargerPortsActive - disruption('CHARGING_PORTS_OFFLINE');
      const grid =
        hub.gridMaxKw * (1 - disruption('POWER_CAPACITY_REDUCTION') / 100);
      return {
        hub,
        accumulatedDemand: { rental: 0, parking: 0, charging: 0 },
        ready: hub.sharedEvsReady - disruption('VEHICLES_UNAVAILABLE'),
        parking: hub.coreBaysOccupied + hub.bufferBaysOccupied,
        bays:
          hub.coreBaysTotal +
          hub.bufferBaysTotal -
          disruption('CORE_BAYS_UNAVAILABLE') -
          disruption('BUFFER_BAYS_UNAVAILABLE'),
        ports,
        grid,
        returning: [] as number[],
        parkedUntil: [] as number[],
        sessions: snapshot.chargingPoints
          .filter(
            (point) =>
              point.hubId === hub.id &&
              (point.status === 'CHARGING' || point.status === 'THROTTLED'),
          )
          .map((point) => ({
            until: 30,
            kw: point.currentPowerKw || CHARGE_KW,
          })),
        queue: [] as number[],
      };
    });
    // Carry fractional redirected returns forward across hubs and time steps.
    let redirectedFraction = 0;
    const ticks = [];
    for (let minute = 0; minute < horizonMinutes; minute += stepMinutes) {
      let redirected = 0;
      const returns = states.map((state) => {
        const due = state.returning.filter((time) => time <= minute).length;
        state.returning = state.returning.filter((time) => time > minute);
        if (!concentration || state.hub.id === concentration.hubId) return due;
        redirectedFraction += due * concentration.returnSharePct;
        const count = Math.floor(redirectedFraction / 100);
        redirectedFraction %= 100;
        redirected += count;
        return due - count;
      });
      ticks.push(
        states.map((state, index) => {
          const { hub } = state;
          const demand = (kind: keyof HourlyDemand, multiplier: number) => {
            const rate =
              hypothetical && demandHubs.has(hub.id) ? multiplier : 1;
            const previous = state.accumulatedDemand[kind];
            const end = Math.min(minute + stepMinutes, demandMinutes);
            for (let offset = minute; offset < end; offset++) {
              const localMinute = (startMinute + offset) % MINUTES_PER_DAY;
              const rates =
                snapshot.hourlyDemandOverride ??
                hourlyDemand(hub.id, localMinute);
              state.accumulatedDemand[kind] += (rates[kind] * rate) / 60;
            }
            return (
              Math.floor(state.accumulatedDemand[kind] + 1e-9) -
              Math.floor(previous + 1e-9)
            );
          };
          const free = () =>
            Math.max(0, state.bays - state.parking - hub.reservedInboundBays);
          state.parking -= state.parkedUntil.filter(
            (time) => time <= minute,
          ).length;
          state.parkedUntil = state.parkedUntil.filter((time) => time > minute);
          const returnAttempts =
            returns[index] + (hub.id === concentration?.hubId ? redirected : 0);
          const returned = Math.min(returnAttempts, free());
          state.ready += returned;
          state.parking += returned;

          const rentalDemand = demand('rental', config.demandMultiplier);
          const rented = Math.min(rentalDemand, state.ready);
          state.ready -= rented;
          state.parking = Math.max(0, state.parking - rented);
          for (let i = 0; i < rented; i++) state.returning.push(minute + 30);

          const parkingDemand = demand(
            'parking',
            1 + (config.parkingDelta ?? 0) / 100,
          );
          const parked = Math.min(parkingDemand, free());
          state.parking += parked;
          for (let i = 0; i < parked; i++) state.parkedUntil.push(minute + 60);

          const chargeDemand = demand(
            'charging',
            1 + (config.chargingDelta ?? 0) / 100,
          );
          for (let i = 0; i < chargeDemand; i++) state.queue.push(minute);
          state.sessions = state.sessions.filter(({ until }) => until > minute);
          const load = () =>
            state.sessions.reduce((sum, session) => sum + session.kw, 0);
          const freeCharging = () =>
            Math.max(
              0,
              Math.min(
                state.ports - state.sessions.length,
                Math.floor((state.grid - load()) / CHARGE_KW),
              ),
            );
          let started = 0;
          let waitMinutes = 0;
          while (state.queue.length && freeCharging()) {
            waitMinutes += minute - state.queue.shift()!;
            started++;
            state.sessions.push({ until: minute + 60, kw: CHARGE_KW });
          }
          return {
            hubId: hub.id,
            minute,
            ready: state.ready,
            occupied: state.parking,
            bays: state.bays,
            freeBays: free(),
            ports: state.ports,
            grid: state.grid,
            activeCharging: state.sessions.length,
            freeCharging: freeCharging(),
            gridPct: state.grid
              ? (load() / state.grid) * 100
              : load()
                ? 100
                : 0,
            rented,
            unservedRentals: rentalDemand - rented,
            returned,
            returnAttempts,
            parkingDemand,
            unparked: returnAttempts - returned + parkingDemand - parked,
            started,
            waitMinutes,
            queued: state.queue.length,
          };
        }),
      );
    }
    return ticks;
  }

  return { baseline: run(false), scenario: run(true) };
}

type Tick = ReturnType<typeof simulate>['scenario'][number][number];

export function analyzeSimulation(
  snapshot: SimulationSnapshot,
  result: ReturnType<typeof simulate>,
  startTime: string,
  stepMinutes = 15,
) {
  const recommendations: SimulationRecommendation[] = [];
  const parkingAdvice = new Map<string, string>();
  const sessionSteps = Math.ceil(60 / stepMinutes);
  const seen = new Set<string>();
  const [hours, minutes] = startTime.split(':').map(Number);
  function time(offset: number) {
    const minute = hours * 60 + minutes + offset;
    const clock = minute % MINUTES_PER_DAY;
    return `${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}${minute >= MINUTES_PER_DAY ? ` (+${Math.floor(minute / MINUTES_PER_DAY)}d)` : ''}`;
  }
  const hubName = (id: string) =>
    snapshot.hubs.find((hub) => hub.id === id)?.shortName ?? id;
  const impacts = result.scenario.flatMap((rows, step) =>
    rows.flatMap((row, index) => {
      const base = result.baseline[step][index];
      const { hubId } = row;
      const records: {
        kind: string;
        baseline: number;
        value: number;
        severity: 'WARNING' | 'CRITICAL';
      }[] = [];
      const impact = (
        kind: string,
        baseline: number,
        value: number,
        severity: 'WARNING' | 'CRITICAL' = 'WARNING',
      ) => records.push({ kind, baseline, value, severity });
      if (row.unservedRentals)
        impact('Unserved rentals', base.unservedRentals, row.unservedRentals);
      if (row.unparked) impact('Unserved parking', base.unparked, row.unparked);
      if (row.queued) impact('Charging queue', base.queued, row.queued);
      if (row.ready < base.ready)
        impact('Ready vehicle shortfall', base.ready, row.ready);
      if (row.bays < base.bays) impact('Parking capacity', base.bays, row.bays);
      if (row.ports < base.ports)
        impact('Charging ports', base.ports, row.ports);
      if (row.grid < base.grid)
        impact('Grid capacity (kW)', base.grid, row.grid);
      const occupancy = (tick: Tick) =>
        tick.bays
          ? Math.round((tick.occupied / tick.bays) * 100)
          : tick.occupied
            ? 100
            : 0;
      if (occupancy(row) >= snapshot.policy.baySaturationThreshold)
        impact('Parking occupancy (%)', occupancy(base), occupancy(row));
      if (row.gridPct >= snapshot.policy.gridWarningThreshold)
        impact(
          'Grid utilization (%)',
          Math.round(base.gridPct),
          Math.round(row.gridPct),
          row.gridPct >= snapshot.policy.gridCriticalThreshold
            ? 'CRITICAL'
            : 'WARNING',
        );

      const shortage = Math.max(row.unservedRentals, base.ready - row.ready);
      const transferId = `transfer-${hubId}`;
      if (shortage > 0 && !seen.has(transferId)) {
        const source = rows
          .map((other, position) => ({
            ...other,
            count: Math.min(
              shortage,
              row.freeBays,
              other.ready - result.baseline[step][position].ready,
            ),
          }))
          .filter((other) => other.hubId !== hubId && other.count > 0)
          .sort((a, b) => b.count - a.count)[0];
        if (source) {
          seen.add(transferId);
          recommendations.push({
            id: transferId,
            targetType: 'REDISTRIBUTION',
            sourceHubId: source.hubId,
            destinationHubId: hubId,
            vehicleCount: source.count,
            title: `Transfer ${source.count} ${source.count === 1 ? 'vehicle' : 'vehicles'} from ${hubName(source.hubId)} to ${hubName(hubId)}`,
            summary: `At ${time(row.minute)} ICT the source has a simulated surplus and the destination has receiving capacity. Verify current availability before dispatch.`,
          });
        }
      }

      const chargingId = `charging-${hubId}`;
      if (row.queued && !seen.has(chargingId)) {
        const later = result.scenario.findIndex(
          (_, start) =>
            start > step &&
            start + sessionSteps <= result.scenario.length &&
            result.scenario
              .slice(start, start + sessionSteps)
              .every((slot) => slot[index].freeCharging > 0),
        );
        if (later >= 0) {
          const next = result.scenario[later][index];
          const proposedWindow = `${time(next.minute)}–${time(next.minute + 60)}`;
          seen.add(chargingId);
          recommendations.push({
            id: chargingId,
            targetType: 'SCHEDULING',
            hubId,
            proposedWindow,
            title: `Consider moving a charging session at ${hubName(hubId)}`,
            summary: `${row.queued} sample sessions are waiting at ${time(row.minute)} ICT. The proposed one-hour window has simulated spare capacity.`,
          });
        }
      }
      if (row.unparked && !parkingAdvice.has(hubId)) {
        const alternative = rows.find(
          (other) => other.hubId !== hubId && other.freeBays > 0,
        );
        if (alternative)
          parkingAdvice.set(
            hubId,
            `At ${time(row.minute)} ICT, consider directing up to ${Math.min(row.unparked, alternative.freeBays)} parking requests from ${hubName(hubId)} to ${hubName(alternative.hubId)}. Verify current capacity before advising users.`,
          );
      }
      return records.map((record) => ({
        ...record,
        hubId,
        minute: row.minute,
        window: `${time(row.minute)}–${time(row.minute + stepMinutes)}`,
      }));
    }),
  );
  return {
    impacts,
    recommendations,
    parkingAdvice: [...parkingAdvice.values()],
  };
}
