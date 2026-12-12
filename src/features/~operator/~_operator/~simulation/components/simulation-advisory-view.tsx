import { Link } from '@tanstack/react-router';

import { Badge, Button, Callout, Card, CardRow, Modal } from '@/components/ui';
import type { SimulationRecommendation } from '@/types';

export function SimulationAdvisoryView({
  simulationId,
  recommendations,
  parkingAdvice,
  hasImpacts,
  selectedRec,
  onBackToResults,
  onSelectRec,
  onCloseModal,
}: {
  simulationId: string;
  recommendations: SimulationRecommendation[];
  parkingAdvice: string[];
  hasImpacts: boolean;
  selectedRec: SimulationRecommendation | null;
  onBackToResults: () => void;
  onSelectRec: (rec: SimulationRecommendation) => void;
  onCloseModal: () => void;
}) {
  return (
    <>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-title font-extrabold text-ink">
            Coordination Recommendations
          </h2>
          <Button size="sm" variant="secondary" onClick={onBackToResults}>
            ← Back to Results
          </Button>
        </div>

        {recommendations.length === 0 && parkingAdvice.length === 0 && (
          <Callout
            tone="info"
            title="No recommendation available"
            description={
              hasImpacts
                ? 'No feasible proposal was found within the selected scope and time window.'
                : 'No significant impact was detected.'
            }
          />
        )}
        <div className="space-y-3">
          {recommendations.map((rec) => (
            <Card key={rec.id} padding="md">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-3xl space-y-1">
                  <p className="text-label font-bold uppercase tracking-wider text-primary-700">
                    {rec.targetType === 'SCHEDULING'
                      ? 'SMART CHARGING'
                      : 'VEHICLE REDISTRIBUTION'}
                  </p>
                  <h3 className="text-body-lg font-extrabold text-ink">
                    {rec.title}
                  </h3>
                  <p className="text-body-sm text-ink-2">{rec.summary}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => onSelectRec(rec)}
                  >
                    Review Recommendation →
                  </Button>
                </div>
              </div>
            </Card>
          ))}

          {parkingAdvice.map((advice) => (
            <Card key={advice} padding="md">
              <Badge tone="neutral">Advisory only</Badge>
              <h3 className="text-body-lg font-bold">
                Alternative parking Hub
              </h3>
              <p>{advice}</p>
            </Card>
          ))}
        </div>
      </div>

      <Modal
        open={Boolean(selectedRec)}
        onClose={onCloseModal}
        title={
          selectedRec?.targetType === 'SCHEDULING'
            ? 'Review Charging Plan'
            : 'Review Redistribution Plan'
        }
        size="md"
      >
        {selectedRec ? (
          <div className="space-y-4">
            <Callout
              tone="info"
              title="Review in Operations"
              description="Open the proposal in Module 4 to check current conditions before confirming an action."
            />
            <div className="rounded-md border border-line bg-surface-2 px-4 py-1">
              <CardRow>
                <span className="text-caption text-ink-2">Recommendation</span>
                <span className="text-body-sm font-bold text-ink">
                  {selectedRec.title}
                </span>
              </CardRow>
              <CardRow>
                <span className="text-caption text-ink-2">Target Workflow</span>
                <span className="font-mono text-body-sm font-semibold text-primary-700">
                  {selectedRec.targetType === 'SCHEDULING'
                    ? 'Smart Charging Schedule'
                    : 'Fleet Redistribution'}
                </span>
              </CardRow>
              {selectedRec.expectedWaitReductionPct !== undefined && (
                <CardRow>
                  <span className="text-caption text-ink-2">
                    Expected Impact
                  </span>
                  <span className="font-mono text-body-sm font-bold text-eco-700">
                    -{selectedRec.expectedWaitReductionPct}% Wait Time
                  </span>
                </CardRow>
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={onCloseModal}>
                Cancel
              </Button>
              <Link
                to={
                  selectedRec.targetType === 'SCHEDULING'
                    ? '/operator/smart-charging'
                    : '/operator/redistribution'
                }
                target="_blank"
                rel="noopener noreferrer"
                search={{
                  simulationId: simulationId,
                  recommendationId: selectedRec.id,
                }}
              >
                <Button variant="primary">
                  {selectedRec.targetType === 'SCHEDULING'
                    ? 'Review in Smart Charging'
                    : 'Review in Fleet Redistribution'}{' '}
                  →
                </Button>
              </Link>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
