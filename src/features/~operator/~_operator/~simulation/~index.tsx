import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { PageHeader } from '@/components/ui';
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
import {
  FOLLOW_UP_MINUTES,
  getSimulationWindow,
  SIMULATION_STEP_MINUTES,
} from './simulation-window';
import {
  recommendVehicleRebalance,
  simulateVehicleConcentration,
} from './vehicle-concentration';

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
  return <SimulationConfigPage key={edit} previous={previous} />;
}

function SimulationConfigPage({ previous }: { previous?: SimulationScenario }) {
  const navigate = useNavigate();
  const { hubs, policyConfig, createSimulationScenario } = useMobilityStore();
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
  const [staleDataDemo, setStaleDataDemo] = useState(false);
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

  function handleLaunchSandbox() {
    if (
      !window ||
      disruptionErrors.size > 0 ||
      demandHubs.length === 0 ||
      invalidConcentration
    )
      return;
    if (selectedHubIds.length === 0) {
      pushToast({
        tone: 'warn',
        title: 'Select at least 1 hub',
        description: 'Choose one or more mobility hubs in Simulation Scope.',
      });
      return;
    }

    const id = `sim-${Date.now()}`;
    const scenario: SimulationScenario = {
      id,
      name: scenarioName,
      type: concentration ? 'VEHICLE_IMBALANCE' : scenarioType,
      selectedHubIds,
      demandHubIds,
      chargingDelta,
      parkingDelta,
      disruptions,
      disruptionImpacts: calculateDisruptionImpacts(disruptions, scopedHubs),
      demandMultiplier: +(1 + travelDelta / 100).toFixed(2),
      demandStartTime,
      demandEndTime,
      durationHours: window.durationMinutes / 60,
      timeStepMins: SIMULATION_STEP_MINUTES,
      status: 'RUNNING',
      utilizationRatePct: 91.4,
      avgWaitingTimeMins: 22,
      recommendations: [
        {
          id: `rec-sc-${Date.now()}`,
          title: 'Move 4 flexible charging sessions to 10:00–12:00',
          targetType: 'SCHEDULING',
          hubId: 'hub-suoi-tien',
          proposedWindow: '10:00–12:00',
          summary:
            'At Suoi Tien Metro, shift these sessions from 08:00–10:00 to reduce peak congestion. Operations must verify booking constraints before applying.',
          expectedWaitReductionPct: 24,
        },
        {
          id: `rec-rd-${Date.now()}`,
          title: 'Transfer 8 vehicles from Dormitory Zone B to Metro',
          targetType: 'REDISTRIBUTION',
          sourceHubId: 'hub-dorm-b',
          destinationHubId: 'hub-suoi-tien',
          vehicleCount: 8,
          summary:
            'Propose arrival before 08:00 to support the morning peak. Confirm eligible vehicles, transport time, and destination capacity in Fleet Redistribution.',
          expectedWaitReductionPct: 34,
        },
      ],
    };
    if (concentration) {
      const results = simulateVehicleConcentration({
        hubs: scopedHubs,
        configuration: concentration,
        minutes: window.durationMinutes - FOLLOW_UP_MINUTES,
        demandHubIds: demandHubs.map(({ id }) => id),
        travelMultiplier: scenario.demandMultiplier,
        disruptions,
      });
      scenario.vehicleConcentration = concentration;
      scenario.vehicleConcentrationResults = results;
      scenario.recommendations = recommendVehicleRebalance(
        results,
        scopedHubs,
        concentration.hubId,
      );
    }
    scenario.recommendations = scenario.recommendations.filter((rec) =>
      rec.targetType === 'SCHEDULING'
        ? selectedHubIds.includes(rec.hubId)
        : selectedHubIds.includes(rec.sourceHubId) &&
          selectedHubIds.includes(rec.destinationHubId),
    );
    createSimulationScenario(scenario);
    setReviewModalOpen(false);
    navigate({ to: '/operator/simulation/$id', params: { id } });
  }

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
            staleDataDemo={staleDataDemo}
            reviewModalOpen={reviewModalOpen}
            onToggleHub={toggleHub}
            onToggleStaleData={() => setStaleDataDemo((v) => !v)}
            onRefreshSampleData={() => {
              setStaleDataDemo(false);
              pushToast({
                tone: 'info',
                title: 'Baseline snapshot refreshed',
                description: 'Latest operational baseline captured.',
              });
            }}
            onOpenReviewModal={() => setReviewModalOpen(true)}
            onCloseReviewModal={() => setReviewModalOpen(false)}
            onLaunchSandbox={handleLaunchSandbox}
          />
        </div>
      </div>
    </div>
  );
}
