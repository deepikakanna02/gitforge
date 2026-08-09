import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { authApi, getApiError } from '@services/api';

const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Invalid verification link. Please request a new one.');
      return;
    }
    authApi.verifyEmail(token)
      .then(() => setStatus('success'))
      .catch((err) => {
        setStatus('error');
        setMessage(getApiError(err));
      });
  }, [token]);

  return (
    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center py-4">
      {status === 'loading' && (
        <>
          <Loader2 className="w-12 h-12 animate-spin text-accent-fg mx-auto mb-4" />
          <h2 className="text-lg font-semibold text-fg-DEFAULT mb-2">Verifying your email...</h2>
          <p className="text-sm text-fg-muted">Please wait a moment.</p>
        </>
      )}

      {status === 'success' && (
        <>
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            className="w-20 h-20 rounded-full bg-success-emphasis flex items-center justify-center mx-auto mb-5"
          >
            <CheckCircle2 className="w-10 h-10 text-white" />
          </motion.div>
          <h2 className="text-2xl font-bold text-fg-DEFAULT mb-2">Email verified! 🎉</h2>
          <p className="text-sm text-fg-muted mb-6">Your account is now active. Welcome to GitForge!</p>
          <Link to="/login" className="btn-primary btn px-6 py-2">Continue to Login</Link>
        </>
      )}

      {status === 'error' && (
        <>
          <div className="w-20 h-20 rounded-full bg-danger-subtle border border-danger-emphasis flex items-center justify-center mx-auto mb-5">
            <AlertCircle className="w-10 h-10 text-danger-fg" />
          </div>
          <h2 className="text-xl font-semibold text-fg-DEFAULT mb-2">Verification failed</h2>
          <p className="text-sm text-fg-muted mb-6">{message || 'The verification link is invalid or has expired.'}</p>
          <div className="flex gap-3 justify-center">
            <Link to="/login" className="btn-secondary btn">Sign in</Link>
            <Link to="/signup" className="btn-primary btn">Create account</Link>
          </div>
        </>
      )}
    </motion.div>
  );
};

export default VerifyEmailPage;
