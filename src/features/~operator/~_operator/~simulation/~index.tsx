import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { PageHeader } from '@/components/ui';
import {
  DEFAULT_POLICY_CONFIG,
  INITIAL_CHARGING_POINTS,
  INITIAL_HUBS,
} from '@/data';
import { useMobilityStore, useToastStore } from '@/stores';
import type { SimulationScenario, SimulationScenarioType } from '@/types';

import { SimulationConfigForm } from './components/simulation-config-form';
import { SimulationDisruptionEditor } from './components/simulation-disruption-editor';
import { SimulationScopePanel } from './components/simulation-scope-panel';
import { SimulationStepBar } from './components/simulation-step-bar';
import {
  calculateDisruptionImpacts,
  validateDisruptions,
  type DisruptionDraft,
} from './disruption-config';
import { analyzeSimulation, simulate } from './simulation-engine';
import {
  getSimulationRun,
  listSimulationRuns,
  saveSimulationRun,
} from './simulation-runs';
import {
  getSimulationWindow,
  SIMULATION_STEP_MINUTES,
} from './simulation-window';

export const Route = createFileRoute('/operator/_operator/simulation/')({
  validateSearch: (search: Record<string, unknown>): { edit?: string } =>
    typeof search.edit === 'string' ? { edit: search.edit } : {},
  component: SimulationConfigRoute,
});

function SimulationConfigRoute() {
  const { edit } = Route.useSearch();
  const previous = useMobilityStore((state) =>
    state.simulations.find((scenario) => scenario.id === edit),
  );
  const run = edit ? getSimulationRun(edit) : undefined;
  return (
    <SimulationConfigPage
      key={edit}
      previous={run?.config ?? previous}
      scenarioId={run?.scenarioId}
      initialSource={run?.snapshot.source}
    />
  );
}

