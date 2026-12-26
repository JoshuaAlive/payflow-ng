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

const inviteSchema = z.object({
  firstName: z.string().min(2, 'Enter your first name'),
  lastName: z.string().min(2, 'Enter your last name'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, 'Include uppercase, lowercase, and a number'),
});

type InviteFormValues = z.infer<typeof inviteSchema>;

function AcceptInviteForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<InviteFormValues>({
    resolver: zodResolver(inviteSchema),
  });

  if (!token) {
    return (
      <Alert variant="error" title="Invalid invitation">
        No invitation token was found in this link. Ask your administrator for a new invite.
      </Alert>
    );
  }

  async function onSubmit(values: InviteFormValues) {
    setServerError(null);
    try {
      const response = await apiRequest<{ message: string }>('/auth/invitations/accept', {
        method: 'POST',
        body: { token, ...values },
      });
      setSuccessMessage(response.message);
    } catch (error) {
      setServerError(
        error instanceof ApiError
          ? error.message
          : 'Unable to accept invitation. The link may have expired.',
      );
    }
  }

  if (successMessage) {
    return (
      <div className="space-y-4">
        <Alert variant="success" title="Invitation accepted">
          {successMessage}
        </Alert>
        <Link href="/login" className="block">
          <Button className="w-full">Go to sign in</Button>
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {serverError && <Alert variant="error">{serverError}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="First name"
          autoComplete="given-name"
          placeholder="Chidi"
          error={errors.firstName?.message}
          {...register('firstName')}
        />
        <Input
          label="Last name"
          autoComplete="family-name"
          placeholder="Nwosu"
          error={errors.lastName?.message}
          {...register('lastName')}
        />
      </div>

      <Input
        label="Create password"
        type="password"
        autoComplete="new-password"
        placeholder="Create a strong password"
        helperText="At least 8 characters with uppercase, lowercase, and a number."
        error={errors.password?.message}
        {...register('password')}
      />

      <Button type="submit" className="w-full" size="lg" isLoading={isSubmitting}>
        Accept invitation
      </Button>
    </form>
  );
}

export default function AcceptInvitePage() {
  return (
    <AuthShell
      title="Join your organisation"
      description="Complete your profile to accept your PayFlow invitation."
      footer={
        <Link href="/login" className="font-medium text-primary hover:underline">
          Already have an account? Sign in
        </Link>
      }
    >
      <Suspense fallback={<Alert variant="info">Loading invitation...</Alert>}>
        <AcceptInviteForm />
      </Suspense>
    </AuthShell>
  );
}
