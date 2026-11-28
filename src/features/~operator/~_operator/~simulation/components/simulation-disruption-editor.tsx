import { Button, Input, Select } from '@/components/ui';
import type { MobilityHub, SimulationDisruptionType } from '@/types';

import { disruptionSettings, type DisruptionDraft } from '../disruption-config';

const types = Object.keys(disruptionSettings) as SimulationDisruptionType[];

export function SimulationDisruptionEditor({
  hubs,
  drafts,
  errors,
  onChange,
}: {
  hubs: MobilityHub[];
  drafts: DisruptionDraft[];
  errors: ReadonlyMap<string, string>;
  onChange: (drafts: DisruptionDraft[]) => void;
}) {
  function update(id: string, patch: Partial<DisruptionDraft>) {
    onChange(
      drafts.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)),
    );
  }

  return (
    <section className="space-y-3 border-t border-line pt-4">
      <h3 className="text-body-lg font-extrabold text-ink">
        Infrastructure Disruption
      </h3>
      <p className="text-caption text-ink-3">
        Configure disruptions that apply for the entire simulation.
      </p>
      {drafts.length === 0 && (
        <p className="text-caption text-ink-2">No Disruption</p>
      )}
      {hubs.length === 0 && (
        <p className="text-caption text-ink-2">
          Select a hub in Simulation Scope to add a disruption.
        </p>
      )}
      {drafts.map((draft, index) => {
        const hub = hubs.find(({ id }) => id === draft.hubId);
        const settings = disruptionSettings[draft.type];
        const limit = hub ? settings.limit(hub) : 0;
        const amount = Number(draft.amount);
        const error = errors.get(draft.id);

        return (
          <fieldset
            key={draft.id}
            className="min-w-0 space-y-3 rounded-md border border-line p-3"
          >
            <legend className="px-1 text-caption font-semibold text-ink">
              Disruption {index + 1}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              <Select
                label="Affected Hub"
                value={hub?.id ?? ''}
                options={[
                  { value: '', label: 'Select hub' },
                  ...hubs.map(({ id, shortName }) => ({
                    value: id,
                    label: shortName,
                  })),
                ]}
                onChange={(event) =>
                  update(draft.id, { hubId: event.target.value })
                }
              />
              <Select
                label="Disruption Type"
                value={draft.type}
                options={types.map((type) => ({
                  value: type,
                  label: disruptionSettings[type].label,
                }))}
                onChange={(event) =>
                  update(draft.id, {
                    type: event.target.value as SimulationDisruptionType,
                    amount: '',
                  })
                }
              />
            </div>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div className="w-full sm:max-w-64">
                <Input
                  label={settings.field}
                  type="number"
                  min={1}
                  max={limit}
                  step={1}
                  value={draft.amount}
                  disabled={limit < 1}
                  onChange={(event) =>
                    update(draft.id, { amount: event.target.value })
                  }
                />
                {hub && limit > 0 && (
                  <p className="mt-1 text-caption text-ink-2">
                    {draft.type === 'POWER_CAPACITY_REDUCTION'
                      ? `Baseline: ${hub.gridMaxKw} kW${!error ? ` → ${+(hub.gridMaxKw * (1 - amount / 100)).toFixed(2)} kW` : ''}`
                      : `Up to ${limit} at this hub`}
                  </p>
                )}
                {error && (
                  <p
                    className="mt-1 text-caption text-danger-700"
                    role="status"
                  >
                    {error}
                  </p>
                )}
              </div>
              <Button
                size="sm"
                variant="danger"
                className="ml-auto"
                aria-label={`Remove disruption ${index + 1}`}
                onClick={() =>
                  onChange(drafts.filter(({ id }) => id !== draft.id))
                }
              >
                Remove
              </Button>
            </div>
          </fieldset>
        );
      })}
      <Button
        size="sm"
        variant="secondary"
        disabled={hubs.length === 0}
        onClick={() =>
          onChange([
            ...drafts,
            {
              id: crypto.randomUUID(),
              hubId: hubs[0].id,
              type: 'VEHICLES_UNAVAILABLE',
              amount: '',
            },
          ])
        }
      >
        + Add disruption
      </Button>
    </section>
  );
}