function SimulationConfigPage({
  previous,
  scenarioId,
  initialSource = 'sample',
}: {
  previous?: SimulationScenario;
  scenarioId?: string;
  initialSource?: 'live' | 'sample';
}) {
  const navigate = useNavigate();
  const { hubs: currentHubs, policyConfig: currentPolicy } = useMobilityStore();
  const [source, setSource] = useState(initialSource);
  const sample = source === 'sample';
  const [busy, setBusy] = useState(false);
  const hubs = sample ? INITIAL_HUBS : currentHubs;
  const policyConfig = sample ? DEFAULT_POLICY_CONFIG : currentPolicy;
  const pushToast = useToastStore((s) => s.pushToast);

  const [scenarioName, setScenarioName] = useState(
    previous?.name ?? 'Monday Morning Peak',
  );
  const [scenarioType, setScenarioType] = useState<SimulationScenarioType>(
    previous?.type === 'VEHICLE_IMBALANCE'
      ? 'DEMAND_SURGE'
      : (previous?.type ?? 'DEMAND_SURGE'),
  );
  const [concentrationEnabled, setConcentrationEnabled] = useState(
    Boolean(
      previous?.vehicleConcentration || previous?.type === 'VEHICLE_IMBALANCE',
    ),
  );
  const [demandStartTime, setDemandStartTime] = useState(
    previous?.demandStartTime ?? '07:00',
  );
  const [demandEndTime, setDemandEndTime] = useState(
    previous?.demandEndTime ?? '09:00',
  );
  const window = getSimulationWindow(demandStartTime, demandEndTime);
  const [travelDelta, setTravelDelta] = useState(
    Math.round(((previous?.demandMultiplier ?? 1.8) - 1) * 100),
  );
  const [chargingDelta, setChargingDelta] = useState(
    previous?.chargingDelta ?? 40,
  );
  const [parkingDelta, setParkingDelta] = useState(
    previous?.parkingDelta ?? 30,
  );
  const [disruptionDrafts, setDisruptionDrafts] = useState<DisruptionDraft[]>(
    () =>
      (previous?.disruptions ?? []).map((item, index) => ({
        ...item,
        id: `saved-${index}`,
        amount: String(item.amount),
      })),
  );
  const [selectedHubIds, setSelectedHubIds] = useState<string[]>(
    previous?.selectedHubIds ?? ['hub-suoi-tien', 'hub-dorm-a', 'hub-dorm-b'],
  );
  const [reviewModalOpen, setReviewModalOpen] = useState(false);

  const [demandHubIds, setDemandHubIds] = useState<string[] | undefined>(
    previous?.demandHubIds,
  );
  const [returnHubId, setReturnHubId] = useState(
    previous?.vehicleConcentration?.hubId ?? 'hub-suoi-tien',
  );
  const [returnSharePct, setReturnSharePct] = useState(
    previous?.vehicleConcentration?.returnSharePct ?? 75,
  );
  const scopedHubs = hubs.filter((hub) => selectedHubIds.includes(hub.id));
  const concentration = concentrationEnabled
    ? { hubId: returnHubId, returnSharePct }
    : undefined;
  const invalidConcentration = Boolean(
    concentration &&
    (scopedHubs.length < 2 || !scopedHubs.some(({ id }) => id === returnHubId)),
  );
  const demandHubs = scopedHubs.filter(
    (hub) => !demandHubIds || demandHubIds.includes(hub.id),
  );
  const disruptionErrors = validateDisruptions(disruptionDrafts, scopedHubs);
  const disruptions = disruptionDrafts.map(({ hubId, type, amount }) => ({
    hubId,
    type,
    amount: Number(amount),
  }));

  function toggleHub(id: string) {
    if (selectedHubIds.includes(id)) {
      setDemandHubIds((current) => current?.filter((hubId) => hubId !== id));
    }
    setSelectedHubIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function applyPreset(preset: 'peak' | 'storm' | 'metro' | 'buildup') {
    setConcentrationEnabled(preset === 'buildup');
    if (preset === 'peak') {
      setScenarioName('Monday Morning Peak');
      setScenarioType('DEMAND_SURGE');
      setDemandStartTime('07:00');
      setDemandEndTime('09:00');
      setTravelDelta(80);
      setChargingDelta(40);
      setParkingDelta(30);
      setDisruptionDrafts([]);
    } else if (preset === 'storm') {
      setScenarioName('Storms / Flooding');
      setScenarioType('CHARGER_FAILURE');
      setDemandStartTime('16:00');
      setDemandEndTime('19:00');
      setTravelDelta(25);
      setChargingDelta(60);
      setParkingDelta(50);
      const hub = scopedHubs.find(
        ({ chargerPortsActive }) => chargerPortsActive > 0,
      );
      setDisruptionDrafts(
        hub
          ? [
              {
                id: 'storm-preset',
                hubId: hub.id,
                type: 'CHARGING_PORTS_OFFLINE',
                amount: String(Math.min(2, hub.chargerPortsActive)),
              },
            ]
          : [],
      );
    } else if (preset === 'buildup') {
      setScenarioName('Vehicle Buildup at Metro');
      setScenarioType('DEMAND_SURGE');
      setSelectedHubIds(['hub-suoi-tien', 'hub-dorm-a', 'hub-dorm-b']);
      setDemandHubIds(undefined);
      setDemandStartTime('17:00');
      setDemandEndTime('19:00');
      setTravelDelta(0);
      setChargingDelta(0);
      setParkingDelta(0);
      setReturnHubId('hub-suoi-tien');
      setReturnSharePct(75);
      setDisruptionDrafts([]);
    } else {
      setScenarioName('Metro Station Event');
      setScenarioType('PARKING_OVERLOAD');
      setDemandStartTime('17:00');
      setDemandEndTime('19:00');
      setTravelDelta(95);
      setChargingDelta(55);
      setParkingDelta(85);
      setDisruptionDrafts([]);
    }
  }

  async function handleLaunchSandbox() {
    const report = (description: string) =>
      pushToast({
        tone: 'warn',
        title: 'Simulation could not start',
        description,
      });
    if (busy) return;
    if (
      !scenarioName.trim() ||
      !window ||
      invalidConcentration ||
      [travelDelta, chargingDelta, parkingDelta].some(
        (value) => !Number.isInteger(value) || value < 0 || value > 150,
      ) ||
      (concentration &&
        (!Number.isInteger(returnSharePct) ||
          returnSharePct < 0 ||
          returnSharePct > 100))
    ) {
      report(
        'Enter a scenario name, a valid demand window and valid percentages.',
      );
      return;
    }
    setBusy(true);
    try {
      let state = useMobilityStore.getState();
      if (!sample && Date.now() - (state.lastSuccessfulSyncAt ?? 0) > 30_000) {
        await state.hydrateFromBackend();
        state = useMobilityStore.getState();
      }
      if (!sample && Date.now() - (state.lastSuccessfulSyncAt ?? 0) > 30_000) {
        report(
          'Live data is stale or unavailable. Retry or select Sample data.',
        );
        return;
      }
      const sourceHubs = (sample ? INITIAL_HUBS : state.hubs).filter((hub) =>
        selectedHubIds.includes(hub.id),
      );
      if (
        !sourceHubs.length ||
        sourceHubs.length !== selectedHubIds.length ||
        !demandHubs.length ||
        demandHubIds?.some((id) => !selectedHubIds.includes(id)) ||
        validateDisruptions(disruptionDrafts, sourceHubs).size
      ) {
        report(
          'Check the selected hubs, demand scope and disruption limits against the latest data.',
        );
        return;
      }
      const invalidHub = sourceHubs.find((hub) =>
        [
          hub.sharedEvsReady,
          hub.coreBaysOccupied,
          hub.coreBaysTotal,
          hub.bufferBaysOccupied,
          hub.bufferBaysTotal,
          hub.reservedInboundBays,
          hub.chargerPortsActive,
          hub.gridMaxKw,
        ].some((value) => !Number.isFinite(value) || value < 0),
      );
      if (invalidHub) {
        report(
          `Missing or invalid operational data for ${invalidHub.shortName}. Retry or select Sample data.`,
        );
        return;
      }
      const id = crypto.randomUUID();
      const snapshot = structuredClone({
        capturedAt: Date.now(),
        source: sample ? ('sample' as const) : ('live' as const),
        hubs: sourceHubs,
        chargingPoints: (sample
          ? INITIAL_CHARGING_POINTS
          : state.chargingPoints
        ).filter((point) => selectedHubIds.includes(point.hubId)),
        policy: sample ? DEFAULT_POLICY_CONFIG : state.policyConfig,
      });
      const config: SimulationScenario = {
        id,
        name: scenarioName.trim(),
        type: concentration ? 'VEHICLE_IMBALANCE' : scenarioType,
        selectedHubIds,
        demandHubIds,
        chargingDelta,
        parkingDelta,
        disruptions,
        disruptionImpacts: calculateDisruptionImpacts(disruptions, sourceHubs),
        demandMultiplier: 1 + travelDelta / 100,
        demandStartTime,
        demandEndTime,
        durationHours: window.durationMinutes / 60,
        timeStepMins: SIMULATION_STEP_MINUTES,
        status: 'DRAFT',
        vehicleConcentration: concentration,
        recommendations: [],
      };
      const run = {
        version: 1 as const,
        id,
        scenarioId: scenarioId ?? crypto.randomUUID(),
        snapshot,
        config,
      };
      try {
        const result = simulate(snapshot, config);
        const analysis = analyzeSimulation(
          snapshot,
          result,
          demandStartTime,
          config.timeStepMins,
        );
        saveSimulationRun({ ...run, status: 'COMPLETED', result, analysis });
      } catch (error) {
        saveSimulationRun({
          ...run,
          status: 'FAILED',
          reason: error instanceof Error ? error.message : 'Simulation failed.',
        });
      }
      setReviewModalOpen(false);
      void navigate({ to: '/operator/simulation/$id', params: { id } });
    } finally {
      setBusy(false);
    }
  }

  const recentRuns = listSimulationRuns();

  return (
    <div className="flex flex-col">
      <PageHeader
        variant="bar"
        title="What-if Simulation"
        breadcrumb={[
          { label: 'Home', to: '/operator/monitoring' },
          { label: 'Analytics & Config' },
          { label: 'What-if Simulation' },
        ]}
      />
      <SimulationStepBar activeView={0} />
      <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
        <label className="text-body-sm">
          Data source{' '}
          <select
            value={sample ? 'sample' : 'live'}
            onChange={(event) =>
              setSource(event.target.value === 'sample' ? 'sample' : 'live')
            }
          >
            <option value="live">Live snapshot</option>
            <option value="sample">Sample data</option>
          </select>
        </label>
        {busy && <span role="status">Preparing simulation…</span>}
        {recentRuns.length > 0 && (
          <details className="text-body-sm">
            <summary className="cursor-pointer font-semibold">
              Recent runs
            </summary>
            <ul className="mt-2 space-y-1">
              {recentRuns.map((run) => (
                <li key={run.id}>
                  <Link
                    className="underline"
                    to="/operator/simulation/$id"
                    params={{ id: run.id }}
                  >
                    {run.config.name} ·{' '}
                    {new Date(run.snapshot.capturedAt).toLocaleString('en-GB', {
                      timeZone: 'Asia/Ho_Chi_Minh',
                    })}{' '}
                    ICT · {run.status}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className="space-y-5 p-4 sm:px-6 sm:py-5 lg:px-7">
        <div className="grid items-start gap-5 xl:grid-cols-12">
          <SimulationConfigForm
            scenarioName={scenarioName}
            demandStartTime={demandStartTime}
            demandEndTime={demandEndTime}
            simulationWindow={window}
            scopedHubs={scopedHubs}
            demandHubIds={demandHubIds}
            concentration={concentration}
            onReturnHubChange={setReturnHubId}
            onReturnShareChange={setReturnSharePct}
            onDemandHubsChange={setDemandHubIds}
            travelDelta={travelDelta}
            chargingDelta={chargingDelta}
            parkingDelta={parkingDelta}
            onApplyPreset={applyPreset}
            onScenarioNameChange={setScenarioName}
            onConcentrationToggle={setConcentrationEnabled}
            onDemandStartTimeChange={setDemandStartTime}
            onDemandEndTimeChange={setDemandEndTime}
            onTravelDeltaChange={setTravelDelta}
            onChargingDeltaChange={setChargingDelta}
            onParkingDeltaChange={setParkingDelta}
            disruptionEditor={
              <SimulationDisruptionEditor
                hubs={scopedHubs}
                drafts={disruptionDrafts}
                errors={disruptionErrors}
                onChange={setDisruptionDrafts}
              />
            }
          />
          <SimulationScopePanel
            hubs={hubs}
            policyConfig={policyConfig}
            scenarioName={scenarioName}
            simulationWindow={window}
            demandHubs={demandHubs}
            concentration={concentration}
            invalidConcentration={invalidConcentration}
            travelDelta={travelDelta}
            chargingDelta={chargingDelta}
            parkingDelta={parkingDelta}
            selectedHubIds={selectedHubIds}
            disruptions={disruptions}
            hasInvalidDisruptions={disruptionErrors.size > 0}
            busy={busy}
            reviewModalOpen={reviewModalOpen}
            onToggleHub={toggleHub}
            onOpenReviewModal={() => setReviewModalOpen(true)}
            onCloseReviewModal={() => setReviewModalOpen(false)}
            onLaunchSandbox={handleLaunchSandbox}
          />
        </div>
      </div>
    </div>
  );
}
