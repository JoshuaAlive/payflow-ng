'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, CreditCard, Upload } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { API_BASE_URL, ApiError, apiRequest, resolveApiAssetUrl } from '@/lib/api';
import { AuthUser } from '@/types/auth';
import { Organisation } from '@/types/organisation';

const orgSchema = z.object({
  name: z.string().min(2, 'Enter the organisation name'),
  email: z.string().email('Enter a valid business email'),
  phone: z.string().max(32).optional(),
  address: z.string().max(250).optional(),
  registrationNumber: z.string().max(64).optional(),
  country: z.string().min(2, 'Enter country'),
  currency: z.string().min(3, 'Enter currency code').max(10),
  timezone: z.string().min(2, 'Select a timezone'),
  payrollFrequency: z.enum(['MONTHLY', 'BIWEEKLY', 'WEEKLY']),
  defaultPayDay: z.coerce.number().int().min(1).max(31),
});

type OrgFormValues = z.infer<typeof orgSchema>;

export default function OrganisationSettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organisation, setOrganisation] = useState<Organisation | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [paymentProvider, setPaymentProvider] = useState<'SANDBOX' | 'PAYSTACK'>('SANDBOX');
  const [paystackSecretKey, setPaystackSecretKey] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<OrgFormValues>({
    resolver: zodResolver(orgSchema),
  });

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);

        if (me.user.role !== 'ORGANISATION_OWNER' && me.user.role !== 'COMPANY_ADMIN') {
          setPageError('You do not have permission to manage organisation settings.');
          return;
        }

        const org = await apiRequest<Organisation>('/organisations/current');
        if (!active) return;
        setOrganisation(org);
        setPaymentProvider(org.paymentProvider === 'PAYSTACK' ? 'PAYSTACK' : 'SANDBOX');
        reset({
          name: org.name,
          email: org.email,
          phone: org.phone ?? '',
          address: org.address ?? '',
          registrationNumber: org.registrationNumber ?? '',
          country: org.country,
          currency: org.currency,
          timezone: org.timezone,
          payrollFrequency: org.payrollFrequency,
          defaultPayDay: org.defaultPayDay,
        });
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(err instanceof ApiError ? err.message : 'Unable to load organisation.');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [router, reset]);

  async function onSubmit(values: OrgFormValues) {
    setSaveError(null);
    setSaveMessage(null);
    try {
      const updated = await apiRequest<Organisation>('/organisations/current', {
        method: 'PATCH',
        body: values,
      });
      setOrganisation(updated);
      setUser((prev) => (prev ? { ...prev, organisationName: updated.name } : prev));
      setSaveMessage('Organisation profile and settings saved.');
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Unable to save changes.');
    }
  }

  async function handleLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setSaveError(null);
    setSaveMessage(null);
    setUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const result = await apiRequest<{ id: string; logoUrl: string }>(
        '/organisations/current/logo',
        {
          method: 'POST',
          body: formData,
        },
      );
      setOrganisation((prev) => (prev ? { ...prev, logoUrl: result.logoUrl } : prev));
      setSaveMessage('Organisation logo updated.');
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Unable to upload logo.');
    } finally {
      setUploadingLogo(false);
      event.target.value = '';
    }
  }

  async function handleSavePaymentSettings(event: FormEvent) {
    event.preventDefault();
    setSaveError(null);
    setSaveMessage(null);
    setSavingPayment(true);
    try {
      const updated = await apiRequest<Organisation>('/organisations/current/payment-settings', {
        method: 'PUT',
        body: {
          paymentProvider,
          ...(paystackSecretKey.trim() ? { paystackSecretKey: paystackSecretKey.trim() } : {}),
        },
      });
      setOrganisation(updated);
      setPaystackSecretKey('');
      setSaveMessage('Payment provider settings updated securely.');
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Unable to update payment settings.');
    } finally {
      setSavingPayment(false);
    }
  }

  async function handleDisconnectPaystack() {
    setSaveError(null);
    setSaveMessage(null);
    setSavingPayment(true);
    try {
      const updated = await apiRequest<Organisation>(
        '/organisations/current/payment-settings/paystack-key',
        { method: 'DELETE' },
      );
      setOrganisation(updated);
      setPaymentProvider('SANDBOX');
      setSaveMessage('Paystack key removed. Organisation switched to Sandbox mode.');
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Unable to disconnect Paystack.');
    } finally {
      setSavingPayment(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="h-64 animate-pulse rounded-xl border border-border-subtle bg-surface" />
      </main>
    );
  }

  if (!user) {
    return null;
  }

  const logoSrc = resolveApiAssetUrl(organisation?.logoUrl);

  return (
    <AppShell
      user={user}
      pageTitle="Organisation settings"
      pageDescription="Manage your business profile, logo, currency, timezone, and payroll defaults."
    >
      {pageError ? (
        <Alert variant="error" title="Access restricted">
          {pageError}
        </Alert>
      ) : (
        <div className="space-y-6">
          {saveError && <Alert variant="error">{saveError}</Alert>}
          {saveMessage && <Alert variant="success">{saveMessage}</Alert>}

          <Card className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              {logoSrc ? (
                <Image
                  src={logoSrc}
                  alt="Organisation logo"
                  width={64}
                  height={64}
                  unoptimized
                  className="h-16 w-16 rounded-xl border border-border-subtle object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-border-subtle bg-primary-tint text-primary">
                  <Building2 className="h-8 w-8" aria-hidden="true" />
                </div>
              )}
              <div>
                <h2 className="text-base font-semibold text-navy">Organisation logo</h2>
                <p className="text-xs text-muted">PNG, JPEG, or WEBP up to 2 MB.</p>
              </div>
            </div>

            <div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border-subtle bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-primary-tint">
                <Upload className="h-4 w-4 text-primary" aria-hidden="true" />
                {uploadingLogo ? 'Uploading...' : 'Upload logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoChange}
                  disabled={uploadingLogo}
                  className="sr-only"
                />
              </label>
            </div>
          </Card>

          <Card>
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Organisation name"
                  error={errors.name?.message}
                  {...register('name')}
                />
                <Input
                  label="Business email"
                  type="email"
                  error={errors.email?.message}
                  {...register('email')}
                />
                <Input
                  label="Phone number"
                  placeholder="+2348012345678"
                  error={errors.phone?.message}
                  {...register('phone')}
                />
                <Input
                  label="Registration number (RC)"
                  placeholder="RC-1234567"
                  error={errors.registrationNumber?.message}
                  {...register('registrationNumber')}
                />
              </div>

              <Input
                label="Business address"
                placeholder="12 Adeola Odeku Street, Victoria Island, Lagos"
                error={errors.address?.message}
                {...register('address')}
              />

              <div className="grid gap-4 border-t border-border-subtle pt-5 sm:grid-cols-3">
                <Input label="Country" error={errors.country?.message} {...register('country')} />
                <Select label="Currency" error={errors.currency?.message} {...register('currency')}>
                  <option value="NGN">NGN — Nigerian Naira</option>
                  <option value="USD">USD — US Dollar</option>
                  <option value="GBP">GBP — British Pound</option>
                  <option value="GHS">GHS — Ghanaian Cedi</option>
                </Select>
                <Select label="Timezone" error={errors.timezone?.message} {...register('timezone')}>
                  <option value="Africa/Lagos">Africa/Lagos (WAT)</option>
                  <option value="UTC">UTC</option>
                  <option value="Africa/Accra">Africa/Accra (GMT)</option>
                  <option value="Europe/London">Europe/London</option>
                </Select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Select
                  label="Default payroll frequency"
                  error={errors.payrollFrequency?.message}
                  {...register('payrollFrequency')}
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="BIWEEKLY">Biweekly</option>
                  <option value="WEEKLY">Weekly</option>
                </Select>
                <Input
                  label="Default pay day of month"
                  type="number"
                  min={1}
                  max={31}
                  error={errors.defaultPayDay?.message}
                  {...register('defaultPayDay')}
                />
              </div>

              <div className="flex justify-end border-t border-border-subtle pt-4">
                <Button type="submit" isLoading={isSubmitting}>
                  Save organisation settings
                </Button>
              </div>
            </form>
          </Card>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-primary" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-navy">
                    Payment provider (Paystack)
                  </h2>
                  <p className="text-xs text-muted">
                    Connect your company&apos;s own Paystack account so salaries debit your balance
                    directly. Keys are encrypted at rest with AES-256-GCM.
                  </p>
                </div>
              </div>
              <Badge variant={organisation?.paystackConfigured ? 'success' : 'neutral'}>
                {organisation?.paystackConfigured
                  ? `Connected (${organisation.paystackKeyMasked})`
                  : 'Not connected'}
              </Badge>
            </div>

            <form onSubmit={handleSavePaymentSettings} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Select
                  label="Active payment provider"
                  value={paymentProvider}
                  onChange={(e) => setPaymentProvider(e.target.value as 'SANDBOX' | 'PAYSTACK')}
                >
                  <option value="SANDBOX">Sandbox (testing only)</option>
                  <option value="PAYSTACK">Paystack (your organisation account)</option>
                </Select>

                <Input
                  label="Paystack secret key"
                  type="password"
                  autoComplete="new-password"
                  placeholder={
                    organisation?.paystackConfigured
                      ? 'Leave blank to keep existing key'
                      : 'sk_test_... or sk_live_...'
                  }
                  value={paystackSecretKey}
                  onChange={(e) => setPaystackSecretKey(e.target.value)}
                />
              </div>

              {organisation && (
                <div className="rounded-lg border border-border-subtle bg-slate-50 p-3 text-xs text-muted">
                  <p className="font-medium text-ink">Paystack Webhook URL for this company:</p>
                  <code className="mt-1 block break-all font-mono text-navy">
                    {`${API_BASE_URL}/payments/webhooks/paystack/${organisation.id}`}
                  </code>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-4">
                {organisation?.paystackConfigured ? (
                  <Button
                    variant="outline"
                    type="button"
                    isLoading={savingPayment}
                    onClick={handleDisconnectPaystack}
                  >
                    Disconnect Paystack
                  </Button>
                ) : (
                  <span />
                )}
                <Button type="submit" isLoading={savingPayment}>
                  Save payment settings
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
