import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { CctvRequest, Meta } from '../lib/api';
import { isAdminRole, useAuth } from '../context/AuthContext';
import {
  Badge,
  Card,
  CardHead,
  Empty,
  Field,
  Loading,
  Modal,
  PhotoPicker,
  PhotoThumb,
  PhotoViewer,
  useToast,
} from '../components/ui';
import { relativeTime, STATUS_LABELS, timeOf, titleCase, todayInput } from '../lib/format';
import { IconAlert, IconCamera, IconCheck, IconEdit, IconPhoto, IconSearch } from '../components/icons';

const PRIORITY_TONE: Record<string, 'gold' | 'green' | 'amber' | 'red' | 'grey'> = {
  low: 'grey',
  normal: 'gold',
  high: 'amber',
  critical: 'red',
};

const STATUS_TONE: Record<string, 'gold' | 'green' | 'amber' | 'red' | 'grey'> = {
  pending: 'amber',
  acknowledged: 'gold',
  in_progress: 'gold',
  completed: 'green',
  rejected: 'red',
};

export default function Cctv() {
  const { user, meta } = useAuth();
  const canRespond = isAdminRole(user?.role) || user?.role === 'cctv';

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Control room assistance</div>
          <h1 className="display">CCTV requests</h1>
          <p>
            {canRespond
              ? 'Review guard assistance requests, respond with findings and track status to completion.'
              : 'Request CCTV assistance with location, time and priority. Track the control room response here.'}
          </p>
        </div>
        <Badge tone="gold">{canRespond ? 'Control room' : 'My requests'}</Badge>
      </div>
      {canRespond ? <ResponderView meta={meta} /> : <RequesterView />}
    </div>
  );
}

/* --------------------------------------------------------------- requester */

