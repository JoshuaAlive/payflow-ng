'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AuthShell } from '@/components/layout/auth-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiError, apiRequest } from '@/lib/api';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    token ? 'loading' : 'error',
  );
  const [message, setMessage] = useState<string>(
    token ? 'Verifying your email address...' : 'Verification token is missing.',
  );

  useEffect(() => {
    if (!token) return;
    let active = true;

    apiRequest<{ message: string }>('/auth/verify-email', {
      method: 'POST',
      body: { token },
    })
      .then((res) => {
        if (!active) return;
        setStatus('success');
        setMessage(res.message);
      })
      .catch((error) => {
        if (!active) return;
        setStatus('error');
        setMessage(
          error instanceof ApiError
            ? error.message
            : 'This verification link is invalid or has expired.',
        );
      });

    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="space-y-4">
      {status === 'loading' && <Alert variant="info">{message}</Alert>}
      {status === 'success' && (
        <Alert variant="success" title="Email verified">
          {message}
        </Alert>
      )}
      {status === 'error' && (
        <Alert variant="error" title="Verification failed">
          {message}
        </Alert>
      )}

      <Link href="/login" className="block">
        <Button className="w-full" variant={status === 'success' ? 'primary' : 'outline'}>
          Go to sign in
        </Button>
      </Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <AuthShell
      title="Email verification"
      description="Confirming your email address to activate your PayFlow account."
    >
      <Suspense fallback={<Alert variant="info">Loading verification details...</Alert>}>
        <VerifyEmailContent />
      </Suspense>
    </AuthShell>
  );
}
