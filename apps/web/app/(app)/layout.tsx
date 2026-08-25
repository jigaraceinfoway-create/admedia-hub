import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { Nav } from '@/components/nav';

/** Every page in this group requires a session. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const session = getSession();
  if (!session) redirect('/login');

  return (
    <>
      <Nav role={session.user.role} fullName={session.user.fullName} />
      {children}
    </>
  );
}
