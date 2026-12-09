import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { authApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { TextField, FormError } from '@components/ui/Field';
import { Spinner } from '@components/ui/LoadingSpinner';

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

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-1">Sign in</h1>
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
    </div>
  );
};

export default LoginPage;
