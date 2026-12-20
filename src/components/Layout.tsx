import type { MouseEvent } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { BookOpen, ChartColumn, Globe2, House, Puzzle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BrandMark } from './BrandMark';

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
  { to: '/progress', label: 'Progress', icon: ChartColumn },
];

function handleSkipToContent(event: MouseEvent<HTMLAnchorElement>) {
  event.preventDefault();
  document.getElementById('main-content')?.focus();
}

function navClass({ isActive }: { isActive: boolean }) {
  return `nav-link${isActive ? ' is-active' : ''}`;
}

function mobileNavClass({ isActive }: { isActive: boolean }) {
  return `mobile-nav__link${isActive ? ' is-active' : ''}`;
}

export function Layout() {
  const { pathname } = useLocation();
  const isFocus = pathname.startsWith('/test/');

  return (
    <div className={`app-shell${isFocus ? ' app-shell--focus' : ''}`}>
      <a className="skip-link" href="#main-content" onClick={handleSkipToContent}>
        Skip to content
      </a>

      <header className={`topbar${isFocus ? ' topbar--focus' : ''}`}>
        <div className="topbar__inner">
          <Link to="/" className="brand" aria-label="KET Words home">
            <BrandMark size={42} className="brand__mark" />
            <span className="brand__text">
              <span className="brand__name">KET Words</span>
              <span className="brand__tag">A2 Key vocabulary</span>
            </span>
          </Link>

          {!isFocus && (
            <nav className="main-nav" aria-label="Primary navigation">
              {NAV_ITEMS.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className={navClass}>
                  {item.label}
                </NavLink>
              ))}
            </nav>
          )}
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className={`page${isFocus ? ' page--focus' : ''}`}
      >
        <Outlet />
      </main>

      {!isFocus && (
        <>
          <footer className="app-footer">
            <div className="app-footer__inner">
              <span>KET Words · A2 Key vocabulary practice</span>
              <span>Progress is saved in this browser.</span>
            </div>
          </footer>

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
        </>
      )}
    </div>
  );
}
