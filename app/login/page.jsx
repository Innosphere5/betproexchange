'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import LoginForm from '@/components/LoginForm';
import { getSession } from '@/lib/auth';

export default function LoginPage() {
  const router = useRouter();

  useEffect(() => {
    // If user has a valid non-expired session, redirect them to the right panel
    try {
      const session = getSession();
      if (session) {
        if (session.role === 'superadmin') {
          router.replace('/superadmin/users');
        } else if (session.role === 'admin') {
          router.replace('/admin/users');
        } else if (session.role === 'supermaster') {
          router.replace('/supermaster/users');
        } else if (session.role === 'master') {
          router.replace('/master/users');
        } else if (session.role) {
          router.replace('/dashboard');
        }
      }
    } catch {
      // Corrupt session — ignore and show login form
    }
  }, [router]);

  return <LoginForm />;
}
