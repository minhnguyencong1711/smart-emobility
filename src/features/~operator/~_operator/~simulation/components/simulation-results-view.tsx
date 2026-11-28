import { Link } from '@tanstack/react-router';

import { CampusHubMap, type HeatmapHubMetric } from '@/components/shared';
import { Badge, Button, Card } from '@/components/ui';
import type { MobilityHub, SimulationScenario } from '@/types';

import { disruptionSettings } from '../disruption-config';
import { getSimulationWindow } from '../simulation-window';

import { SimulationDisruptionSummary } from './simulation-disruption-summary';

const DEMO_IMPACTS = [
  {
    hubId: 'hub-suoi-tien',
    impactWindow: '07:15–09:00',
    baseline: 12,
    scenario: 90,
    baselineParking: 72,
    parking: 94,
    baselineCharging: 70,
    charging: 98,
    severity: 'CRITICAL',
  },
  {
    hubId: 'hub-dorm-a',
    impactWindow: '07:45–08:45',
    baseline: 5,
    scenario: 30,
    baselineParking: 56,
    parking: 73,
    baselineCharging: 52,
    charging: 73,
    severity: 'WARNING',
  },
  {
    hubId: 'hub-dorm-b',
    impactWindow: '08:00–08:30',
    baseline: 3,
    scenario: 15,
    baselineParking: 40,
    parking: 52,
    baselineCharging: 35,
    charging: 49,
    severity: 'NORMAL',
  },
] as const;

