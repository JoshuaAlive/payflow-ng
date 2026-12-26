'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthShell } from '@/components/layout/auth-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiError, apiRequest } from '@/lib/api';

const resetSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, 'Include uppercase, lowercase, and a number'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type ResetFormValues = z.infer<typeof resetSchema>;

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetFormValues>({
    resolver: zodResolver(resetSchema),
  });

  if (!token) {
    return (
      <div className="space-y-4">
        <Alert variant="error" title="Invalid reset link">
          The password reset token is missing. Request a new link to continue.
        </Alert>
        <Link href="/forgot-password" className="block">
          <Button variant="outline" className="w-full">
            Request new reset link
          </Button>
        </Link>
      </div>
    );
  }

  async function onSubmit(values: ResetFormValues) {
    setServerError(null);
    try {
      const response = await apiRequest<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: { token, newPassword: values.newPassword },
      });
      setSuccessMessage(response.message);
    } catch (error) {
      setServerError(
        error instanceof ApiError
          ? error.message
          : 'Unable to reset password. The link may have expired.',
      );
    }
  }

  if (successMessage) {
    return (
      <div className="space-y-4">
        <Alert variant="success" title="Password updated">
          {successMessage}
        </Alert>
        <Link href="/login" className="block">
          <Button className="w-full">Sign in with new password</Button>
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {serverError && <Alert variant="error">{serverError}</Alert>}

      <Input
        label="New password"
        type="password"
        autoComplete="new-password"
        placeholder="Create a new password"
        helperText="At least 8 characters with uppercase, lowercase, and a number."
        error={errors.newPassword?.message}
        {...register('newPassword')}
      />

      <Input
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        placeholder="Re-enter your new password"
        error={errors.confirmPassword?.message}
        {...register('confirmPassword')}
      />

      <Button type="submit" className="w-full" size="lg" isLoading={isSubmitting}>
        Update password
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Set a new password"
      description="Choose a strong password to secure your PayFlow account."
      footer={
        <Link href="/login" className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      }
    >
      <Suspense fallback={<Alert variant="info">Loading reset form...</Alert>}>
        <ResetPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
