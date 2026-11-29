import { useEffect } from 'react';

import { useInterval } from '@/hooks';
import { TOKEN_STORAGE_KEY } from '@/services/api-client';
import { useAuthStore, useMobilityStore } from '@/stores';
import { AUTH_STORAGE_KEY, AUTH_USER_STORAGE_KEY } from '@/stores/auth-offline';

export function BackendSync() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const hydrateSession = useAuthStore((s) => s.hydrateSession);
  const syncFromStorage = useAuthStore((s) => s.syncFromStorage);
  const backendMode = useMobilityStore((s) => s.backendMode);
  const hydrateFromBackend = useMobilityStore((s) => s.hydrateFromBackend);

  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === TOKEN_STORAGE_KEY ||
        event.key === AUTH_STORAGE_KEY ||
        event.key === AUTH_USER_STORAGE_KEY
      ) {
        syncFromStorage();
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [syncFromStorage]);

  useEffect(() => {
    void hydrateFromBackend();
  }, [hydrateFromBackend, isAuthenticated]);

  useInterval(
    () => {
      void hydrateFromBackend();
    },
    backendMode === 'online' ? 5000 : null,
  );

  return null;
}
