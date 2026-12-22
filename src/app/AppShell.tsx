import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Clock, SlidersHorizontal, WifiOff } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { PreferencesDialog } from '../components/PreferencesDialog';
import { formatClock, formatFullDate, getTimeZoneAbbreviation } from '../lib/format';
import { usePreferences } from '../lib/preferences';
import { useNow } from '../lib/useNow';
import { useOnlineStatus } from '../lib/useOnlineStatus';
import { navItems } from './navigation';
import '../styles/shell.css';

export function AppShell() {
  const now = useNow(15_000);
  const isOnline = useOnlineStatus();
  const { preferences } = usePreferences();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const timeLabel = formatClock(now);
  const dateLabel = formatFullDate(now, true);
  const zoneAbbreviation = getTimeZoneAbbreviation(now);
  const preferenceHint = `${preferences.theme === 'dark' ? 'Dark' : 'Light'} · ${
    preferences.temperatureUnit === 'fahrenheit' ? '°F' : '°C'
  }`;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <aside className="sidebar">
        <NavLink to="/today" className="brand" aria-label="Whether — go to Today">
          <BrandMark size={42} />
          <span className="brand__text">
            <span className="brand__name">Whether</span>
            <span className="brand__tagline">weather · clock · calendar</span>
          </span>
        </NavLink>

        <nav className="sidebar__nav" aria-label="Main">
          <p className="sidebar__label">Your spaces</p>
          {navItems.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              className={({ isActive }) => `sidebar-link${isActive ? ' is-active' : ''}`}
            >
              <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar__footer">
          <button
            type="button"
            className="prefs-trigger prefs-trigger--sidebar"
            onClick={() => setSettingsOpen(true)}
            aria-haspopup="dialog"
          >
            <SlidersHorizontal size={18} strokeWidth={1.9} aria-hidden="true" />
            <span>Preferences</span>
            <span className="prefs-trigger__hint" aria-hidden="true">
              {preferenceHint}
            </span>
          </button>

          <section className="sidebar-clock" aria-label="Local clock">
            <div className="sidebar-clock__top">
              <span className="sidebar-clock__label">
                <span className="live-dot" aria-hidden="true" />
                Local time
              </span>
              <span className="sidebar-clock__zone">{zoneAbbreviation}</span>
            </div>
            <p className="sidebar-clock__time">{timeLabel}</p>
            <p className="sidebar-clock__date">{dateLabel}</p>
          </section>
        </div>
      </aside>

      <div className="app-column">
        <header className="mobile-topbar">
          <NavLink to="/today" className="brand brand--compact" aria-label="Whether — go to Today">
            <BrandMark size={36} />
            <span className="brand__name">Whether</span>
          </NavLink>
          <div className="mobile-topbar__actions">
            <span className="mobile-topbar__time">
              <Clock size={15} aria-hidden="true" />
              {timeLabel}
            </span>
            <button
              type="button"
              className="prefs-trigger prefs-trigger--icon"
              onClick={() => setSettingsOpen(true)}
              aria-haspopup="dialog"
              aria-label="Preferences"
            >
              <SlidersHorizontal size={18} strokeWidth={1.95} aria-hidden="true" />
            </button>
          </div>
        </header>

        <main id="main-content" className="main-content" tabIndex={-1}>
          {!isOnline && (
            <div className="offline-notice" role="status">
              <WifiOff size={16} aria-hidden="true" />
              <p>You are offline. Whether still works with the data saved on this device.</p>
            </div>
          )}
          <Outlet />
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Main">
        {navItems.map(({ path, label, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) => `bottom-nav__link${isActive ? ' is-active' : ''}`}
          >
            <span className="bottom-nav__icon" aria-hidden="true">
              <Icon size={20} strokeWidth={2} />
            </span>
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      {settingsOpen && <PreferencesDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
