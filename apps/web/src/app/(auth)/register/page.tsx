'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthShell } from '@/components/layout/auth-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiError, apiRequest } from '@/lib/api';

const registerSchema = z.object({
  organisationName: z.string().min(2, 'Enter your organisation name'),
  organisationEmail: z.string().email('Enter a valid organisation email'),
  organisationPhone: z.string().optional(),
  firstName: z.string().min(2, 'Enter your first name'),
  lastName: z.string().min(2, 'Enter your last name'),
  email: z.string().email('Enter a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, 'Include uppercase, lowercase, and a number'),
});

type RegisterFormValues = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
  });

  async function onSubmit(values: RegisterFormValues) {
    setServerError(null);
    setSuccessMessage(null);
    try {
      const response = await apiRequest<{ message: string }>('/auth/register', {
        method: 'POST',
        body: values,
      });
      setSuccessMessage(response.message);
    } catch (error) {
      setServerError(
        error instanceof ApiError
          ? error.message
          : 'Unable to create your organisation right now. Please try again.',
      );
    }
  }

  return (
    <AuthShell
      title="Create your organisation"
      description="Register your business and set up your Organisation Owner account."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      {successMessage ? (
        <div className="space-y-4">
          <Alert variant="success" title="Account created">
            {successMessage}
          </Alert>
          <Link
            href="/login"
            className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            Go to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {serverError && <Alert variant="error">{serverError}</Alert>}

          <Input
            label="Organisation name"
            placeholder="Acme Logistics Ltd"
            error={errors.organisationName?.message}
            {...register('organisationName')}
          />

          <Input
            label="Organisation email"
            type="email"
            placeholder="payroll@acmelogistics.ng"
            error={errors.organisationEmail?.message}
            {...register('organisationEmail')}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="First name"
              autoComplete="given-name"
              placeholder="Ada"
              error={errors.firstName?.message}
              {...register('firstName')}
            />
            <Input
              label="Last name"
              autoComplete="family-name"
              placeholder="Okafor"
              error={errors.lastName?.message}
              {...register('lastName')}
            />
          </div>

          <Input
            label="Your work email"
            type="email"
            autoComplete="email"
            placeholder="ada@acmelogistics.ng"
            error={errors.email?.message}
            {...register('email')}
          />

          <Input
            label="Password"
            type="password"
            autoComplete="new-password"
            placeholder="Create a strong password"
            helperText="At least 8 characters with uppercase, lowercase, and a number."
            error={errors.password?.message}
            {...register('password')}
          />

          <Button type="submit" className="w-full" size="lg" isLoading={isSubmitting}>
            Create organisation account
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
