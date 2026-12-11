import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import type { Attendance as AttendanceRecord, RosterEntry } from '../lib/api';
import { isAdminRole, useAuth } from '../context/AuthContext';
import { DutyPanel } from '../components/DutyPanel';
import { Badge, Card, CardHead, Empty, Field, Loading, Stat } from '../components/ui';
import { dateOf, durationFromMinutes, timeOf, todayInput, shiftDays } from '../lib/format';
import { IconAlert, IconClock, IconDownload, IconUsers } from '../components/icons';

const STATUS_TONE = {
  on_duty: 'green',
  completed: 'gold',
  off_duty: 'grey',
} as const;

export default function Attendance() {
  const { user, meta } = useAuth();
  const admin = isAdminRole(user?.role);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Duty records</div>
          <h1 className="display">Attendance</h1>
          <p>
            {admin
              ? 'Server-stamped duty records for every guard — guards cannot alter their own timestamps.'
              : 'Your private duty record. Check in and out; the server stamps every timestamp.'}
          </p>
        </div>
        <Badge tone="gold">{meta?.timezone ?? 'UTC'}</Badge>
      </div>
      {admin ? <AdminAttendance /> : <GuardAttendance />}
    </div>
  );
}

function GuardAttendance() {
  const { user } = useAuth();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [openShift, setOpenShift] = useState<AttendanceRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await api.myAttendance();
      setRecords(data.records);
      setOpenShift(data.openShift);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your attendance.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const todayRecord = useMemo(() => {
    const today = todayInput();
    return records.find((record) => record.workDate === today) ?? null;
  }, [records]);

  const status: 'on_duty' | 'completed' | 'off_duty' = openShift
    ? 'on_duty'
    : todayRecord
      ? 'completed'
      : 'off_duty';

  const totals = useMemo(() => {
    const week = records.filter((record) => record.workDate >= shiftDays(-6));
    const minutes = week.reduce((sum, record) => sum + (record.dutyMinutes ?? 0), 0);
    return { shifts: week.length, hours: Math.round((minutes / 60) * 10) / 10 };
  }, [records]);

  if (loading) return <Loading label="Loading your duty record…" />;

  return (
    <>
      {error ? (
        <div className="alert error">
          <IconAlert size={17} />
          <div>{error}</div>
        </div>
      ) : null}

      <div className="split">
        <DutyPanel
          status={status}
          openShift={openShift}
          todayRecord={todayRecord}
          shift={user?.shift ?? null}
          fullName={user?.fullName ?? ''}
          staffId={user?.staffId}
          onChanged={load}
        />
        <div className="grid two">
          <Stat label="Shifts this week" value={totals.shifts} foot="Last 7 days" />
          <Stat label="Hours this week" value={`${totals.hours}h`} foot="Server-calculated" gold />
          <Stat label="Today" value={durationFromMinutes(todayRecord?.dutyMinutes ?? null)} foot={todayRecord?.status === 'on_duty' ? 'Still on duty' : 'Total duty'} />
          <Stat label="Records" value={records.length} foot="Your duty history" />
        </div>
      </div>

      <Card>
        <CardHead title="My duty history" sub="Last 30 shifts — read only" />
        {records.length === 0 ? (
          <Empty text="No duty records yet. Check in above to start your first shift." icon={<IconClock size={26} />} />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Shift</th>
                  <th>Check in</th>
                  <th>Check out</th>
                  <th>Duty hours</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={record.id}>
                    <td className="mono nowrap">{record.workDate}</td>
                    <td>{record.shift ?? '—'}</td>
                    <td className="mono nowrap">{timeOf(record.checkInAt)}</td>
                    <td className="mono nowrap">{timeOf(record.checkOutAt)}</td>
                    <td className="mono nowrap">{durationFromMinutes(record.dutyMinutes)}</td>
                    <td>
                      <Badge tone={STATUS_TONE[record.status]}>{record.status === 'on_duty' ? 'On duty' : 'Completed'}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function AdminAttendance() {
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [summary, setSummary] = useState({ total: 0, onDutyCount: 0, completedToday: 0 });
  const [date, setDate] = useState(todayInput());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRoster = useCallback(async () => {
    try {
      const data = await api.liveRoster();
      setRoster(data.roster);
      setSummary({ total: data.total, onDutyCount: data.onDutyCount, completedToday: data.completedToday });
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the live roster.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRecords = useCallback(async () => {
    try {
      const data = await api.attendanceRecords({ date });
      setRecords(data.records);
    } catch {
      setRecords([]);
    }
  }, [date]);

  useEffect(() => {
    void loadRoster();
    const timer = setInterval(() => void loadRoster(), 30000);
    return () => clearInterval(timer);
  }, [loadRoster]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const totalMinutes = records.reduce((sum, record) => sum + (record.dutyMinutes ?? 0), 0);

  if (loading) return <Loading label="Loading live roster…" />;

  return (
    <>
      {error ? (
        <div className="alert error">
          <IconAlert size={17} />
          <div>{error}</div>
        </div>
      ) : null}

      <div className="grid two four">
        <Stat label="Guards on strength" value={summary.total} foot="Active duty accounts" accent />
        <Stat label="On duty now" value={summary.onDutyCount} foot="Live check-ins" gold />
        <Stat label="Completed today" value={summary.completedToday} foot="Checked out" />
        <Stat label="Hours today" value={`${Math.round((totalMinutes / 60) * 10) / 10}h`} foot={`${records.length} records`} />
      </div>

      <Card gold>
        <CardHead
          title="Live duty status"
          sub="All guard accounts · refreshes every 30s"
          action={
            <button className="btn sm" onClick={() => void loadRoster()}>
              <IconClock size={15} /> Refresh
            </button>
          }
        />
        {roster.length === 0 ? (
          <Empty text="No guard accounts yet. Add your team from the Team screen." icon={<IconUsers size={26} />} />
        ) : (
          <div className="grid two three">
            {roster.map((entry) => (
              <div className="list-item" key={entry.userId}>
                <div className="avatar">{entry.fullName.slice(0, 2).toUpperCase()}</div>
                <div className="body">
                  <div className="title">{entry.fullName}</div>
                  <div className="meta">
                    <span>{entry.staffId ?? '—'}</span>
                    <span>·</span>
                    <span>{entry.shift ?? 'No shift'}</span>
                  </div>
                  <div className="meta">
                    {entry.status === 'on_duty' ? (
                      <span>In {timeOf(entry.todayCheckIn)}</span>
                    ) : entry.status === 'completed' ? (
                      <span>{timeOf(entry.todayCheckIn)} → {timeOf(entry.todayCheckOut)} · {durationFromMinutes(entry.todayMinutes)}</span>
                    ) : (
                      <span>Not checked in today</span>
                    )}
                  </div>
                </div>
                <Badge tone={STATUS_TONE[entry.status]} pip={entry.status === 'on_duty'}>
                  {entry.status === 'on_duty' ? 'On duty' : entry.status === 'completed' ? 'Done' : 'Off'}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHead
          title="Attendance register"
          sub="Every check-in and check-out stamped by the server"
          action={
            <div className="row tight">
              <input
                className="input"
                style={{ width: 158, minHeight: 38 }}
                type="date"
                value={date}
                max={todayInput()}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>
          }
        />
        {records.length === 0 ? (
          <Empty text={`No attendance records for ${date}.`} icon={<IconClock size={26} />} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Guard</th>
                    <th>Staff ID</th>
                    <th>Shift</th>
                    <th>Check in</th>
                    <th>Check out</th>
                    <th>Duty hours</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((record) => (
                    <tr key={record.id}>
                      <td>{record.guardName ?? '—'}</td>
                      <td className="mono nowrap">{record.staffId ?? '—'}</td>
                      <td>{record.shift ?? '—'}</td>
                      <td className="mono nowrap">{timeOf(record.checkInAt)}</td>
                      <td className="mono nowrap">{timeOf(record.checkOutAt)}</td>
                      <td className="mono nowrap">{durationFromMinutes(record.dutyMinutes)}</td>
                      <td>
                        <Badge tone={STATUS_TONE[record.status]}>{record.status === 'on_duty' ? 'On duty' : 'Completed'}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
              <span className="small muted">
                {records.length} records · {Math.round((totalMinutes / 60) * 10) / 10} duty hours on {dateOf(`${date}T00:00:00Z`)}
              </span>
              <a
                className="btn sm"
                href={`/api/export/attendance.csv?date=${date}`}
                onClick={(event) => {
                  event.preventDefault();
                  window.location.href = `/api/export/attendance.csv?date=${date}`;
                }}
              >
                <IconDownload size={15} /> Export register (CSV)
              </a>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
