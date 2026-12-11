import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import type { AdminDashboard, Dashboard, GuardDashboard } from '../lib/api';
import { isAdminRole, useAuth } from '../context/AuthContext';
import { Card, CardHead, Empty, Loading, Stat, Badge } from '../components/ui';
import { DutyPanel } from '../components/DutyPanel';
import { durationFromMinutes, relativeTime, timeOf } from '../lib/format';
import {
  IconAlert,
  IconCamera,
  IconChat,
  IconClock,
  IconReport,
  IconUsers,
} from '../components/icons';

function isAdminDashboard(data: Dashboard): data is AdminDashboard {
  return 'guards' in data.stats;
}

export default function Dashboard() {
  const { user, meta } = useAuth();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api.dashboard());
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your dashboard.');
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 45000);
    return () => clearInterval(timer);
  }, [load]);

  if (error) {
    return (
      <Card>
        <div className="alert error">
          <IconAlert size={17} />
          <div>{error}</div>
        </div>
      </Card>
    );
  }

  if (!data) return <Loading label="Loading command centre…" />;

  const admin = isAdminRole(user?.role);
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">{meta?.hotelName ?? 'Hotel'} · security operations</div>
          <h1 className="display">{admin ? 'Command centre' : greeting + ', ' + (user?.fullName.split(' ')[0] ?? 'Officer')}</h1>
          <p>
            {admin
              ? `Live duty status and incident oversight for ${data.today}.`
              : `${data.today} · ${user?.shift ?? 'Shift not assigned'} · private duty record`}
          </p>
        </div>
        <Badge tone="gold" pip>
          {data.today}
        </Badge>
      </div>

      {isAdminDashboard(data) ? <AdminView data={data} onRefresh={load} /> : <GuardView data={data} onRefresh={load} />}
    </div>
  );
}

