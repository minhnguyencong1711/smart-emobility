const MINUTES_PER_DAY = 24 * 60;

export const FOLLOW_UP_MINUTES = 120;
export const SIMULATION_STEP_MINUTES = 15;

export type SimulationWindow = {
  demandLabel: string;
  horizonLabel: string;
  durationMinutes: number;
};

function parseClockTime(time: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function formatClockTime(minutes: number) {
  const day = Math.floor(minutes / MINUTES_PER_DAY);
  const hours = String(Math.floor((minutes % MINUTES_PER_DAY) / 60)).padStart(
    2,
    '0',
  );
  const minute = String(minutes % 60).padStart(2, '0');
  return `${hours}:${minute}${day ? ` (+${day}d)` : ''}`;
}

export function getSimulationWindow(
  startTime: string,
  endTime: string,
): SimulationWindow | null {
  const start = parseClockTime(startTime);
  const end = parseClockTime(endTime);
  if (start === null || end === null || start === end) return null;

  const demandEnd = end < start ? end + MINUTES_PER_DAY : end;
  const horizonEnd = demandEnd + FOLLOW_UP_MINUTES;
  return {
    demandLabel: `${startTime}–${formatClockTime(demandEnd)}`,
    horizonLabel: `${startTime}–${formatClockTime(horizonEnd)}`,
    durationMinutes: horizonEnd - start,
  };
}
