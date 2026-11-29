import { createFileRoute, Navigate, Outlet } from '@tanstack/react-router';

import { StudentShell } from '@/components/layout';
import { useAuthStore } from '@/stores';

export const Route = createFileRoute('/student/_student')({
  component: StudentLayoutRoute,
});

function StudentLayoutRoute() {
  const { isAuthenticated, user } = useAuthStore();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (user.role === 'FIELD_CREW') {
    return <Navigate to="/operator/redistribution" replace />;
  }

  if (user.role === 'OPERATOR' || user.role === 'ADMIN') {
    return <Navigate to="/operator/monitoring" replace />;
  }

  return (
    <StudentShell>
      <Outlet />
    </StudentShell>
  );
}
