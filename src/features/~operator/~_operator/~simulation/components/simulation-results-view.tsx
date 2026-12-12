import { Link } from '@tanstack/react-router';

import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
  FlaskIcon,
} from '@/components/icons';
import { CampusHubMap, type HeatmapHubMetric } from '@/components/shared';
import {
  Badge,
  Button,
  Card,
  DataTable,
  StatCard,
  type Column,
} from '@/components/ui';

import type { SimulationRun } from '../simulation-runs';
import { FOLLOW_UP_MINUTES, getSimulationWindow } from '../simulation-window';

import { SimulationDisruptionSummary } from './simulation-disruption-summary';

type HubImpactRow = {
  hubName: string;
  unservedTrips: string;
  parkingSat: string;
  chargingSat: string;
  status: 'CRITICAL' | 'WARNING' | 'STABLE';
};

const IMPACT_COLUMNS: Column<HubImpactRow>[] = [
  {
    key: 'hubName',
    header: 'Hub',
    cell: (r) => (
      <span className="text-caption font-bold text-ink">{r.hubName}</span>
    ),
  },
  {
    key: 'trips',
    header: 'Trips',
    cell: (r) => (
      <span className="whitespace-nowrap font-mono text-caption font-semibold text-ink">
        {r.unservedTrips}
      </span>
    ),
  },
  {
    key: 'parking',
    header: 'Parking',
    cell: (r) => (
      <span className="whitespace-nowrap font-mono text-caption">
        {r.parkingSat}
      </span>
    ),
  },
  {
    key: 'charging',
    header: 'Charging',
    cell: (r) => (
      <span className="whitespace-nowrap font-mono text-caption">
        {r.chargingSat}
      </span>
    ),
  },
  {
    key: 'status',
    header: 'Severity',
    cell: (r) => (
      <Badge
        size="sm"
        tone={
          r.status === 'CRITICAL'
            ? 'danger'
            : r.status === 'WARNING'
              ? 'warn'
              : 'ok'
        }
      >
        {r.status}
      </Badge>
    ),
  },
];

type CompletedRun = Extract<SimulationRun, { status: 'COMPLETED' }>;

const percent = (value: number | null) => (value === null ? '—' : `${value}%`);
const rate = (count: number, total: number) =>
  total ? Math.round((count / total) * 100) : null;

