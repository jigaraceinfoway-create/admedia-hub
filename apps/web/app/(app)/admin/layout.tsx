import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession, canSeeMargin } from '@/lib/session';

/**
 * Every admin screen is Admin/Owner only (§4.25.2). The API enforces this too;
 * redirecting here just avoids rendering a page that would only show an error.
 */
const SECTIONS = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/rates', label: 'Rate cards' },
  { href: '/admin/tax', label: 'Tax' },
  { href: '/admin/approvals', label: 'Approvals' },
  { href: '/admin/cancellations', label: 'Cancellations' },
  { href: '/admin/commissions', label: 'Commissions' },
  { href: '/admin/operations', label: 'SLAs' },
  { href: '/admin/print', label: 'Print catalogue' },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = getSession()!;
  if (!canSeeMargin(session.user.role)) redirect('/');

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <nav aria-label="Master data" className="flex flex-wrap gap-x-4 gap-y-1 border-b border-slate-200 pb-3 text-sm">
        {SECTIONS.map((s) => (
          <Link key={s.href} href={s.href} className="text-slate-600 hover:text-slate-900">
            {s.label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