function RequesterView() {
  const { meta } = useAuth();
  const toast = useToast();
  const [requests, setRequests] = useState<CctvRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [form, setForm] = useState({
    location: '',
    description: '',
    requestDate: todayInput(),
    requestTime: '',
    priority: 'normal',
    photo: null as string | null,
  });

  const load = useCallback(async () => {
    try {
      const data = await api.cctv({ mine: '1' });
      setRequests(data.requests);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load your CCTV requests.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    if (form.location.trim().length < 3) {
      toast.error('Enter the camera location or area.');
      return;
    }
    if (form.description.trim().length < 10) {
      toast.error('Describe what footage or assistance you need (10+ characters).');
      return;
    }
    setSaving(true);
    try {
      await api.createCctv({
        location: form.location.trim(),
        description: form.description.trim(),
        requestDate: form.requestDate,
        requestTime: form.requestTime || null,
        priority: form.priority,
        photo: form.photo,
      });
      toast.toast('The control room has been notified.', { title: 'CCTV request sent' });
      setForm({
        location: '',
        description: '',
        requestDate: todayInput(),
        requestTime: '',
        priority: 'normal',
        photo: null,
      });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send that request.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card gold>
        <CardHead title="New CCTV assistance request" sub="Reviewed by the security manager and CCTV staff" />
        <div className="stack" style={{ gap: 12 }}>
          <Field label="Camera location / area" hint="e.g. Lobby lift 2, Pool deck camera 4, VIP corridor">
            <input
              className="input"
              value={form.location}
              maxLength={160}
              placeholder="Where should the control room look?"
              onChange={(event) => setForm((prev) => ({ ...prev, location: event.target.value }))}
            />
          </Field>
          <div className="grid two three">
            <Field label="Date">
              <input
                className="input"
                type="date"
                value={form.requestDate}
                max={todayInput()}
                onChange={(event) => setForm((prev) => ({ ...prev, requestDate: event.target.value }))}
              />
            </Field>
            <Field label="Time (optional)">
              <input
                className="input"
                type="time"
                value={form.requestTime}
                onChange={(event) => setForm((prev) => ({ ...prev, requestTime: event.target.value }))}
              />
            </Field>
            <Field label="Priority">
              <select
                className="input"
                value={form.priority}
                onChange={(event) => setForm((prev) => ({ ...prev, priority: event.target.value }))}
              >
                {(meta?.priorities ?? ['low', 'normal', 'high', 'critical']).map((priority) => (
                  <option key={priority} value={priority}>
                    {titleCase(priority)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="What do you need?">
            <textarea
              className="input"
              rows={4}
              value={form.description}
              maxLength={3000}
              placeholder="Describe the incident and the footage or assistance required…"
              onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
            />
          </Field>
          <PhotoPicker value={form.photo} onChange={(photo) => setForm((prev) => ({ ...prev, photo }))} label="Reference photo (optional)" />
          <button className="btn primary block" onClick={submit} disabled={saving}>
            {saving ? <span className="spinner" /> : <IconCamera size={17} />}
            {saving ? 'Sending…' : 'Send CCTV request'}
          </button>
        </div>
      </Card>

      <Card>
        <CardHead title="My CCTV requests" sub={`${requests.length} total`} />
        {loading ? (
          <Loading label="Loading your requests…" />
        ) : requests.length === 0 ? (
          <Empty text="No CCTV requests yet." icon={<IconCamera size={26} />} />
        ) : (
          <div className="list">
            {requests.map((request) => (
              <div className="list-item" key={request.id}>
                <div className="body">
                  <div className="title">{request.location}</div>
                  <div className="meta">
                    <span>{request.requestDate}</span>
                    {request.requestTime ? (
                      <>
                        <span>·</span>
                        <span>{request.requestTime}</span>
                      </>
                    ) : null}
                    <span>·</span>
                    <span>{relativeTime(request.createdAt)}</span>
                  </div>
                  <p className="small muted wrap-anywhere" style={{ margin: '6px 0 0' }}>
                    {request.description}
                  </p>
                  {request.response ? (
                    <p className="small" style={{ margin: '6px 0 0', color: 'var(--gold-2)' }}>
                      Control room: {request.response}
                    </p>
                  ) : null}
                  {request.photo ? (
                    <div style={{ marginTop: 8 }}>
                      <PhotoThumb src={`/api/files/${request.photo.id}`} onClick={() => setViewer(`/api/files/${request.photo!.id}`)} />
                    </div>
                  ) : null}
                </div>
                <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
                  <Badge tone={STATUS_TONE[request.status] ?? 'grey'}>{STATUS_LABELS[request.status] ?? request.status}</Badge>
                  <Badge tone={PRIORITY_TONE[request.priority] ?? 'grey'}>{request.priority}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <PhotoViewer src={viewer} onClose={() => setViewer(null)} />
    </>
  );
}

/* -------------------------------------------------------------- responder */

function ResponderView({ meta }: { meta: Meta | null }) {
  const toast = useToast();
  const [requests, setRequests] = useState<CctvRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [active, setActive] = useState<CctvRequest | null>(null);
  const [form, setForm] = useState({ status: 'acknowledged', response: '' });
  const [saving, setSaving] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const params: Record<string, string> = {};
      if (search.trim()) params.search = search.trim();
      if (status) params.status = status;
      const data = await api.cctv(params);
      setRequests(data.requests);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load CCTV requests.');
    } finally {
      setLoading(false);
    }
  }, [search, status, toast]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 220);
    return () => clearTimeout(timer);
  }, [load]);

  const open = (request: CctvRequest) => {
    setActive(request);
    setForm({
      status: request.status === 'pending' ? 'acknowledged' : request.status,
      response: request.response ?? '',
    });
  };

  const save = async () => {
    if (!active) return;
    if (form.response.trim().length < 3) {
      toast.error('Add a short response for the guard.');
      return;
    }
    setSaving(true);
    try {
      await api.respondCctv(active.id, form.status, form.response.trim());
      toast.toast('The guard has been notified of your response.', { title: 'Request updated' });
      setActive(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update that request.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="grid two four">
        <div className="stat accent">
          <span className="label">Requests shown</span>
          <span className="value">{requests.length}</span>
          <span className="foot">Filtered view</span>
        </div>
        <div className="stat">
          <span className="label">Pending</span>
          <span className="value gold">{requests.filter((r) => r.status === 'pending').length}</span>
          <span className="foot">Awaiting first response</span>
        </div>
        <div className="stat">
          <span className="label">In progress</span>
          <span className="value">
            {requests.filter((r) => r.status === 'acknowledged' || r.status === 'in_progress').length}
          </span>
          <span className="foot">Being handled</span>
        </div>
        <div className="stat">
          <span className="label">Critical</span>
          <span className="value">{requests.filter((r) => r.priority === 'critical').length}</span>
          <span className="foot">Highest priority</span>
        </div>
      </div>

      <Card>
        <CardHead title="Filter requests" sub="Search by location, guard or description" />
        <div className="grid two">
          <Field label="Keyword">
            <div className="search">
              <IconSearch size={16} />
              <input
                className="input"
                placeholder="Location, guard, description…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </Field>
          <Field label="Status">
            <select className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">All statuses</option>
              {(meta?.cctvStatuses ?? ['pending', 'acknowledged', 'in_progress', 'completed', 'rejected']).map((item) => (
                <option key={item} value={item}>
                  {STATUS_LABELS[item] ?? titleCase(item)}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Card>

      <Card gold>
        <CardHead title="CCTV request queue" sub="Newest first" />
        {loading ? (
          <Loading label="Loading the CCTV queue…" />
        ) : requests.length === 0 ? (
          <Empty text="No CCTV requests match these filters." icon={<IconCamera size={26} />} />
        ) : (
          <div className="list">
            {requests.map((request) => (
              <div className="list-item" key={request.id}>
                <div className="body">
                  <div className="title">{request.location}</div>
                  <div className="meta">
                    <span>{request.guardName ?? 'Guard'}</span>
                    <span>·</span>
                    <span>{request.staffId ?? '—'}</span>
                    <span>·</span>
                    <span>{request.requestDate}</span>
                    {request.requestTime ? (
                      <>
                        <span>·</span>
                        <span>{request.requestTime}</span>
                      </>
                    ) : null}
                    <span>·</span>
                    <span>{timeOf(request.createdAt)}</span>
                  </div>
                  <p className="small muted wrap-anywhere" style={{ margin: '6px 0 0' }}>
                    {request.description.length > 200 ? `${request.description.slice(0, 200)}…` : request.description}
                  </p>
                  {request.response ? (
                    <p className="small" style={{ margin: '6px 0 0', color: 'var(--gold-2)' }}>
                      {request.respondedByName}: {request.response}
                    </p>
                  ) : null}
                  <div className="row tight" style={{ marginTop: 8 }}>
                    <Badge tone={STATUS_TONE[request.status] ?? 'grey'}>{STATUS_LABELS[request.status] ?? request.status}</Badge>
                    <Badge tone={PRIORITY_TONE[request.priority] ?? 'grey'}>{request.priority}</Badge>
                    {request.photo ? (
                      <button type="button" className="btn sm ghost" onClick={() => setViewer(`/api/files/${request.photo!.id}`)}>
                        <IconPhoto size={14} /> Photo
                      </button>
                    ) : null}
                  </div>
                </div>
                <div>
                  <button className="btn sm" onClick={() => open(request)}>
                    <IconEdit size={14} /> Respond
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={active !== null}
        title="Respond to CCTV request"
        sub={active ? `${active.guardName} · ${active.location}` : undefined}
        onClose={() => setActive(null)}
        footer={
          <div className="btn-row">
            <button className="btn primary" onClick={save} disabled={saving}>
              {saving ? <span className="spinner" /> : <IconCheck size={16} />} Save response
            </button>
            <button className="btn" onClick={() => setActive(null)}>
              Cancel
            </button>
          </div>
        }
      >
        {active ? (
          <div className="stack" style={{ gap: 12 }}>
            <div className="alert">
              <IconAlert size={17} />
              <div className="small">{active.description}</div>
            </div>
            <Field label="Update status">
              <select className="input" value={form.status} onChange={(event) => setForm((prev) => ({ ...prev, status: event.target.value }))}>
                <option value="acknowledged">Acknowledged</option>
                <option value="in_progress">In progress</option>
                <option value="completed">Completed</option>
                <option value="rejected">Rejected</option>
              </select>
            </Field>
            <Field label="Response to the guard">
              <textarea
                className="input"
                rows={4}
                maxLength={2000}
                value={form.response}
                placeholder="Findings, footage reference, or reason for rejection…"
                onChange={(event) => setForm((prev) => ({ ...prev, response: event.target.value }))}
              />
            </Field>
            {active.photo ? (
              <PhotoThumb src={`/api/files/${active.photo.id}`} onClick={() => setViewer(`/api/files/${active.photo!.id}`)} />
            ) : null}
          </div>
        ) : null}
      </Modal>

      <PhotoViewer src={viewer} onClose={() => setViewer(null)} />
    </>
  );
}
