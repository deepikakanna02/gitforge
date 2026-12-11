import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { authApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';

const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const signedIn = !!useAuthStore((s) => s.user);

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Invalid verification link. Please request a new one.');
      return;
    }
    authApi.verifyEmail(token)
      .then(() => {
        setStatus('success');
        // Signed in already (often the same browser): refresh the account so the banner goes.
        // Read the store now rather than depending on it, so the one-time link is used once.
        const { user, updateUser } = useAuthStore.getState();
        if (user) authApi.getMe().then((r) => { if (r.data.data?.user?.isEmailVerified) updateUser({ isEmailVerified: true }); }).catch(() => undefined);
      })
      .catch((err) => {
        setStatus('error');
        setMessage(getApiError(err));
      });
  }, [token]);

  return (
    <div className="text-center py-4">
      {status === 'loading' && (
        <>
          <Loader2 className="w-12 h-12 animate-spin text-accent-fg mx-auto mb-4" />
          <h2 className="display-title text-2xl mb-3">Verifying your email...</h2>
          <p className="text-sm text-fg-muted">Please wait a moment.</p>
        </>
      )}

      {status === 'success' && (
        <>
          <div
            className="w-20 h-20 rounded-full bg-success-emphasis flex items-center justify-center mx-auto mb-5"
          >
            <CheckCircle2 className="w-10 h-10 text-fg-onEmphasis" />
          </div>
          <h2 className="display-title text-2xl mb-3">Email <span className="italic text-accent-fg">verified.</span></h2>
          <p className="text-sm text-fg-muted mb-6">Your account is now active. Welcome to GitForge!</p>
          {signedIn
            ? <Link to="/" className="btn-primary btn px-6 py-2">Continue</Link>
            : <Link to="/login" className="btn-primary btn px-6 py-2">Continue to Login</Link>}
        </>
      )}

      {status === 'error' && (
        <>
          <div className="w-20 h-20 rounded-full bg-danger-subtle border border-danger-emphasis flex items-center justify-center mx-auto mb-5">
            <AlertCircle className="w-10 h-10 text-danger-fg" />
          </div>
          <h2 className="display-title text-2xl mb-3">Verification failed</h2>
          <p className="text-sm text-fg-muted mb-6">{message || 'The verification link is invalid or has expired.'}</p>
          <div className="flex gap-3 justify-center">
            <Link to="/login" className="btn-secondary btn">Sign in</Link>
            <Link to="/signup" className="btn-primary btn">Create account</Link>
          </div>
        </>
      )}
    </div>
  );
};

export default VerifyEmailPage;
