import { useQuery } from '@tanstack/react-query';
import { api } from '@services/api';

export interface AppConfig {
  /** Accounts must confirm their email before they can create or change anything. */
  emailVerificationRequired: boolean;
  /** This deployment has the shared demo account (server/scripts/seed-demo.ts). */
  demoAvailable: boolean;
}

/** Deployment settings from GET /api/config. Fetched once per visit. */
export const useAppConfig = (enabled = true) =>
  useQuery({
    queryKey: ['app-config'],
    queryFn: (): Promise<AppConfig> =>
      api.get('/config').then((r) => ({
        emailVerificationRequired: !!r.data.data?.emailVerificationRequired,
        demoAvailable: !!r.data.data?.demoAvailable,
      })),
    staleTime: Infinity,
    enabled,
  });
