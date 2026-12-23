import { Link, NavLink, Outlet } from 'react-router-dom';
import { BookOpen, ChartColumn, Globe2, House, ListChecks, Puzzle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { allLibrariesTestPath } from '../lib/banks';
import { normalizeDefaultMode } from '../lib/modes';
import { AccountMenu } from './AccountMenu';
import { Brand } from './Brand';
import { LanguageToggle } from './LanguageToggle';
import { SkipLink } from './SkipLink';
import { ThemeToggle } from './ThemeToggle';

type NavLabelKey = 'home' | 'units' | 'topics' | 'roots' | 'mistakes' | 'progress';

interface NavItem {
  to: string;
  labelKey: NavLabelKey;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', labelKey: 'home', icon: House, end: true },
  { to: '/units', labelKey: 'units', icon: BookOpen },
  { to: '/topics', labelKey: 'topics', icon: Globe2 },
  { to: '/roots', labelKey: 'roots', icon: Puzzle },
  { to: '/mistakes', labelKey: 'mistakes', icon: ListChecks },
  { to: '/progress', labelKey: 'progress', icon: ChartColumn },
];

const TOOLBAR_ITEMS = NAV_ITEMS.filter((item) => item.to !== '/');

function toolbarClass({ isActive }: { isActive: boolean }) {
  return `toolbar-link${isActive ? ' is-active' : ''}`;
}

function mobileNavClass({ isActive }: { isActive: boolean }) {
  return `mobile-nav__link${isActive ? ' is-active' : ''}`;
}

export function Layout() {
  const { m } = useI18n();
  const { user } = useAuth();
  // The global Start test shortcut draws from every library with the account's default mode.
  const startTestPath = allLibrariesTestPath(normalizeDefaultMode(user?.defaultMode), 10);

  return (
    <div className="app-shell">
      <SkipLink />

      <header className="topbar">
        <Brand />

        <div className="topbar-actions">
          <nav className="toolbar main-toolbar" aria-label={m.nav.primary}>
            {TOOLBAR_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={toolbarClass}>
                {m.nav[item.labelKey]}
              </NavLink>
            ))}
            <span className="toolbar-divider" aria-hidden="true" />
            <Link className="btn-primary" to={startTestPath}>
              {m.nav.startTest}
            </Link>
          </nav>
          <ThemeToggle />
          <LanguageToggle />
          <AccountMenu />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="page">
        <Outlet />
      </main>

      <nav className="mobile-nav" aria-label={m.nav.primaryMobile}>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink key={item.to} to={item.to} end={item.end} className={mobileNavClass}>
              <Icon size={19} aria-hidden="true" />
              <span>{m.nav[item.labelKey]}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}