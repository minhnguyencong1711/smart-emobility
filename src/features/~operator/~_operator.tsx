import { createFileRoute, Navigate, Outlet } from '@tanstack/react-router';

import { OperatorShell } from '@/components/layout';
import { useAuthStore } from '@/stores';

export const Route = createFileRoute('/operator/_operator')({
  component: OperatorLayoutRoute,
});

function OperatorLayoutRoute() {
  const { isAuthenticated, user } = useAuthStore();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (user.role === 'STUDENT') {
    return <Navigate to="/student/vehicles" replace />;
  }

  return (
    <OperatorShell>
      <Outlet />
    </OperatorShell>
  );
}