function AdminView({ data, onRefresh }: { data: AdminDashboard; onRefresh: () => void }) {
  const stats = data.stats;
  return (
    <>
      <div className="grid two four">
        <Stat label="Guards on strength" value={stats.guards} foot={`${stats.disabled} disabled`} accent />
        <Stat label="On duty now" value={stats.onDuty} foot="Live server attendance" gold />
        <Stat label="Reports today" value={stats.reportsToday} foot={`${stats.reportsPending} awaiting review`} />
        <Stat label="Open CCTV requests" value={stats.cctvOpen} foot="Awaiting response" />
      </div>

      <div className="split wide-left">
        <Card gold>
          <CardHead
            title="Guards on duty"
            sub="Server-stamped check-ins for today"
            action={
              <Link className="btn sm" to="/attendance">
                <IconClock size={15} /> Roster
              </Link>
            }
          />
          {data.onDuty.length === 0 ? (
            <Empty text="No guard has checked in yet today." icon={<IconUsers size={26} />} />
          ) : (
            <div className="list">
              {data.onDuty.map((entry) => (
                <div className="list-item" key={`${entry.staffId ?? entry.fullName}-${entry.since}`}>
                  <div className="avatar">{entry.fullName.slice(0, 2).toUpperCase()}</div>
                  <div className="body">
                    <div className="title">{entry.fullName}</div>
                    <div className="meta">
                      <span>{entry.staffId ?? '—'}</span>
                      <span>·</span>
                      <span>{entry.shift ?? 'No shift'}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <Badge tone="green" pip>On duty</Badge>
                    <div className="tiny muted" style={{ marginTop: 4 }}>since {timeOf(entry.since)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="stack">
          <Card>
            <CardHead
              title="Reports awaiting review"
              sub={`${stats.reportsPending} pending`}
              action={
                <Link className="btn sm" to="/reports">
                  <IconReport size={15} /> Open
                </Link>
              }
            />
            {data.recentReports.length === 0 ? (
              <Empty text="No reports submitted yet." icon={<IconReport size={24} />} />
            ) : (
              <div className="list">
                {data.recentReports.slice(0, 4).map((report) => (
                  <Link className="list-item clickable" to="/reports" key={report.id}>
                    <div className="body">
                      <div className="title">{report.title}</div>
                      <div className="meta">
                        <span>{report.guardName ?? 'Guard'}</span>
                        <span>·</span>
                        <span>{report.categoryLabel}</span>
                      </div>
                    </div>
                    <Badge tone={report.priority === 'critical' ? 'red' : report.priority === 'high' ? 'amber' : 'grey'}>
                      {report.priority}
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHead title="Duty hours this week" sub="All guard records" />
            <div className="row" style={{ alignItems: 'baseline', gap: 8 }}>
              <span className="display" style={{ fontSize: '2rem', color: 'var(--gold-2)' }}>
                {stats.dutyHoursThisWeek}
              </span>
              <span className="small muted">hours recorded</span>
            </div>
            <div className="divider" />
            <div className="btn-row">
              <Link className="btn sm" to="/team">
                <IconUsers size={15} /> Manage guards
              </Link>
              <Link className="btn sm" to="/cctv">
                <IconCamera size={15} /> CCTV
              </Link>
              <Link className="btn sm" to="/messages">
                <IconChat size={15} /> Messages {stats.unreadMessages > 0 ? `(${stats.unreadMessages})` : ''}
              </Link>
            </div>
          </Card>
        </div>
      </div>

      <Card>
        <CardHead title="Department oversight" sub="Everything the command centre tracks" />
        <div className="grid three">
          <div className="list-item">
            <IconReport size={19} />
            <div className="body">
              <div className="title">{stats.reportsToday} reports today</div>
              <div className="meta">Incidents, VIP notes and handovers</div>
            </div>
          </div>
          <div className="list-item">
            <IconCamera size={19} />
            <div className="body">
              <div className="title">{stats.cctvOpen} CCTV requests open</div>
              <div className="meta">Assistance from the control room</div>
            </div>
          </div>
          <div className="list-item">
            <IconClock size={19} />
            <div className="body">
              <div className="title">{stats.onDuty} of {stats.guards} on duty</div>
              <div className="meta">Refreshed {relativeTime(new Date().toISOString())}</div>
            </div>
          </div>
        </div>
        <div className="btn-row" style={{ marginTop: 14 }}>
          <button className="btn sm" onClick={onRefresh}>
            <IconClock size={15} /> Refresh live status
          </button>
        </div>
      </Card>
    </>
  );
}

function GuardView({ data, onRefresh }: { data: GuardDashboard; onRefresh: () => void }) {
  const { user } = useAuth();
  return (
    <>
      <DutyPanel
        status={data.duty.status}
        openShift={data.duty.openShift}
        todayRecord={data.duty.todayRecord}
        shift={data.shift}
        fullName={user?.fullName ?? ''}
        staffId={user?.staffId}
        onChanged={onRefresh}
      />

      <div className="grid two four">
        <Stat label="Duty this week" value={`${data.stats.dutyHoursThisWeek}h`} foot={`${data.stats.shiftsThisWeek} shifts`} gold />
        <Stat label="My reports today" value={data.stats.reportsToday} foot="Daily duty reporting" />
        <Stat label="My CCTV requests" value={data.stats.cctvOpen} foot="Open with control room" />
        <Stat label="Unread messages" value={data.stats.unreadMessages} foot={`${data.stats.notifications} notifications`} />
      </div>

      <div className="split">
        <Card gold>
          <CardHead
            title="Admin announcements"
            sub="From the security manager"
            action={
              <Link className="btn sm" to="/messages">
                <IconChat size={15} /> Open chat
              </Link>
            }
          />
          {data.announcements.length === 0 ? (
            <Empty text="No announcements posted yet." icon={<IconChat size={24} />} />
          ) : (
            <div className="list">
              {data.announcements.map((announcement) => (
                <div className="list-item" key={announcement.id}>
                  <div className="body">
                    <div className="title wrap-anywhere">{announcement.body}</div>
                    <div className="meta">
                      <span>{announcement.senderName}</span>
                      <span>·</span>
                      <span>{relativeTime(announcement.createdAt)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHead title="Quick actions" sub="Your post tools" />
          <div className="list">
            <Link className="list-item clickable" to="/reports">
              <IconReport size={19} />
              <div className="body">
                <div className="title">Submit daily duty report</div>
                <div className="meta">Incidents, VIP notes, equipment, handover</div>
              </div>
            </Link>
            <Link className="list-item clickable" to="/cctv">
              <IconCamera size={19} />
              <div className="body">
                <div className="title">Request CCTV assistance</div>
                <div className="meta">Location, time, priority and photo</div>
              </div>
            </Link>
            <Link className="list-item clickable" to="/attendance">
              <IconClock size={19} />
              <div className="body">
                <div className="title">My attendance history</div>
                <div className="meta">
                  Total today: {durationFromMinutes(data.duty.todayRecord?.dutyMinutes ?? null)}
                </div>
              </div>
            </Link>
          </div>
        </Card>
      </div>
    </>
  );
}
