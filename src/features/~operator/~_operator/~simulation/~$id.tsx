import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';

import { Button, Callout, PageHeader } from '@/components/ui';
import type { SimulationRecommendation } from '@/types';

import { SimulationAdvisoryView } from './components/simulation-advisory-view';
import { SimulationProgressView } from './components/simulation-progress-view';
import { SimulationResultsView } from './components/simulation-results-view';
import { SimulationStepBar } from './components/simulation-step-bar';
import { getSimulationRun } from './simulation-runs';

export const Route = createFileRoute('/operator/_operator/simulation/$id')({
  component: SimulationResultPage,
});

function SimulationResultPage() {
  const { id } = Route.useParams();
  return <SimulationRunPage key={id} id={id} />;
}

function SimulationRunPage({ id }: { id: string }) {
  const run = getSimulationRun(id);
  const [activeView, setActiveView] = useState<1 | 2 | 3>(1);
  const [furthestView, setFurthestView] = useState<1 | 2 | 3>(1);

  function goTo(view: 1 | 2 | 3) {
    setActiveView(view);
    setFurthestView((current) => (view > current ? view : current));
  }
  const [selectedRec, setSelectedRec] =
    useState<SimulationRecommendation | null>(null);

  return (
    <div>
      <PageHeader
        variant="bar"
        title="What-if Simulation"
        breadcrumb={[
          { label: 'Home', to: '/operator/monitoring' },
          { label: 'Analytics & Config' },
          { label: 'What-if Simulation' },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/operator/simulation" search={run ? { edit: id } : {}}>
              <Button size="sm" variant="secondary">
                {run ? 'Edit Scenario' : 'Configure Simulation'}
              </Button>
            </Link>
            {run?.status === 'COMPLETED' && activeView !== 1 && (
              <Button size="sm" variant="primary" onClick={() => goTo(3)}>
                View Recommendations (
                {run.analysis.recommendations.length +
                  run.analysis.parkingAdvice.length}
                ) →
              </Button>
            )}
          </div>
        }
      />
      <SimulationStepBar
        activeView={activeView}
        allowNavigate={run?.status === 'COMPLETED'}
        maxView={furthestView}
        onSelectView={goTo}
      />
      <div className="space-y-5 p-4 sm:px-6 sm:py-5 lg:px-7">
        {!run && (
          <Callout
            tone="warn"
            title="Run unavailable"
            description="This simulation is no longer available in this browser."
          />
        )}
        {run?.status === 'FAILED' && (
          <Callout
            tone="warn"
            title="Simulation failed"
            description={run.reason}
          />
        )}
        {run?.status === 'COMPLETED' &&
          (activeView === 1 ? (
            <SimulationProgressView
              sim={run.config}
              progressPct={100}
              onViewResults={() => goTo(2)}
            />
          ) : activeView === 3 ? (
            <SimulationAdvisoryView
              simulationId={id}
              recommendations={run.analysis.recommendations}
              parkingAdvice={run.analysis.parkingAdvice}
              hasImpacts={run.analysis.impacts.length > 0}
              selectedRec={selectedRec}
              onBackToResults={() => goTo(2)}
              onSelectRec={setSelectedRec}
              onCloseModal={() => setSelectedRec(null)}
            />
          ) : (
            <SimulationResultsView
              run={run}
              onViewRecommendations={() => goTo(3)}
            />
          ))}
      </div>
    </div>
  );
}
