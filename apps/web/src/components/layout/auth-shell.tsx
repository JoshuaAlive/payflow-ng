'use client';

import { motion } from 'framer-motion';
import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';

interface AuthShellProps {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthShell({ title, description, children, footer }: AuthShellProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-page px-4 py-10 sm:px-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-xl font-semibold tracking-tight text-navy">PayFlow</span>
          </Link>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-navy">{title}</h1>
          <p className="mt-1.5 text-sm text-muted">{description}</p>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="rounded-xl border border-border-subtle bg-surface p-6 shadow-xs sm:p-7"
        >
          {children}
        </motion.div>

        {footer && <div className="text-center text-sm text-muted">{footer}</div>}
      </div>
    </div>
  );
}
