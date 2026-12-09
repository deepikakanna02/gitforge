import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check } from 'lucide-react';
import { authApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { cn } from '@utils/index';
import { TextField, FormError } from '@components/ui/Field';
import { Spinner } from '@components/ui/LoadingSpinner';

// Mirrors server/src/validators/auth.validator.ts registerSchema.
const schema = z.object({
  username: z
    .string()
    .min(3, 'At least 3 characters')
    .max(39, 'At most 39 characters')
    .regex(/^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?$/, 'Letters, numbers and single hyphens; no hyphen at the start or end'),
  email: z.string().email('Enter a valid email address'),
  password: z
    .string()
    .min(8, 'At least 8 characters')
    .regex(/[A-Z]/, 'Add an uppercase letter')
    .regex(/[0-9]/, 'Add a number'),
  displayName: z.string().max(100).optional(),
});
type FormData = z.infer<typeof schema>;

const SignupPage: React.FC = () => {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<FormData>({ resolver: zodResolver(schema) });

  const password = watch('password', '') ?? '';
  const rules = [
    { met: password.length >= 8, label: '8+ characters' },
    { met: /[A-Z]/.test(password), label: 'An uppercase letter' },
    { met: /[0-9]/.test(password), label: 'A number' },
  ];

  const onSubmit = async (data: FormData) => {
    setServerError('');
    try {
      // Registration also starts a session, so go straight to the dashboard.
      const res = await authApi.register(data);
      const { user, accessToken } = res.data.data;
      setAuth(user, accessToken);
      navigate('/', { replace: true });
    } catch (err) {
      setServerError(getApiError(err));
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-1">Create your account</h1>
      <p className="text-sm text-fg-muted mb-6">
        Already have one? <Link to="/login">Sign in</Link>
      </p>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormError>{serverError}</FormError>
        <TextField label="Username" autoComplete="username" autoFocus error={errors.username?.message} hint="Your profile lives at /your-username." {...register('username')} />
        <TextField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <TextField label={<>Display name <span className="font-normal text-fg-muted">(optional)</span></>} autoComplete="name" error={errors.displayName?.message} {...register('displayName')} />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          error={errors.password?.message}
          hint={
            <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Password requirements">
              {rules.map((r) => (
                <li key={r.label} className={cn('flex items-center gap-1', r.met ? 'text-success-fg' : 'text-fg-muted')}>
                  <Check className={cn('w-3.5 h-3.5', !r.met && 'opacity-30')} aria-hidden />
                  {r.label}<span className="sr-only">{r.met ? ' (met)' : ' (not met)'}</span>
                </li>
              ))}
            </ul>
          }
          {...register('password')}
        />
        <button type="submit" disabled={isSubmitting} className="btn-primary btn-lg w-full">
          {isSubmitting ? <><Spinner size="sm" className="text-fg-onEmphasis" /> Creating account</> : 'Create account'}
        </button>
      </form>
    </div>
  );
};

export default SignupPage;
