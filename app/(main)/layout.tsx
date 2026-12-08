import type { ReactNode } from 'react';
import { AppProvider } from '@/lib/app-context';
import AppShell from '@/components/AppShell';

export default function MainLayout({ children }: { children: ReactNode }) {
  return (
    <AppProvider>
      <AppShell>{children}</AppShell>
    </AppProvider>
  );
}
