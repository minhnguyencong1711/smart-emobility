import type { SimulationRecommendation } from '@/types';

import { getSimulationRun } from './~simulation/simulation-runs';

type SimulationReviewSearch = {
  simulationId?: string;
  recommendationId?: string;
};

export function readSimulationReviewSearch(
  search: Record<string, unknown>,
): SimulationReviewSearch {
  return {
    simulationId:
      typeof search.simulationId === 'string' ? search.simulationId : undefined,
    recommendationId:
      typeof search.recommendationId === 'string'
        ? search.recommendationId
        : undefined,
  };
}

const REVIEW_STORAGE_KEY = 'emobility_simulation_reviews';

type StoredReview = {
  simulationId: string;
  recommendation: SimulationRecommendation;
};

function readStoredReviews(): StoredReview[] {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(REVIEW_STORAGE_KEY) ?? '[]',
    );
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

export function getStoredSimulationReview(search: SimulationReviewSearch) {
  if (!search.simulationId || !search.recommendationId) return undefined;
  const run = getSimulationRun(search.simulationId);
  if (run?.status === 'COMPLETED') {
    return run.analysis.recommendations.find(
      ({ id }) => id === search.recommendationId,
    );
  }
  return readStoredReviews().find(
    (item) =>
      item?.simulationId === search.simulationId &&
      item.recommendation?.id === search.recommendationId,
  )?.recommendation;
}
