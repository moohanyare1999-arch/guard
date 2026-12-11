import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Attendance } from '../lib/api';
import { durationFromMinutes, elapsedSince, timeOf } from '../lib/format';
import { useToast } from './ui';
import { IconClock, IconLock } from './icons';

interface DutyPanelProps {
  status: 'on_duty' | 'completed' | 'off_duty';
  openShift: Attendance | null;
  todayRecord: Attendance | null;
  shift: string | null;
  fullName: string;
  staffId?: string | null;
  onChanged: () => void;
}

/** Server-stamped duty clock. Guards can only start or end a shift — never edit times. */
export function DutyPanel({ status, openShift, todayRecord, shift, fullName, staffId, onChanged }: DutyPanelProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (status !== 'on_duty') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [status]);

  const act = async (kind: 'in' | 'out') => {
    setBusy(true);
    try {
      if (kind === 'in') {
        const result = await api.checkIn();
        toast.toast(`Checked in at ${timeOf(result.attendance.checkInAt)} — shift ${result.attendance.shift ?? '—'}.`, {
          title: 'Duty started',
        });
      } else {
        const result = await api.checkOut();
        toast.toast(
          `Duty closed. Total recorded: ${durationFromMinutes(result.attendance.dutyMinutes)}.`,
          { title: 'Duty ended' },
        );
      }
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update your duty status.');
    } finally {
      setBusy(false);
    }
  };

  const record = openShift ?? todayRecord;

  return (
    <div className="duty">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div className="eyebrow">Duty station</div>
          <div style={{ fontWeight: 700, marginTop: 4 }}>{fullName}</div>
          <div className="tiny muted">{staffId ?? '—'} · {shift ?? 'Shift not assigned'}</div>
        </div>
        <span className={`badge ${status === 'on_duty' ? 'green' : status === 'completed' ? 'gold' : 'grey'}`} style={{ padding: '5px 11px' }}>
          <span className="pip" />
          {status === 'on_duty' ? 'On duty' : status === 'completed' ? 'Shift complete' : 'Off duty'}
        </span>
      </div>

      <div style={{ marginTop: 18 }}>
        <div className="timer-label">{status === 'on_duty' ? 'Time on duty' : 'Total duty today'}</div>
        <div className="timer">
          {status === 'on_duty' && openShift
            ? elapsedSince(openShift.checkInAt, now)
            : durationFromMinutes(todayRecord?.dutyMinutes ?? null)}
        </div>
      </div>

      <div className="duty-meta">
        <div>
          <span>Check in</span>
          <strong className="mono">{timeOf(record?.checkInAt)}</strong>
        </div>
        <div>
          <span>Check out</span>
          <strong className="mono">{timeOf(record?.checkOutAt)}</strong>
        </div>
        <div>
          <span>Shift</span>
          <strong>{record?.shift ?? shift ?? '—'}</strong>
        </div>
        <div>
          <span>Work date</span>
          <strong className="mono">{record?.workDate ?? new Date().toISOString().slice(0, 10)}</strong>
        </div>
      </div>

      <div className="btn-row" style={{ marginTop: 16 }}>
        {status === 'on_duty' ? (
          <button className="btn primary block lg" onClick={() => act('out')} disabled={busy}>
            {busy ? <span className="spinner" /> : <IconClock size={19} />} Check out
          </button>
        ) : (
          <button className="btn primary block lg" onClick={() => act('in')} disabled={busy || status === 'completed'}>
            {busy ? <span className="spinner" /> : <IconClock size={19} />}
            {status === 'completed' ? 'Shift already closed today' : 'Check in for duty'}
          </button>
        )}
      </div>
      <div className="row tiny muted" style={{ marginTop: 10, gap: 6, alignItems: 'flex-start' }}>
        <IconLock size={13} />
        <span>
          Times are stamped by the security server on submission and cannot be edited by guards. Only an
          administrator can review duty records.
        </span>
      </div>
    </div>
  );
}