export function SimulationResultsView({
  sim,
  hubs,
  onViewRecommendations,
}: {
  sim: SimulationScenario;
  hubs: MobilityHub[];
  onViewRecommendations: () => void;
}) {
  const window = getSimulationWindow(sim.demandStartTime, sim.demandEndTime);
  const concentrationResults =
    sim.vehicleConcentrationResults &&
    [...sim.vehicleConcentrationResults].sort(
      (a, b) =>
        Number(b.hubId === sim.vehicleConcentration?.hubId) -
        Number(a.hubId === sim.vehicleConcentration?.hubId),
    );
  const demandHubIds = sim.demandHubIds ?? sim.selectedHubIds;
  const scopedHubs = hubs.filter(({ id }) => sim.selectedHubIds.includes(id));
  const impacts = DEMO_IMPACTS.filter(({ hubId }) =>
    sim.selectedHubIds.includes(hubId),
  );
  const missingHubs = scopedHubs.filter(
    ({ id }) => !impacts.some((impact) => impact.hubId === id),
  );
  const heatmapData = Object.fromEntries(
    impacts.map((impact) => [
      impact.hubId,
      {
        occupancyPct: impact.parking,
        parkingPct: impact.parking,
        chargingPct: impact.charging,
        unservedTrips: impact.scenario,
        severity: impact.severity,
        note: `Demo shortage ${impact.impactWindow} ICT`,
      } satisfies HeatmapHubMetric,
    ]),
  );

  return (
    <div className="space-y-5">
      <div className="rounded-md border border-line bg-surface px-4 py-2 text-caption font-medium text-ink-2">
        <strong className="font-mono text-ink">{sim.id}</strong> ·{' '}
        {scopedHubs.length} monitored hubs · Demand applies to{' '}
        {scopedHubs
          .filter(({ id }) => demandHubIds.includes(id))
          .map(({ shortName }) => shortName)
          .join(', ')}
        {window && (
          <>
            {' '}
            · Demand surge {window.demandLabel} ICT · Simulation{' '}
            {window.horizonLabel} ICT
          </>
        )}
      </div>

      {concentrationResults ? (
        <Card padding="md" className="space-y-3">
          <h3 className="text-body-lg font-extrabold text-ink">
            Vehicle Concentration by Hub
          </h3>
          <p className="text-caption text-ink-2">
            Return hotspot{' '}
            {
              hubs.find(({ id }) => id === sim.vehicleConcentration?.hubId)
                ?.shortName
            }{' '}
            · {sim.vehicleConcentration?.returnSharePct}% of other hubs’
            returns.
          </p>
          <p className="text-caption text-ink-2">
            Demo model using hub inventory and one sample rental request per hub
            per 30 minutes before demand adjustments. All fulfilled sample trips
            attempt to return by the end of the demand window. Baseline returns
            go back to their pickup hub.
          </p>
          <div className="divide-y divide-line">
            {concentrationResults.map(({ hubId, baseline, scenario }) => (
              <div key={hubId} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-body-sm font-bold text-ink">
                    {hubs.find(({ id }) => id === hubId)?.shortName ?? hubId}
                  </h4>
                  {hubId === sim.vehicleConcentration?.hubId && (
                    <Badge size="sm" tone="navy">
                      Return hotspot
                    </Badge>
                  )}
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-caption text-ink-2 sm:grid-cols-5">
                  {(
                    [
                      ['Return attempts', 'returnAttempts'],
                      ['Ready vehicles', 'ready'],
                      ['Free bays', 'freeBays'],
                      ['Unserved rentals', 'unservedRentals'],
                      ['Returns without a bay', 'unparkedReturns'],
                    ] as const
                  ).map(([label, metric]) => (
                    <div key={metric}>
                      <dt>{label}</dt>
                      <dd className="font-mono font-bold text-ink">
                        {baseline[metric]} → {scenario[metric]}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
          <p className="text-caption text-ink-2">
            Baseline → Scenario. Returns without a bay remain outside available
            inventory.
          </p>
        </Card>
      ) : (
        <Card padding="md" className="space-y-3">
          <h3 className="text-body-lg font-extrabold text-ink">
            Vehicle shortages by hub
          </h3>
          <p className="text-caption text-ink-2">
            Demo data · Baseline and scenario are compared over the same sample
            window, 07:00–09:00 ICT. Figures are illustrative.
          </p>
          <div className="divide-y divide-line">
            {impacts.map((impact) => (
              <div
                key={impact.hubId}
                className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center"
              >
                <div>
                  <p className="text-body-sm font-bold text-ink">
                    {hubs.find(({ id }) => id === impact.hubId)?.shortName ??
                      impact.hubId}
                  </p>
                  <p className="text-caption text-ink-2">
                    Shortage window {impact.impactWindow} ICT
                  </p>
                </div>
                <dl className="flex flex-wrap gap-x-5 gap-y-1 text-caption text-ink-2">
                  <div>
                    <dt>Baseline unserved</dt>
                    <dd className="font-mono font-bold text-ink">
                      {impact.baseline}
                    </dd>
                  </div>
                  <div>
                    <dt>Scenario unserved</dt>
                    <dd className="font-mono font-bold text-ink">
                      {impact.scenario}
                    </dd>
                  </div>
                  <div>
                    <dt>Parking occupancy</dt>
                    <dd className="font-mono">
                      {impact.baselineParking}% → {impact.parking}%
                    </dd>
                  </div>
                  <div>
                    <dt>Charging utilization</dt>
                    <dd className="font-mono">
                      {impact.baselineCharging}% → {impact.charging}%
                    </dd>
                  </div>
                </dl>
                <div>
                  <Badge
                    size="sm"
                    tone={
                      impact.severity === 'CRITICAL'
                        ? 'danger'
                        : impact.severity === 'WARNING'
                          ? 'warn'
                          : 'neutral'
                    }
                  >
                    {impact.severity}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
          {missingHubs.length > 0 && (
            <p className="text-caption text-ink-2">
              No sample data for{' '}
              {missingHubs.map(({ shortName }) => shortName).join(', ')}.
            </p>
          )}
        </Card>
      )}

      {sim.disruptionImpacts && sim.disruptionImpacts.length > 0 && (
        <Card padding="md" className="space-y-2">
          <h3 className="text-body-lg font-extrabold text-ink">
            Resource capacity under disruptions
          </h3>
          <p className="text-caption text-ink-2">
            Hub baseline → capacity with the configured disruptions.
          </p>
          <ul className="divide-y divide-line text-caption text-ink-2">
            {sim.disruptionImpacts.map(
              ({ hubId, type, baseline, scenario }) => (
                <li
                  key={`${hubId}:${type}`}
                  className="flex flex-wrap justify-between gap-x-4 py-2"
                >
                  <span>
                    {hubs.find(({ id }) => id === hubId)?.shortName ?? hubId} ·{' '}
                    {disruptionSettings[type].label}
                  </span>
                  <span className="font-mono font-bold text-ink">
                    {baseline} → {Number(scenario.toFixed(2))}
                    {type === 'POWER_CAPACITY_REDUCTION' ? ' kW' : ''}
                  </span>
                </li>
              ),
            )}
          </ul>
        </Card>
      )}

      {sim.disruptions && sim.disruptions.length > 0 && (
        <SimulationDisruptionSummary
          disruptions={sim.disruptions}
          hubs={hubs}
        />
      )}

      {!sim.vehicleConcentrationResults && impacts.length > 0 && (
        <CampusHubMap
          hubs={scopedHubs.filter(({ id }) => id in heatmapData)}
          heatmapData={heatmapData}
          variant="heatmap"
          className="h-[420px]"
        />
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Link to="/operator/simulation" search={{ edit: sim.id }}>
          <Button variant="secondary" size="sm">
            Edit Scenario
          </Button>
        </Link>
        <Button variant="primary" size="sm" onClick={onViewRecommendations}>
          View Recommendations →
        </Button>
      </div>
    </div>
  );
}
