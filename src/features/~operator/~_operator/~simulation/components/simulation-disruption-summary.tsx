import type { MobilityHub, SimulationDisruption } from '@/types';

import { disruptionSettings } from '../disruption-config';

export function SimulationDisruptionSummary({
  disruptions,
  hubs,
}: {
  disruptions: SimulationDisruption[];
  hubs: MobilityHub[];
}) {
  return (
    <div className="rounded-md border border-line bg-surface p-3">
      <h3 className="text-caption font-bold text-ink">
        Configured disruptions
      </h3>
      {disruptions.length > 0 && (
        <p className="mt-1 text-caption text-ink-2">
          Applies throughout the simulation window.
        </p>
      )}
      {disruptions.length === 0 ? (
        <p className="mt-1 text-caption text-ink-2">No Disruption</p>
      ) : (
        <ul className="mt-1 divide-y divide-line text-caption text-ink-2">
          {disruptions.map(({ hubId, type, amount }) => (
            <li
              key={`${hubId}:${type}`}
              className="flex flex-wrap justify-between gap-x-3 py-1.5"
            >
              <span>
                {hubs.find(({ id }) => id === hubId)?.shortName ?? hubId}
                {' · '}
                {disruptionSettings[type].label}
              </span>
              <span className="font-mono tabular-nums">
                {amount}
                {type === 'POWER_CAPACITY_REDUCTION' ? '%' : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
