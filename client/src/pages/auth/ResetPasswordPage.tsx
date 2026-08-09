import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Lock, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { authApi, getApiError } from '@services/api';
import { cn } from '@utils/index';

const schema = z.object({
  password: z.string().min(8).regex(/[A-Z]/).regex(/[0-9]/),
  confirmPassword: z.string(),
}).refine((d) => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });

type FormData = z.infer<typeof schema>;

const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const navigate = useNavigate();
  const [showPw, setShowPw] = useState(false);
  const [success, setSuccess] = useState(false);
  const [serverError, setServerError] = useState('');

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: FormData) => {
    setServerError('');
    try {
      await authApi.resetPassword({ token, password: data.password, confirmPassword: data.confirmPassword });
      setSuccess(true);
      setTimeout(() => navigate('/login'), 3000);
    } catch (err) {
      setServerError(getApiError(err));
    }
  };

  if (!token) {
    return (
      <div className="text-center py-4">
        <AlertCircle className="w-12 h-12 text-danger-fg mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-fg-DEFAULT mb-2">Invalid reset link</h2>
        <p className="text-sm text-fg-muted mb-4">This password reset link is invalid or has expired.</p>
        <Link to="/forgot-password" className="btn-primary btn">Request a new link</Link>
      </div>
    );
  }

  if (success) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center py-4">
        <div className="w-16 h-16 rounded-full bg-success-emphasis flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="w-8 h-8 text-white" />
        </div>
        <h2 className="text-xl font-semibold text-fg-DEFAULT mb-2">Password reset!</h2>
        <p className="text-sm text-fg-muted">Redirecting to login in 3 seconds...</p>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <h1 className="text-xl font-semibold text-fg-DEFAULT mb-2">Set a new password</h1>
      <p className="text-sm text-fg-muted mb-6">Choose a strong password for your account.</p>

      {serverError && (
        <div className="flex items-start gap-2 p-3 mb-4 rounded-lg bg-danger-subtle border border-danger-emphasis text-danger-fg text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">New password</label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
            <input {...register('password')} type={showPw ? 'text' : 'password'} className={cn('input pl-9 pr-10', errors.password && 'input-error')} placeholder="New password" />
            <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-fg-subtle hover:text-fg-muted">
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {errors.password && <p className="mt-1 text-xs text-danger-fg">{errors.password.message}</p>}
        </div>

        <div>
          <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Confirm password</label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
            <input {...register('confirmPassword')} type={showPw ? 'text' : 'password'} className={cn('input pl-9', errors.confirmPassword && 'input-error')} placeholder="Confirm password" />
          </div>
          {errors.confirmPassword && <p className="mt-1 text-xs text-danger-fg">{errors.confirmPassword.message}</p>}
        </div>

        <button type="submit" disabled={isSubmitting} className="btn-primary btn w-full py-2">
          {isSubmitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Resetting...</> : 'Reset password'}
        </button>
      </form>
    </motion.div>
  );
};

export default ResetPasswordPage;
