import React, { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { MailWarning } from 'lucide-react';
import { api, authApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { useToast } from '@components/ui/Toast';

/**
 * Shown to signed-in accounts that haven't confirmed their email, but only on deployments
 * that require it (REQUIRE_EMAIL_VERIFICATION). Until then the account can read but not
 * create or change anything, so this explains why and offers a fresh link.
 */
const VerifyEmailBanner: React.FC = () => {
  const { user, updateUser } = useAuthStore();
  const toast = useToast();
  const [sentTo, setSentTo] = useState<string | null>(null);

  const { data: required } = useQuery({
    queryKey: ['app-config'],
    queryFn: () => api.get('/config').then((r) => !!r.data.data?.emailVerificationRequired),
    staleTime: Infinity,
    enabled: !!user,
  });
  const show = !!user && !user.isEmailVerified && !!required;

  // The link is usually opened in another tab: pick up the change when they come back.
  const { data: verifiedNow } = useQuery({
    queryKey: ['me-verified', user?._id],
    queryFn: () => authApi.getMe().then((r) => !!r.data.data?.user?.isEmailVerified),
    enabled: show,
    refetchOnWindowFocus: true,
  });
  useEffect(() => {
    if (verifiedNow) updateUser({ isEmailVerified: true });
  }, [verifiedNow, updateUser]);

  const resend = useMutation({
    mutationFn: () => authApi.resendVerification(),
    onSuccess: () => setSentTo(user?.email ?? 'your inbox'),
    onError: (err) => toast.error(getApiError(err)),
  });

  if (!show) return null;
  return (
    <div role="status" className="border-b border-warning-fg/30 bg-warning-subtle text-sm">
      <div className="page-container py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <MailWarning className="w-4 h-4 text-warning-fg shrink-0" aria-hidden />
        <p className="flex-1 min-w-[16rem] text-fg">
          {sentTo ? (
            <>New link sent to <strong>{sentTo}</strong>. It works for 24 hours.</>
          ) : (
            <>Confirm your email address to create repositories, open issues and comment. We sent a link to <strong>{user.email}</strong>.</>
          )}
        </p>
        <button type="button" className="btn-secondary btn-sm" onClick={() => resend.mutate()} disabled={resend.isPending}>
          {resend.isPending ? 'Sending…' : sentTo ? 'Send again' : 'Resend email'}
        </button>
      </div>
    </div>
  );
};

export default VerifyEmailBanner;
