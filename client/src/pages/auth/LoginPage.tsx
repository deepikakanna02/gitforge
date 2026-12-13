import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { authApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { TextField, FormError } from '@components/ui/Field';
import { Spinner } from '@components/ui/LoadingSpinner';
import { useAppConfig } from '@hooks/useAppConfig';

const schema = z.object({
  identifier: z.string().min(1, 'Enter your username or email'),
  password: z.string().min(1, 'Enter your password'),
  rememberMe: z.boolean().optional(),
});
type FormData = z.infer<typeof schema>;

/** Only same-site paths are accepted as a return address. */
const safeNext = () => {
  const next = new URLSearchParams(window.location.search).get('next') || '/';
  return next.startsWith('/') && !next.startsWith('//') ? next : '/';
};

const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  const [serverError, setServerError] = useState('');
  const [demoPending, setDemoPending] = useState(false);
  const { data: config } = useAppConfig();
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
      navigate(safeNext(), { replace: true });
    } catch (err) {
      setServerError(getApiError(err));
    }
  };

  const tryDemo = async () => {
    setServerError('');
    setDemoPending(true);
    try {
      const res = await authApi.demoLogin();
      const { user, accessToken } = res.data.data;
      setAuth(user, accessToken);
      navigate(safeNext(), { replace: true });
    } catch (err) {
      setServerError(getApiError(err));
      setDemoPending(false);
    }
  };

  // The home page's "Try the demo" lands here with ?demo=1: go straight in.
  const autoDemo = useRef(new URLSearchParams(window.location.search).get('demo') === '1');
  useEffect(() => {
    if (autoDemo.current && config?.demoAvailable) {
      autoDemo.current = false;
      void tryDemo();
    }
  });

  return (
    <div>
      <h1 className="page-title mb-2">Sign in</h1>
      <p className="text-sm text-fg-muted mb-6">
        New here? <Link to="/signup">Create an account</Link>
      </p>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormError>{serverError}</FormError>
        <TextField label="Username or email" autoComplete="username" autoFocus error={errors.identifier?.message} {...register('identifier')} />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          aside={<Link to="/forgot-password" className="text-xs">Forgot password?</Link>}
          {...register('password')}
        />
        <label className="flex items-center gap-2 text-sm text-fg-muted cursor-pointer w-fit">
          <input type="checkbox" className="w-4 h-4 accent-[oklch(var(--accent-emphasis))]" {...register('rememberMe')} />
          Keep me signed in
        </label>
        <button type="submit" disabled={isSubmitting} className="btn-primary btn-lg w-full">
          {isSubmitting ? <><Spinner size="sm" className="text-fg-onEmphasis" /> Signing in</> : 'Sign in'}
        </button>
      </form>

      {config?.demoAvailable && (
        <div className="mt-6 pt-6 border-t border-border-muted">
          <button type="button" onClick={tryDemo} disabled={demoPending || isSubmitting} className="btn-secondary btn-lg w-full">
            {demoPending ? <><Spinner size="sm" /> Opening the demo</> : 'Try the demo'}
          </button>
          <p className="mt-2 text-xs text-fg-muted text-center">No sign-up needed. A shared account with sample projects.</p>
        </div>
      )}
    </div>
  );
};

export default LoginPage;
