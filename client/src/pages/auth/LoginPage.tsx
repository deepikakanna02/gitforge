import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Mail, Lock, AlertCircle, Loader2 } from 'lucide-react';
import { authApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { cn } from '@utils/index';

const schema = z.object({
  identifier: z.string().min(1, 'Email or username is required'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional(),
});

type FormData = z.infer<typeof schema>;

const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState('');

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { rememberMe: false },
  });

  const onSubmit = async (data: FormData) => {
    setServerError('');
    try {
      const res = await authApi.login(data);
      const { user, accessToken } = res.data.data;
      setAuth(user, accessToken);
      // Return to the page that asked for sign-in. Only same-site paths are accepted.
      const next = new URLSearchParams(window.location.search).get('next') || '/';
      navigate(next.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true });
    } catch (err) {
      setServerError(getApiError(err));
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <h1 className="text-xl font-semibold text-fg-DEFAULT mb-6 text-center">Sign in to GitForge</h1>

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
        <div>
          <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">
            Username or email address
          </label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
            <input
              {...register('identifier')}
              type="text"
              placeholder="username or email"
              className={cn('input pl-9', errors.identifier && 'input-error')}
              autoComplete="username"
              autoFocus
            />
          </div>
          {errors.identifier && (
            <p className="mt-1 text-xs text-danger-fg">{errors.identifier.message}</p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-sm font-medium text-fg-DEFAULT">Password</label>
            <Link to="/forgot-password" className="text-xs text-accent-fg hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
            <input
              {...register('password')}
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••"
              className={cn('input pl-9 pr-10', errors.password && 'input-error')}
              autoComplete="current-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-fg-subtle hover:text-fg-muted transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {errors.password && (
            <p className="mt-1 text-xs text-danger-fg">{errors.password.message}</p>
          )}
        </div>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            {...register('rememberMe')}
            type="checkbox"
            className="w-4 h-4 rounded border-border-DEFAULT bg-canvas accent-accent-emphasis cursor-pointer"
          />
          <span className="text-sm text-fg-muted">Remember me</span>
        </label>

        <button
          type="submit"
          disabled={isSubmitting}
          className="btn-primary btn w-full text-base py-2"
        >
          {isSubmitting ? (
            <><Loader2 className="w-4 h-4 animate-spin" /> Signing in...</>
          ) : (
            'Sign in'
          )}
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-border-DEFAULT text-center">
        <p className="text-sm text-fg-muted">
          New to GitForge?{' '}
          <Link to="/signup" className="text-accent-fg hover:underline font-medium">
            Create an account
          </Link>
        </p>
      </div>
    </motion.div>
  );
};

export default LoginPage;
