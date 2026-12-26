import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { MotionProvider } from '@/components/layout/motion-provider';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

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
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-page text-ink antialiased">
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
