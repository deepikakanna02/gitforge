import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Mail, Lock, User, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { authApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { cn } from '@utils/index';

const schema = z.object({
  username: z
    .string()
    .min(3, 'At least 3 characters')
    .max(39, 'At most 39 characters')
    .regex(/^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?$/, 'Letters, numbers, and hyphens only'),
  email: z.string().email('Invalid email address'),
  password: z
    .string()
    .min(8, 'At least 8 characters')
    .regex(/[A-Z]/, 'At least one uppercase letter')
    .regex(/[0-9]/, 'At least one number'),
  displayName: z.string().max(100).optional(),
});

type FormData = z.infer<typeof schema>;

const PasswordRequirement: React.FC<{ met: boolean; label: string }> = ({ met, label }) => (
  <div className={cn('flex items-center gap-1.5 text-xs', met ? 'text-success-fg' : 'text-fg-subtle')}>
    <CheckCircle2 className={cn('w-3.5 h-3.5', met ? 'opacity-100' : 'opacity-30')} />
    {label}
  </div>
);

const SignupPage: React.FC = () => {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState('');
  const [success, setSuccess] = useState(false);

  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const password = watch('password', '');
  const requirements = [
    { met: password.length >= 8, label: 'At least 8 characters' },
    { met: /[A-Z]/.test(password), label: 'One uppercase letter' },
    { met: /[0-9]/.test(password), label: 'One number' },
    { met: !/\s/.test(password) && password.length > 0, label: 'No spaces' },
  ];

  const onSubmit = async (data: FormData) => {
    setServerError('');
    try {
      const res = await authApi.register(data);
      setSuccess(true);
    } catch (err) {
      setServerError(getApiError(err));
    }
  };

  if (success) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="text-center py-4"
      >
        <div className="w-16 h-16 rounded-full bg-success-emphasis flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="w-8 h-8 text-white" />
        </div>
        <h2 className="text-xl font-semibold text-fg-DEFAULT mb-2">Check your email!</h2>
        <p className="text-sm text-fg-muted mb-5">
          We've sent a verification link to your email address. Please verify to activate your account.
        </p>
        <Link to="/login" className="btn-primary btn">Go to Login</Link>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      <h1 className="text-xl font-semibold text-fg-DEFAULT mb-6 text-center">Create your account</h1>

      {serverError && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          className="flex items-start gap-2 p-3 mb-4 rounded-lg bg-danger-subtle border border-danger-emphasis text-danger-fg text-sm"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{serverError}</span>
        </motion.div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Username <span className="text-danger-fg">*</span></label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
              <input {...register('username')} type="text" placeholder="johndoe" className={cn('input pl-9', errors.username && 'input-error')} autoComplete="username" />
            </div>
            {errors.username && <p className="mt-1 text-xs text-danger-fg">{errors.username.message}</p>}
          </div>

          <div className="col-span-2 sm:col-span-1">
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Display Name</label>
            <input {...register('displayName')} type="text" placeholder="John Doe" className="input" autoComplete="name" />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Email address <span className="text-danger-fg">*</span></label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
            <input {...register('email')} type="email" placeholder="you@example.com" className={cn('input pl-9', errors.email && 'input-error')} autoComplete="email" />
          </div>
          {errors.email && <p className="mt-1 text-xs text-danger-fg">{errors.email.message}</p>}
        </div>

        <div>
          <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Password <span className="text-danger-fg">*</span></label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
            <input
              {...register('password')}
              type={showPassword ? 'text' : 'password'}
              placeholder="Create a strong password"
              className={cn('input pl-9 pr-10', errors.password && 'input-error')}
              autoComplete="new-password"
            />
            <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-fg-subtle hover:text-fg-muted">
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {password && (
            <div className="mt-2 grid grid-cols-2 gap-1">
              {requirements.map((r) => <PasswordRequirement key={r.label} {...r} />)}
            </div>
          )}
          {errors.password && <p className="mt-1 text-xs text-danger-fg">{errors.password.message}</p>}
        </div>

        <button type="submit" disabled={isSubmitting} className="btn-primary btn w-full py-2">
          {isSubmitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Creating account...</> : 'Create account'}
        </button>

        <p className="text-xs text-fg-subtle text-center">
          By creating an account, you agree to our Terms of Service and Privacy Policy.
        </p>
      </form>

      <div className="mt-6 pt-5 border-t border-border-DEFAULT text-center">
        <p className="text-sm text-fg-muted">
          Already have an account?{' '}
          <Link to="/login" className="text-accent-fg hover:underline font-medium">Sign in</Link>
        </p>
      </div>
    </motion.div>
  );
};

export default SignupPage;