export function SimulationResultsView({
  run,
  onViewRecommendations,
}: {
  run: CompletedRun;
  onViewRecommendations: () => void;
}) {
  const {
    config: sim,
    snapshot: { hubs },
    result,
    analysis,
  } = run;
  const window = getSimulationWindow(sim.demandStartTime, sim.demandEndTime);
  const demandMinutes = Math.round(sim.durationHours * 60) - FOLLOW_UP_MINUTES;
  const demandHubs = new Set(sim.demandHubIds ?? sim.selectedHubIds);
  function summarize(
    steps: CompletedRun['result']['scenario'],
    simulated: boolean,
  ) {
    const ticks = steps.flat();
    const sum = (
      metric:
        | 'unservedRentals'
        | 'rented'
        | 'unparked'
        | 'returnAttempts'
        | 'started'
        | 'waitMinutes',
    ) => ticks.reduce((total, tick) => total + tick[metric], 0);
    const trips = sum('rented') + sum('unservedRentals');
    const parking =
      sum('returnAttempts') +
      (ticks.every((tick) => typeof tick.parkingDemand === 'number')
        ? ticks.reduce((total, tick) => total + tick.parkingDemand, 0)
        : hubs.reduce((total, hub) => {
            const multiplier =
              simulated && demandHubs.has(hub.id)
                ? 1 + (sim.parkingDelta ?? 0) / 100
                : 1;
            return total + Math.floor((demandMinutes * multiplier) / 30);
          }, 0));
    const sessions = sum('started');
    return {
      missed: sum('unservedRentals'),
      trips,
      parking,
      unparked: sum('unparked'),
      wait: sessions
        ? Math.round((sum('waitMinutes') / sessions) * 10) / 10
        : null,
      vehicleRate: rate(sum('unservedRentals'), trips),
      parkingRate: rate(sum('unparked'), parking),
    };
  }
  const baseline = summarize(result.baseline, false);
  const scenario = summarize(result.scenario, true);
  const delta = (before: number | null, after: number | null, unit: string) => {
    if (before === null || after === null) return undefined;
    const difference = Math.round((after - before) * 10) / 10;
    return `${difference > 0 ? '+' : ''}${difference} ${unit}`;
  };
  const heatmapData: Record<string, HeatmapHubMetric> = {};
  const rows: HubImpactRow[] = hubs.map((hub, index) => {
    const findings = analysis.impacts.filter(({ hubId }) => hubId === hub.id);
    const severity = findings.some((item) => item.severity === 'CRITICAL')
      ? 'CRITICAL'
      : findings.length
        ? 'WARNING'
        : 'STABLE';
    const metrics = (steps: CompletedRun['result']['scenario']) => {
      const ticks = steps.map((step) => step[index]);
      const last = ticks[ticks.length - 1];
      return {
        missed: ticks.reduce((total, tick) => total + tick.unservedRentals, 0),
        parking: rate(last.occupied, last.bays),
        charging: rate(
          Math.max(...ticks.map((tick) => tick.activeCharging)),
          last.ports,
        ),
      };
    };
    const before = metrics(result.baseline);
    const after = metrics(result.scenario);
    heatmapData[hub.id] = {
      occupancyPct: after.parking ?? 0,
      parkingPct: after.parking,
      chargingPct: after.charging,
      unservedTrips: after.missed,
      severity: severity === 'STABLE' ? 'NORMAL' : severity,
      note: findings[0]
        ? `${findings[0].kind} · ${findings[0].window} ICT`
        : 'No significant impact',
    };
    return {
      hubName: hub.shortName,
      status: severity,
      unservedTrips: `${before.missed} → ${after.missed}`,
      parkingSat: `${percent(before.parking)} → ${percent(after.parking)}`,
      chargingSat: `${percent(before.charging)} → ${percent(after.charging)}`,
    };
  });
  const shortageBars = [
    {
      label: 'Vehicle shortage',
      before: baseline.vehicleRate,
      after: scenario.vehicleRate,
    },
    {
      label: 'Parking shortage',
      before: baseline.parkingRate,
      after: scenario.parkingRate,
    },
  ];
  const chartMax = Math.max(
    1,
    ...shortageBars.flatMap(({ before, after }) => [before ?? 0, after ?? 0]),
  );
  return (
    <div className="space-y-5">
      <div className="rounded-md border border-line bg-surface px-4 py-2 text-caption font-medium text-ink-2">
        <strong className="font-mono text-ink">{sim.name}</strong> ·{' '}
        {run.snapshot.source === 'sample' ? 'Sample data' : 'Live snapshot'} ·{' '}
        {hubs.length} Selected Hubs · Demand varies by Hub and time of day ·{' '}
        {window?.horizonLabel} ICT · Step: {sim.timeStepMins} minutes
      </div>

      {sim.disruptions && sim.disruptions.length > 0 && (
        <SimulationDisruptionSummary
          disruptions={sim.disruptions}
          hubs={hubs}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Unserved Trip Requests"
          value={scenario.missed}
          badgeText={delta(baseline.missed, scenario.missed, 'requests')}
          badgeTone="danger"
          icon={<AlertTriangleIcon size={18} />}
          iconTone="danger"
          footerLeft={`Baseline: ${baseline.missed} requests`}
          footerRight="trip requests"
        />
        <StatCard
          title="Average Charging Wait"
          value={scenario.wait ?? '—'}
          denominator="min"
          badgeText={delta(baseline.wait, scenario.wait, 'min')}
          badgeTone="warn"
          icon={<ClockIcon size={18} />}
          iconTone="warn"
          footerLeft={`Baseline: ${baseline.wait === null ? '—' : `${baseline.wait} min`}`}
          footerRight="completed wait obs."
        />
        <StatCard
          title="Vehicle Shortage Rate"
          value={percent(scenario.vehicleRate)}
          badgeText={delta(baseline.vehicleRate, scenario.vehicleRate, 'pp')}
          badgeTone="danger"
          icon={<FlaskIcon size={18} />}
          iconTone="danger"
          footerLeft={`Baseline: ${percent(baseline.vehicleRate)}`}
          footerRight={`${scenario.missed} / ${scenario.trips} trip requests`}
        />
        <StatCard
          title="Parking Shortage Rate"
          value={percent(scenario.parkingRate)}
          badgeText={delta(baseline.parkingRate, scenario.parkingRate, 'pp')}
          badgeTone="warn"
          icon={<CheckCircleIcon size={18} />}
          iconTone="warn"
          footerLeft={`Baseline: ${percent(baseline.parkingRate)}`}
          footerRight={`${scenario.unparked} / ${scenario.parking} parking req.`}
        />
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-12">
        <div className="xl:col-span-6">
          <CampusHubMap
            hubs={hubs}
            heatmapData={heatmapData}
            variant="heatmap"
            className="h-[520px]"
          />
        </div>

        <div className="space-y-4 xl:col-span-6">
          <Card padding="md" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-body-lg font-extrabold text-ink">
                Baseline vs Simulated Shortages
              </h3>
              <div className="flex items-center gap-3 text-caption font-semibold">
                <span className="inline-flex items-center gap-1 text-ink-3">
                  <span className="size-2.5 rounded-xs bg-surface-3" />
                  Baseline
                </span>
                <span className="inline-flex items-center gap-1 text-primary-700">
                  <span className="size-2.5 rounded-xs bg-primary" />
                  Simulated
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6 rounded-md border border-line bg-surface-2 p-4">
              {shortageBars.map(({ label, before, after }) => (
                <div className="flex flex-col items-center" key={label}>
                  <div className="flex h-28 items-end gap-3">
                    <div className="flex flex-col items-center gap-1">
                      <span className="font-mono text-[11px] font-bold text-ink-2">
                        {percent(before)}
                      </span>
                      <div
                        className="w-8 rounded-t-xs bg-line-strong"
                        style={{ height: ((before ?? 0) / chartMax) * 80 }}
                      />
                    </div>
                    <div className="flex flex-col items-center gap-1">
                      <span className="font-mono text-[11px] font-bold text-primary-700">
                        {percent(after)}
                      </span>
                      <div
                        className="w-8 rounded-t-xs bg-primary"
                        style={{ height: ((after ?? 0) / chartMax) * 80 }}
                      />
                    </div>
                  </div>
                  <p className="mt-2 text-caption font-semibold text-ink">
                    {label}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          <DataTable
            columns={IMPACT_COLUMNS}
            rows={rows}
            rowKey={(r) => r.hubName}
            caption="Hub Impact Breakdown"
            responsiveStack={false}
          />

          <div className="flex justify-end gap-2">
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
      </div>
    </div>
  );
}
