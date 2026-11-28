import { Link } from '@tanstack/react-router';

import { Badge, Button, Callout, Card, CardRow, Modal } from '@/components/ui';
import type { SimulationRecommendation, SimulationScenario } from '@/types';

import { rememberSimulationReview } from '../../simulation-review';

export function SimulationAdvisoryView({
  sim,
  selectedRec,
  onBackToResults,
  onSelectRec,
  onCloseModal,
}: {
  sim: SimulationScenario;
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

        <p className="text-caption text-ink-2">
          {sim.vehicleConcentration
            ? 'Proposals based on the vehicle concentration model and sample trips.'
            : 'Demo recommendations for the monitored hubs.'}
        </p>
        {sim.recommendations.length === 0 && (
          <Callout
            tone="info"
            title="No recommendation available"
            description={
              sim.vehicleConcentration
                ? 'The model found no transfer with both a vehicle surplus and receiving capacity.'
                : 'The demo has no coordination proposal for this scope.'
            }
          />
        )}
        <div className="space-y-3">
          {sim.recommendations.map((rec) => (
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
                    onClick={() => {
                      rememberSimulationReview(sim.id, rec);
                      onSelectRec(rec);
                    }}
                  >
                    Review Recommendation →
                  </Button>
                </div>
              </div>
            </Card>
          ))}

          {!sim.vehicleConcentration &&
            sim.selectedHubIds.includes('hub-suoi-tien') &&
            sim.selectedHubIds.includes('hub-dorm-a') && (
              <Card padding="md">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="max-w-3xl space-y-1">
                    <p className="text-label font-bold uppercase tracking-wider text-ink-3">
                      PARKING GUIDANCE
                    </p>
                    <h3 className="text-body-lg font-extrabold text-ink">
                      Guide new parking requests to Dormitory Zone A
                    </h3>
                    <p className="text-body-sm text-ink-2">
                      During 08:00–10:00, suggest Zone A instead of Metro after
                      a live capacity check. Keep confirmed bookings unchanged.
                    </p>
                  </div>
                  <Badge tone="neutral">Advisor Only</Badge>
                </div>
              </Card>
            )}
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
                  simulationId: sim.id,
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
