import { Link, NavLink, Outlet } from 'react-router-dom';
import { BookOpen, ChartColumn, Globe2, House, ListChecks, Puzzle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AccountMenu } from './AccountMenu';
import { Brand } from './Brand';
import { SkipLink } from './SkipLink';
import { ThemeToggle } from './ThemeToggle';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/units', label: 'Units', icon: BookOpen },
  { to: '/topics', label: 'Topics', icon: Globe2 },
  { to: '/roots', label: 'Roots', icon: Puzzle },
  { to: '/mistakes', label: 'Mistakes', icon: ListChecks },
  { to: '/progress', label: 'Progress', icon: ChartColumn },
];

const TOOLBAR_ITEMS = NAV_ITEMS.filter((item) => item.to !== '/');

function toolbarClass({ isActive }: { isActive: boolean }) {
  return `toolbar-link${isActive ? ' is-active' : ''}`;
}

function mobileNavClass({ isActive }: { isActive: boolean }) {
  return `mobile-nav__link${isActive ? ' is-active' : ''}`;
}

export function Layout() {
  return (
    <div className="app-shell">
      <SkipLink />

      <header className="topbar">
        <Brand />

        <div className="topbar-actions">
          <nav className="toolbar main-toolbar" aria-label="Primary navigation">
            {TOOLBAR_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={toolbarClass}>
                {item.label}
              </NavLink>
            ))}
            <span className="toolbar-divider" aria-hidden="true" />
            <Link className="btn-primary" to="/test/units/all/mixed?count=10">
              Start test
            </Link>
          </nav>
          <ThemeToggle />
          <AccountMenu />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="page">
        <Outlet />
      </main>

      <nav className="mobile-nav" aria-label="Primary mobile navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink key={item.to} to={item.to} end={item.end} className={mobileNavClass}>
              <Icon size={19} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
