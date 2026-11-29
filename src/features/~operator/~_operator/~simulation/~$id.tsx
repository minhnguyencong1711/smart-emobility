import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';

import { Button, PageHeader } from '@/components/ui';
import { useInterval } from '@/hooks';
import { useMobilityStore } from '@/stores';
import type { SimulationRecommendation } from '@/types';

import { SimulationAdvisoryView } from './components/simulation-advisory-view';
import { SimulationProgressView } from './components/simulation-progress-view';
import { SimulationResultsView } from './components/simulation-results-view';
import { SimulationStepBar } from './components/simulation-step-bar';

export const Route = createFileRoute('/operator/_operator/simulation/$id')({
  component: SimulationResultPage,
});

function SimulationResultPage() {
  const { id } = Route.useParams();
  const { simulations, hubs } = useMobilityStore();

  const sim = simulations.find((s) => s.id === id) ?? simulations[0];

  const [activeView, setActiveView] = useState<1 | 2 | 3>(
    sim.status === 'RUNNING' ? 1 : 2,
  );
  const [progressPct, setProgressPct] = useState(
    sim.status === 'RUNNING' ? 60 : 100,
  );
  const [selectedRec, setSelectedRec] =
    useState<SimulationRecommendation | null>(null);

  useInterval(
    () => setProgressPct((prev) => (prev >= 100 ? 100 : prev + 20)),
    activeView === 1 && progressPct < 100 ? 800 : null,
  );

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
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/operator/simulation" search={{ edit: sim.id }}>
              <Button size="sm" variant="secondary">
                Edit Scenario
              </Button>
            </Link>
            <Button
              size="sm"
              variant="primary"
              onClick={() => setActiveView(3)}
            >
              View Recommendations ({sim.recommendations.length}) →
            </Button>
          </div>
        }
      />

      <SimulationStepBar
        activeView={activeView}
        allowNavigate
        onSelectView={setActiveView}
      />

      <div className="space-y-5 p-4 sm:px-6 sm:py-5 lg:px-7">
        {activeView === 1 ? (
          <SimulationProgressView
            sim={sim}
            progressPct={progressPct}
            onViewResults={() => setActiveView(2)}
          />
        ) : null}

        {activeView === 2 ? (
          <SimulationResultsView
            sim={sim}
            hubs={hubs}
            onViewRecommendations={() => setActiveView(3)}
          />
        ) : null}

        {activeView === 3 ? (
          <SimulationAdvisoryView
            sim={sim}
            selectedRec={selectedRec}
            onBackToResults={() => setActiveView(2)}
            onSelectRec={setSelectedRec}
            onCloseModal={() => setSelectedRec(null)}
          />
        ) : null}
      </div>
    </div>
  );
}
