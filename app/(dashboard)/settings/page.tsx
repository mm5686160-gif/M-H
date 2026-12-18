import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import SettingsClient from './settings-client';

export default async function SettingsPage() {
  const session = await auth();

  if (!session?.user) {
    redirect('/login');
  }

  if (session.user.role !== 'OWNER') {
    redirect('/');
  }

  return <SettingsClient currentUserId={session.user.id} />;
}
