import type { ReactNode } from 'react';

import { FlaskIcon } from '@/components/icons';
import {
  Button,
  Card,
  CardHeader,
  Input,
  Select,
  Slider,
  Switch,
} from '@/components/ui';
import type { MobilityHub, VehicleConcentration } from '@/types';

import { FOLLOW_UP_MINUTES, type SimulationWindow } from '../simulation-window';

type SimulationConfigCardProps = {
  scenarioName: string;
  demandStartTime: string;
  demandEndTime: string;
  simulationWindow: SimulationWindow | null;
  travelDelta: number;
  chargingDelta: number;
  parkingDelta: number;
  disruptionEditor: ReactNode;
  scopedHubs: MobilityHub[];
  demandHubIds?: string[];
  onDemandHubsChange: (ids: string[] | undefined) => void;
  concentration?: VehicleConcentration;
  onReturnHubChange: (value: string) => void;
  onReturnShareChange: (value: number) => void;
  onApplyPreset: (preset: 'peak' | 'storm' | 'metro' | 'buildup') => void;
  onScenarioNameChange: (val: string) => void;
  onConcentrationToggle: (enabled: boolean) => void;
  onDemandStartTimeChange: (val: string) => void;
  onDemandEndTimeChange: (val: string) => void;
  onTravelDeltaChange: (val: number) => void;
  onChargingDeltaChange: (val: number) => void;
  onParkingDeltaChange: (val: number) => void;
};

export function SimulationConfigForm(props: SimulationConfigCardProps) {
  return (
    <Card padding="md" className="space-y-4 xl:col-span-7">
      <CardHeader
        icon={<FlaskIcon size={20} />}
        tone="navy"
        title="Scenario Configuration"
        description="Configure hypothetical demand and disruption parameters relative to baseline hub telemetry"
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => props.onApplyPreset('peak')}
        >
          ↗ Monday Morning Peak
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => props.onApplyPreset('storm')}
        >
          ☂ Storms / Flooding
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => props.onApplyPreset('metro')}
        >
          ⚑ Metro Station Event
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => props.onApplyPreset('buildup')}
        >
          Vehicle Buildup at Metro
        </Button>
      </div>

      <Input
        label="Scenario Name"
        value={props.scenarioName}
        onChange={(event) => props.onScenarioNameChange(event.target.value)}
      />

      <section className="space-y-3 border-t border-line pt-4">
        <h3 className="text-body-lg font-extrabold text-ink">
          Demand Surge Window
        </h3>
        <p className="text-caption text-ink-3">
          Set when the demand changes apply (ICT).
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Start time"
            type="time"
            value={props.demandStartTime}
            onChange={(event) =>
              props.onDemandStartTimeChange(event.target.value)
            }
          />
          <Input
            label="End time"
            type="time"
            value={props.demandEndTime}
            onChange={(event) =>
              props.onDemandEndTimeChange(event.target.value)
            }
          />
        </div>
        {props.simulationWindow ? (
          <p className="text-caption text-ink-2" aria-live="polite">
            Simulation window {props.simulationWindow.horizonLabel} · Includes{' '}
            {FOLLOW_UP_MINUTES / 60} hours of follow-up.
          </p>
        ) : (
          <p className="text-caption text-danger-700" role="status">
            Enter two different times to set the demand window.
          </p>
        )}
        <Select
          label="Apply to"
          value={props.demandHubIds ? 'selected' : 'all'}
          options={[
            { value: 'all', label: 'All hubs in Simulation Scope' },
            { value: 'selected', label: 'Selected hubs only' },
          ]}
          onChange={(event) =>
            props.onDemandHubsChange(
              event.target.value === 'all'
                ? undefined
                : props.scopedHubs.map(({ id }) => id),
            )
          }
        />
        {props.demandHubIds && (
          <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
            <legend className="mb-2 text-caption font-semibold text-ink">
              Hubs with increased demand
            </legend>
            {props.scopedHubs.map(({ id, shortName }) => (
              <label
                key={id}
                className="inline-flex items-center gap-2 text-caption text-ink"
              >
                <input
                  type="checkbox"
                  checked={props.demandHubIds?.includes(id) ?? false}
                  onChange={(event) => {
                    const current = props.demandHubIds ?? [];
                    props.onDemandHubsChange(
                      event.target.checked
                        ? [...current, id]
                        : current.filter((hubId) => hubId !== id),
                    );
                  }}
                />
                {shortName}
              </label>
            ))}
            {props.demandHubIds.length === 0 && (
              <p className="text-caption text-danger-700" role="status">
                Select at least one hub for the demand change.
              </p>
            )}
          </fieldset>
        )}
      </section>

      <div className="space-y-3 border-t border-line pt-4">
        <div>
          <h3 className="text-body-lg font-extrabold text-ink">
            Hypothetical Conditions
          </h3>
          <p className="text-caption text-ink-3">
            Changes relative to baseline during the demand surge window.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Slider
            label="Travel Demand"
            min={0}
            max={150}
            step={5}
            unit="%"
            value={props.travelDelta}
            onChange={props.onTravelDeltaChange}
          />
          <Slider
            label="Charging Demand"
            min={0}
            max={150}
            step={5}
            unit="%"
            value={props.chargingDelta}
            onChange={props.onChargingDeltaChange}
          />
          <Slider
            label="Parking Demand"
            min={0}
            max={150}
            step={5}
            unit="%"
            value={props.parkingDelta}
            onChange={props.onParkingDeltaChange}
          />
        </div>
      </div>
      <section className="space-y-3 border-t border-line pt-4">
        <Switch
          label="Vehicle Concentration"
          description="Simulate more riders returning vehicles to one hub."
          checked={Boolean(props.concentration)}
          onChange={props.onConcentrationToggle}
        />
        {props.concentration && (
          <div className="space-y-3">
            <p className="text-caption text-ink-3">
              During the demand window, some sample trips that would end at
              another monitored hub return to this hub instead.
            </p>
            {props.scopedHubs.length < 2 ? (
              <p className="text-caption text-danger-700" role="status">
                Select at least two hubs in Simulation Scope.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  label="Return hotspot"
                  value={
                    props.scopedHubs.some(
                      ({ id }) => id === props.concentration?.hubId,
                    )
                      ? props.concentration.hubId
                      : ''
                  }
                  onChange={(event) =>
                    props.onReturnHubChange(event.target.value)
                  }
                  options={[
                    { value: '', label: 'Select a hub' },
                    ...props.scopedHubs.map(({ id, shortName }) => ({
                      value: id,
                      label: shortName,
                    })),
                  ]}
                />
                <Slider
                  label="Share of other hubs’ returns"
                  min={0}
                  max={100}
                  step={5}
                  unit="%"
                  value={props.concentration.returnSharePct}
                  onChange={props.onReturnShareChange}
                />
              </div>
            )}
          </div>
        )}
      </section>
      {props.disruptionEditor}
    </Card>
  );
}
