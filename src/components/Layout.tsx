import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import type { AppNotification } from '../lib/api';
import { isAdminRole, useAuth } from '../context/AuthContext';
import { useRealtime } from '../lib/realtime';
import type { RealtimeEvent } from '../lib/realtime';
import { initials, relativeTime } from '../lib/format';
import { BrandLockup, ShieldLogo } from './Logo';
import {
  IconBell,
  IconCamera,
  IconChat,
  IconClock,
  IconClose,
  IconGear,
  IconHome,
  IconLogout,
  IconReport,
  IconUsers,
} from './icons';
import { useToast } from './ui';

interface NavItem {
  to: string;
  label: string;
  icon: (props: { size?: number }) => ReactNode;
  badge?: number;
  adminOnly?: boolean;
  primary?: boolean;
}

export function Layout({ children }: { children: ReactNode }) {
  const { user, unreadMessages, unreadNotifications, refresh, logout, setBadges } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const admin = isAdminRole(user?.role);

  const navItems = useMemo<NavItem[]>(() => {
    const items: NavItem[] = [
      { to: '/', label: 'Command', icon: IconHome, primary: true },
      { to: '/attendance', label: 'Attendance', icon: IconClock, primary: true },
      { to: '/reports', label: 'Reports', icon: IconReport, primary: true },
      { to: '/messages', label: 'Messages', icon: IconChat, badge: unreadMessages, primary: true },
      admin
        ? { to: '/team', label: 'Team', icon: IconUsers, primary: true }
        : { to: '/cctv', label: 'CCTV', icon: IconCamera, primary: true },
      { to: '/cctv', label: 'CCTV requests', icon: IconCamera },
      { to: '/team', label: 'Guard accounts', icon: IconUsers, adminOnly: true },
      { to: '/settings', label: 'Settings', icon: IconGear },
    ];
    return items.filter((item) => (item.adminOnly ? admin : true));
  }, [admin, unreadMessages]);

  const primaryNav = navItems.filter((item) => item.primary).slice(0, 5);
  const secondaryNav = navItems.filter((item) => !primaryNav.includes(item));

  const loadNotifications = useCallback(async () => {
    try {
      const data = await api.notifications();
      setNotifications(data.notifications);
      setBadges({ notifications: data.unread });
    } catch {
      /* notification drawer is non-critical */
    }
  }, [setBadges]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleRealtime = useCallback(
    (event: RealtimeEvent) => {
      if (event.type === 'hello') return;
      void refresh();
      void loadNotifications();
      if (event.type === 'notification' && typeof event.body === 'string') {
        toast.toast(event.body, { title: typeof event.title === 'string' ? event.title : 'Security alert' });
      }
      if (event.type === 'message' && location.pathname !== '/messages') {
        toast.toast(
          `${typeof event.senderName === 'string' ? event.senderName : 'A colleague'}: ${
            typeof event.preview === 'string' ? event.preview : 'new message'
          }`,
          { title: 'Department message' },
        );
      }
    },
    [refresh, loadNotifications, toast, location.pathname],
  );

  useRealtime(handleRealtime, Boolean(user));

  const openNotifications = async () => {
    setShowNotifications(true);
    await loadNotifications();
  };

  const markAllRead = async () => {
    try {
      await api.markNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
      setBadges({ notifications: 0 });
    } catch {
      toast.error('Could not update notifications.');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const currentLabel =
    navItems.find((item) => item.to === location.pathname)?.label ?? 'Command';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <BrandLockup />
        <nav>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} end={item.to === '/'}>
                <Icon size={19} />
                <span>{item.label}</span>
                {item.badge ? <span className="count">{item.badge}</span> : null}
              </NavLink>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <div className="row" style={{ gap: 10 }}>
            <div className="avatar">{initials(user?.fullName ?? 'HS')}</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 650, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.fullName}
              </div>
              <div className="tiny muted" style={{ textTransform: 'capitalize' }}>
                {user?.role === 'manager' ? 'Security manager' : user?.role} {user?.shift ? `· ${user.shift}` : ''}
              </div>
            </div>
          </div>
          <button className="btn sm ghost block" onClick={handleLogout}>
            <IconLogout size={16} /> Sign out
          </button>
        </div>
      </aside>

      <header className="topbar">
        <div className="brand">
          <ShieldLogo size={32} />
          <div className="brand-text">
            <strong>HOTEL SECURITY</strong>
            <span>{currentLabel}</span>
          </div>
        </div>
        <div className="topbar-actions">
          <button className="icon-btn" onClick={openNotifications} aria-label="Notifications">
            <IconBell size={19} />
            {unreadNotifications > 0 ? <span className="dot">{unreadNotifications > 9 ? '9+' : unreadNotifications}</span> : null}
          </button>
          <button className="icon-btn" onClick={() => setShowMenu(true)} aria-label="Account menu" style={{ padding: 0 }}>
            <div className="avatar sm" style={{ width: 38, height: 38, borderRadius: 12 }}>
              {initials(user?.fullName ?? 'HS')}
            </div>
          </button>
        </div>
      </header>

      <main className="main">
        {user?.mustChangePassword ? (
          <div className="alert gold" style={{ marginBottom: 14 }}>
            <IconGear size={17} />
            <div>
              <strong>Password change required.</strong> An administrator issued you a temporary password — set
              your own in Settings to secure your duty records.
            </div>
          </div>
        ) : null}
        {children}
      </main>

      <nav className="bottom-nav" aria-label="Primary">
        {primaryNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink key={item.to} to={item.to} end={item.to === '/'}>
              <Icon size={21} />
              <span>{item.label}</span>
              {item.badge ? <span className="badge-dot">{item.badge > 9 ? '9+' : item.badge}</span> : null}
            </NavLink>
          );
        })}
      </nav>

      {showNotifications ? (
        <div className="drawer" onClick={() => setShowNotifications(false)} role="presentation">
          <div className="drawer-panel" onClick={(event) => event.stopPropagation()}>
            <div className="row" style={{ marginBottom: 14 }}>
              <div>
                <div className="eyebrow">Alerts</div>
                <h2 className="display" style={{ fontSize: '1.2rem' }}>Notifications</h2>
              </div>
              <div className="spacer" />
              <button className="icon-btn" onClick={() => setShowNotifications(false)} aria-label="Close notifications">
                <IconClose size={17} />
              </button>
            </div>
            <button className="btn sm block" onClick={markAllRead} style={{ marginBottom: 12 }}>
              Mark all as read
            </button>
            {notifications.length === 0 ? (
              <div className="empty">
                <IconBell size={24} />
                <span>No notifications yet.</span>
              </div>
            ) : (
              notifications.map((notification) => (
                <div key={notification.id} className={`notif ${notification.readAt ? '' : 'unread'}`}>
                  {!notification.readAt ? <span className="n-dot" /> : null}
                  <div>
                    <div style={{ fontWeight: 650 }}>{notification.title}</div>
                    {notification.body ? <div className="muted small" style={{ marginTop: 2 }}>{notification.body}</div> : null}
                    <div className="tiny muted" style={{ marginTop: 4 }}>{relativeTime(notification.createdAt)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {showMenu ? (
        <div className="drawer" onClick={() => setShowMenu(false)} role="presentation">
          <div className="drawer-panel" onClick={(event) => event.stopPropagation()}>
            <div className="row" style={{ marginBottom: 16 }}>
              <div className="avatar lg">{initials(user?.fullName ?? 'HS')}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>{user?.fullName}</div>
                <div className="tiny muted">{user?.staffId ?? '—'} · {user?.role}</div>
              </div>
              <div className="spacer" />
              <button className="icon-btn" onClick={() => setShowMenu(false)} aria-label="Close menu">
                <IconClose size={17} />
              </button>
            </div>
            <div className="list">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className="list-item clickable"
                    onClick={() => setShowMenu(false)}
                  >
                    <Icon size={19} />
                    <div className="body">
                      <div className="title">{item.label}</div>
                    </div>
                    {item.badge ? <span className="badge gold">{item.badge}</span> : null}
                  </NavLink>
                );
              })}
            </div>
            <button className="btn danger block" style={{ marginTop: 16 }} onClick={handleLogout}>
              <IconLogout size={17} /> Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
