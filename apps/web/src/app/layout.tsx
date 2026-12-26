import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PayFlow — Multi-Tenant Payroll Management',
  description: 'Secure, accurate, and automated payroll management for Nigerian businesses.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
