import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { authApi, getApiError } from '@services/api';

const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    setError('');
    try {
      await authApi.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center py-4">
        <div className="w-16 h-16 rounded-full bg-success-emphasis flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="w-8 h-8 text-white" />
        </div>
        <h2 className="text-xl font-semibold text-fg-DEFAULT mb-2">Email sent!</h2>
        <p className="text-sm text-fg-muted mb-5">
          If an account exists for <strong className="text-fg-DEFAULT">{email}</strong>, a password reset link has been sent.
        </p>
        <Link to="/login" className="btn-secondary btn inline-flex items-center gap-2">
          <ArrowLeft className="w-4 h-4" /> Back to login
        </Link>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <Link to="/login" className="flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg-DEFAULT mb-6 no-underline w-fit">
        <ArrowLeft className="w-4 h-4" /> Back to login
      </Link>
      <h1 className="text-xl font-semibold text-fg-DEFAULT mb-2">Reset your password</h1>
      <p className="text-sm text-fg-muted mb-6">Enter your email and we'll send you a reset link.</p>

      {error && <div className="p-3 mb-4 rounded-lg bg-danger-subtle border border-danger-emphasis text-danger-fg text-sm">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Email address</label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="input pl-9" required />
          </div>
        </div>
        <button type="submit" disabled={loading} className="btn-primary btn w-full py-2">
          {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</> : 'Send reset link'}
        </button>
      </form>
    </motion.div>
  );
};

export default ForgotPasswordPage;
