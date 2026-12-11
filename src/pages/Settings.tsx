import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Meta } from '../lib/api';
import { isAdminRole, useAuth } from '../context/AuthContext';
import { Badge, Card, CardHead, Empty, Field, Loading, PasswordInput, useToast } from '../components/ui';
import { dateOf, relativeTime, timeOf, titleCase } from '../lib/format';
import { canInstall, isStandalone, promptInstall } from '../lib/pwa';
import {
  IconBuilding,
  IconCheck,
  IconDownload,
  IconLock,
  IconLogout,
  IconShield,
  IconUsers,
} from '../components/icons';

interface AuditEntry {
  id: string;
  actorName: string;
  action: string;
  entity: string;
  detail: string;
  ip: string;
  createdAt: string;
}

export default function Settings() {
  const { user, meta, logout } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(true);
  const [installed, setInstalled] = useState(false);
  const admin = isAdminRole(user?.role);

  useEffect(() => {
    setInstalled(isStandalone());
  }, []);

  useEffect(() => {
    if (!admin) {
      setLoadingAudit(false);
      return;
    }
    void (async () => {
      try {
        const data = await api.audit();
        setEntries(data.entries);
      } catch {
        setEntries([]);
      } finally {
        setLoadingAudit(false);
      }
    })();
  }, [admin]);

  const changePassword = async () => {
    if (next.length < 8) {
      toast.error('The new password must be at least 8 characters.');
      return;
    }
    if (next !== confirm) {
      toast.error('The two new passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      await api.changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      toast.toast('Your password has been updated.', { title: 'Password changed' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change your password.');
    } finally {
      setSaving(false);
    }
  };

  const install = async () => {
    const ok = await promptInstall();
    if (ok) {
      setInstalled(true);
      toast.toast('HOTEL SECURITY COMMAND was added to your device.');
    } else {
      toast.toast('Use your browser menu → “Add to Home screen” to install.', { title: 'Install manually' });
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Configuration</div>
          <h1 className="display">Settings</h1>
          <p>Your account, security, installation and system status.</p>
        </div>
      </div>

      <div className="grid two">
        <Card gold>
          <CardHead title="Your account" sub="Details managed by the security administrator" />
          <div className="kv">
            <div>
              <span>Name</span>
              <strong>{user?.fullName}</strong>
            </div>
            <div>
              <span>Staff ID</span>
              <strong className="mono">{user?.staffId ?? '—'}</strong>
            </div>
            <div>
              <span>Role</span>
              <strong>{titleCase(user?.role ?? '')}</strong>
            </div>
            <div>
              <span>Shift</span>
              <strong>{user?.shift ?? '—'}</strong>
            </div>
            <div>
              <span>Gmail</span>
              <strong className="wrap-anywhere">{user?.email ?? '—'}</strong>
            </div>
            <div>
              <span>Mobile</span>
              <strong className="mono">{user?.mobile ?? '—'}</strong>
            </div>
            <div>
              <span>Last login</span>
              <strong>{user?.lastLoginAt ? relativeTime(user.lastLoginAt) : 'This session'}</strong>
            </div>
            <div>
              <span>Member since</span>
              <strong>{dateOf(user?.createdAt)}</strong>
            </div>
          </div>
        </Card>

        <Card>
          <CardHead title="Change password" sub="Use at least 8 characters" />
          <div className="stack" style={{ gap: 12 }}>
            <Field label="Current password">
              <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" />
            </Field>
            <Field label="New password">
              <PasswordInput value={next} onChange={setNext} autoComplete="new-password" />
            </Field>
            <Field label="Confirm new password">
              <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" />
            </Field>
            <button className="btn primary" onClick={changePassword} disabled={saving}>
              {saving ? <span className="spinner" /> : <IconLock size={16} />} Update password
            </button>
          </div>
        </Card>
      </div>

      <div className="grid two">
        <Card>
          <CardHead title="Install on Android" sub="Runs full-screen like a native app" />
          <div className="stack" style={{ gap: 12 }}>
            <p className="small muted">
              {installed
                ? 'HOTEL SECURITY COMMAND is already installed on this device.'
                : 'Add the command centre to your home screen for one-tap access, offline shell and push-ready alerts.'}
            </p>
            <div className="btn-row">
              <button className="btn primary" onClick={install} disabled={installed || !canInstall()}>
                <IconDownload size={16} /> {installed ? 'Installed' : 'Install app'}
              </button>
              <Badge tone={installed ? 'green' : 'grey'}>{installed ? 'Installed' : 'PWA ready'}</Badge>
            </div>
            {!canInstall() && !installed ? (
              <p className="tiny muted">
                If the install button is unavailable, open the browser menu and choose “Add to Home screen”.
              </p>
            ) : null}
          </div>
        </Card>

        <Card>
          <CardHead title="System status" sub="Live platform information" />
          <div className="kv">
            <div>
              <span>Hotel</span>
              <strong>{meta?.hotelName ?? '—'}</strong>
            </div>
            <div>
              <span>Database</span>
              <strong>{meta?.database ?? '—'}</strong>
            </div>
            <div>
              <span>Server time</span>
              <strong className="mono">{meta ? timeOf(meta.serverTime) : '—'}</strong>
            </div>
            <div>
              <span>Timezone</span>
              <strong>{meta?.timezone ?? '—'}</strong>
            </div>
            <div>
              <span>Duty date</span>
              <strong className="mono">{meta?.today ?? '—'}</strong>
            </div>
            <div>
              <span>Realtime</span>
              <strong>Server-sent events</strong>
            </div>
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button className="btn ghost" onClick={() => void logout()}>
              <IconLogout size={16} /> Sign out
            </button>
          </div>
        </Card>
      </div>

      {admin ? (
        <Card>
          <CardHead title="Security audit trail" sub="Latest privileged actions" />
          {loadingAudit ? (
            <Loading label="Loading audit trail…" />
          ) : entries.length === 0 ? (
            <Empty text="No audit entries recorded yet." icon={<IconShield size={26} />} />
          ) : (
            <div className="list">
              {entries.map((entry) => (
                <div className="list-item" key={entry.id}>
                  <div className="avatar sm">
                    <IconCheck size={14} />
                  </div>
                  <div className="body">
                    <div className="title">{titleCase(entry.action.replace(/[._]/g, ' '))}</div>
                    <div className="meta">
                      <span>{entry.actorName}</span>
                      <span>·</span>
                      <span>{entry.entity}</span>
                      {entry.detail ? (
                        <>
                          <span>·</span>
                          <span className="wrap-anywhere">{entry.detail}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="stack" style={{ gap: 2, alignItems: 'flex-end' }}>
                    <span className="tiny muted">{relativeTime(entry.createdAt)}</span>
                    <span className="tiny muted mono">{entry.ip}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <CardHead title="Privacy" sub="What you can see" />
          <div className="stack" style={{ gap: 10 }}>
            <div className="row tight">
              <IconShield size={16} />
              <span className="small">You can only see your own attendance records and your own reports.</span>
            </div>
            <div className="row tight">
              <IconUsers size={16} />
              <span className="small">The department group chat is shared with all guards and command staff.</span>
            </div>
            <div className="row tight">
              <IconBuilding size={16} />
              <span className="small">Attendance times are stamped by the server and cannot be edited by guards.</span>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

export type { Meta };
