'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

export function Nav({ role, fullName }: { role: string; fullName: string }) {
  const pathname = usePathname();
  const router = useRouter();

  const links = [
    { href: '/', label: 'Dashboard', roles: null },
    { href: '/book', label: 'New booking', roles: ['ADVERTISER_ADMIN', 'ADVERTISER_USER', 'SALES_EXECUTIVE', 'PORTAL_ADMIN'] },
    { href: '/bookings', label: 'Bookings', roles: null },
    { href: '/partner', label: 'Partner orders', roles: ['PARTNER_OPERATOR', 'PORTAL_ADMIN'] },
    { href: '/tasks', label: 'Tasks', roles: ['PORTAL_OWNER', 'PORTAL_ADMIN', 'SALES_EXECUTIVE', 'DESIGNER', 'FINANCE'] },
    { href: '/notifications', label: 'Notifications', roles: null },
    { href: '/admin', label: 'Master data', roles: ['PORTAL_ADMIN', 'PORTAL_OWNER'] },
  ].filter((l) => l.roles === null || l.roles.includes(role));

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <span className="font-bold tracking-tight">AdMedia Hub</span>
        <nav aria-label="Main" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={pathname === l.href ? 'page' : undefined}
              className={
                pathname === l.href
                  ? 'font-semibold text-slate-900 underline underline-offset-4'
                  : 'text-slate-600 hover:text-slate-900'
              }
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm">
          <span className="hidden text-slate-600 sm:inline">
            {fullName} · <span className="text-xs uppercase tracking-wide">{role.replace(/_/g, ' ')}</span>
          </span>
          <button
            type="button"
            onClick={logout}
            className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
