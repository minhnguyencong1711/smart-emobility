import type { SimulationRecommendation } from '@/types';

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

export function rememberSimulationReview(
  simulationId: string,
  recommendation: SimulationRecommendation,
) {
  try {
    const previous = readStoredReviews().filter(
      (item) =>
        item?.simulationId !== simulationId ||
        item.recommendation?.id !== recommendation.id,
    );
    localStorage.setItem(
      REVIEW_STORAGE_KEY,
      JSON.stringify(
        [{ simulationId, recommendation }, ...previous].slice(0, 20),
      ),
    );
  } catch {
    // Review remains available in the originating tab's in-memory store.
  }
}

export function getStoredSimulationReview(search: SimulationReviewSearch) {
  if (!search.simulationId || !search.recommendationId) return undefined;
  return readStoredReviews().find(
    (item) =>
      item?.simulationId === search.simulationId &&
      item.recommendation?.id === search.recommendationId,
  )?.recommendation;
}
