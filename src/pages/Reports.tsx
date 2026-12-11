import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, downloadFile } from '../lib/api';
import type { Meta, Report } from '../lib/api';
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
import { dateOf, relativeTime, shiftDays, STATUS_LABELS, timeOf, titleCase, todayInput } from '../lib/format';
import {
  IconAlert,
  IconCheck,
  IconDownload,
  IconEdit,
  IconPhoto,
  IconReport,
  IconSearch,
} from '../components/icons';

const PRIORITY_TONE: Record<string, 'gold' | 'green' | 'amber' | 'red' | 'grey'> = {
  low: 'grey',
  normal: 'gold',
  high: 'amber',
  critical: 'red',
};

const STATUS_TONE: Record<string, 'gold' | 'green' | 'amber' | 'red' | 'grey'> = {
  submitted: 'amber',
  reviewed: 'green',
  action_required: 'red',
  closed: 'grey',
};

export default function Reports() {
  const { user, meta } = useAuth();
  const admin = isAdminRole(user?.role);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Daily duty reporting</div>
          <h1 className="display">Reports</h1>
          <p>
            {admin
              ? 'Every guard report in one register — review, search and export to PDF or Excel.'
              : 'Log your daily duty report: incidents, suspicious activity, VIP observations, equipment and handover notes.'}
          </p>
        </div>
        <Badge tone="gold">{admin ? 'All guards' : 'Private to you'}</Badge>
      </div>
      {admin ? <AdminReports meta={meta} /> : <GuardReports meta={meta} />}
    </div>
  );
}

/* ------------------------------------------------------------------ guard */

function GuardReports({ meta }: { meta: Meta | null }) {
  const { user } = useAuth();
  const toast = useToast();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [form, setForm] = useState({
    category: 'general',
    title: '',
    details: '',
    priority: 'normal',
    shift: user?.shift ?? meta?.shifts[0] ?? 'Morning',
    photo: null as string | null,
  });

  const load = useCallback(async () => {
    try {
      const data = await api.reports({ mine: '1' });
      setReports(data.reports);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load your reports.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    if (form.title.trim().length < 4) {
      toast.error('Give your report a short title (at least 4 characters).');
      return;
    }
    if (form.details.trim().length < 10) {
      toast.error('Describe what happened in at least 10 characters.');
      return;
    }
    setSaving(true);
    try {
      await api.createReport({
        category: form.category,
        title: form.title.trim(),
        details: form.details.trim(),
        priority: form.priority,
        shift: form.shift,
        photo: form.photo,
      });
      toast.toast('Report submitted to the security manager.', { title: 'Report filed' });
      setForm((prev) => ({ ...prev, title: '', details: '', photo: null, priority: 'normal' }));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not submit that report.');
    } finally {
      setSaving(false);
    }
  };

  const categories = meta?.reportCategories ?? [];

  return (
    <>
      <Card gold>
        <CardHead title="File today's duty report" sub={`${todayInput()} · stamped by the server`} />
        <div className="stack" style={{ gap: 12 }}>
          <Field label="Report category">
            <div className="chips">
              {categories.map((category) => (
                <button
                  key={category.value}
                  type="button"
                  className={`chip ${form.category === category.value ? 'active' : ''}`}
                  onClick={() => setForm((prev) => ({ ...prev, category: category.value }))}
                >
                  {category.label}
                </button>
              ))}
            </div>
          </Field>

          <div className="grid two">
            <Field label="Shift">
              <select
                className="input"
                value={form.shift}
                onChange={(event) => setForm((prev) => ({ ...prev, shift: event.target.value }))}
              >
                {(meta?.shifts ?? ['Morning', 'Afternoon', 'Night', 'General']).map((shift) => (
                  <option key={shift} value={shift}>
                    {shift}
                  </option>
                ))}
              </select>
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

          <Field label="Title">
            <input
              className="input"
              placeholder="e.g. Unattended bag at lobby lift 2"
              value={form.title}
              maxLength={120}
              onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
            />
          </Field>

          <Field label="Details" hint="What happened, who was involved, what action you took.">
            <textarea
              className="input"
              rows={5}
              placeholder="Describe the observation, incident or handover note…"
              value={form.details}
              maxLength={4000}
              onChange={(event) => setForm((prev) => ({ ...prev, details: event.target.value }))}
            />
          </Field>

          <PhotoPicker
            value={form.photo}
            onChange={(photo) => setForm((prev) => ({ ...prev, photo }))}
            label="Photo evidence (optional)"
          />

          <button className="btn primary block" onClick={submit} disabled={saving}>
            {saving ? <span className="spinner" /> : <IconReport size={17} />}
            {saving ? 'Submitting…' : 'Submit report'}
          </button>
        </div>
      </Card>

      <Card>
        <CardHead title="My reports" sub={`${reports.length} submitted`} />
        {loading ? (
          <Loading label="Loading your reports…" />
        ) : reports.length === 0 ? (
          <Empty text="You have not filed any reports yet." icon={<IconReport size={26} />} />
        ) : (
          <div className="list">
            {reports.map((report) => (
              <div className="list-item" key={report.id}>
                <div className="body">
                  <div className="title wrap-anywhere">{report.title}</div>
                  <div className="meta">
                    <span>{report.reportDate}</span>
                    <span>·</span>
                    <span>{report.categoryLabel}</span>
                    <span>·</span>
                    <span>{report.shift}</span>
                    <span>·</span>
                    <span>{relativeTime(report.createdAt)}</span>
                  </div>
                  <p className="small muted wrap-anywhere" style={{ margin: '6px 0 0' }}>
                    {report.details}
                  </p>
                  {report.reviewNote ? (
                    <p className="small" style={{ margin: '6px 0 0', color: 'var(--gold-2)' }}>
                      Manager note: {report.reviewNote}
                    </p>
                  ) : null}
                  {report.photo ? (
                    <div style={{ marginTop: 8 }}>
                      <PhotoThumb src={`/api/files/${report.photo.id}`} onClick={() => setViewer(`/api/files/${report.photo!.id}`)} />
                    </div>
                  ) : null}
                </div>
                <div className="text-right stack" style={{ gap: 6, alignItems: 'flex-end' }}>
                  <Badge tone={STATUS_TONE[report.status] ?? 'grey'}>{STATUS_LABELS[report.status] ?? report.status}</Badge>
                  <Badge tone={PRIORITY_TONE[report.priority] ?? 'grey'}>{report.priority}</Badge>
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

/* ------------------------------------------------------------------- admin */

function AdminReports({ meta }: { meta: Meta | null }) {
  const toast = useToast();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState(shiftDays(-30));
  const [to, setTo] = useState(todayInput());
  const [active, setActive] = useState<Report | null>(null);
  const [reviewStatus, setReviewStatus] = useState('reviewed');
  const [reviewNote, setReviewNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState('');
  const [viewer, setViewer] = useState<string | null>(null);

  const filters = useMemo(() => {
    const params: Record<string, string> = {};
    if (search.trim()) params.search = search.trim();
    if (category) params.category = category;
    if (status) params.status = status;
    if (from) params.from = from;
    if (to) params.to = to;
    return params;
  }, [search, category, status, from, to]);

  const load = useCallback(async () => {
    try {
      const data = await api.reports(filters);
      setReports(data.reports);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load reports.');
    } finally {
      setLoading(false);
    }
  }, [filters, toast]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 220);
    return () => clearTimeout(timer);
  }, [load]);

  const openReview = (report: Report) => {
    setActive(report);
    setReviewStatus(report.status === 'submitted' ? 'reviewed' : report.status);
    setReviewNote(report.reviewNote ?? '');
  };

  const saveReview = async () => {
    if (!active) return;
    setSaving(true);
    try {
      await api.reviewReport(active.id, reviewStatus, reviewNote.trim());
      toast.toast('Review saved and the guard has been notified.', { title: 'Report reviewed' });
      setActive(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save that review.');
    } finally {
      setSaving(false);
    }
  };

  const exportAs = async (format: 'pdf' | 'xlsx') => {
    setExporting(format);
    try {
      const query = new URLSearchParams(filters).toString();
      await downloadFile(`/reports/export?format=${format}&${query}`, `duty-reports.${format}`);
      toast.toast(`Report register exported as ${format.toUpperCase()}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting('');
    }
  };

  const pending = reports.filter((report) => report.status === 'submitted').length;

  return (
    <>
      <div className="grid two four">
        <div className="stat accent">
          <span className="label">Matching reports</span>
          <span className="value">{reports.length}</span>
          <span className="foot">{from} → {to}</span>
        </div>
        <div className="stat">
          <span className="label">Awaiting review</span>
          <span className="value gold">{pending}</span>
          <span className="foot">Submitted, not reviewed</span>
        </div>
        <div className="stat">
          <span className="label">Action required</span>
          <span className="value">{reports.filter((r) => r.status === 'action_required').length}</span>
          <span className="foot">Escalated items</span>
        </div>
        <div className="stat">
          <span className="label">With photo evidence</span>
          <span className="value">{reports.filter((r) => r.photo).length}</span>
          <span className="foot">Attachments on file</span>
        </div>
      </div>

      <Card>
        <CardHead
          title="Search the register"
          sub="Filter by keyword, category, status or date range"
          action={
            <div className="btn-row">
              <button className="btn sm" onClick={() => void exportAs('pdf')} disabled={exporting !== '' || reports.length === 0}>
                {exporting === 'pdf' ? <span className="spinner" /> : <IconDownload size={15} />} PDF
              </button>
              <button className="btn sm" onClick={() => void exportAs('xlsx')} disabled={exporting !== '' || reports.length === 0}>
                {exporting === 'xlsx' ? <span className="spinner" /> : <IconDownload size={15} />} Excel
              </button>
            </div>
          }
        />
        <div className="grid two three" style={{ gap: 10 }}>
          <Field label="Keyword">
            <div className="search">
              <IconSearch size={16} />
              <input
                className="input"
                placeholder="Guard, title, details, location…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </Field>
          <Field label="Category">
            <select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {(meta?.reportCategories ?? []).map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">All statuses</option>
              {(meta?.reportStatuses ?? ['submitted', 'reviewed', 'action_required', 'closed']).map((item) => (
                <option key={item} value={item}>
                  {STATUS_LABELS[item] ?? titleCase(item)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="From">
            <input className="input" type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} />
          </Field>
          <Field label="To">
            <input className="input" type="date" value={to} min={from} max={todayInput()} onChange={(event) => setTo(event.target.value)} />
          </Field>
        </div>
      </Card>

      <Card gold>
        <CardHead title="Report register" sub="Newest first" />
        {loading ? (
          <Loading label="Loading the report register…" />
        ) : reports.length === 0 ? (
          <Empty text="No reports match these filters." icon={<IconReport size={26} />} />
        ) : (
          <div className="list">
            {reports.map((report) => (
              <div className="list-item" key={report.id}>
                <div className="body">
                  <div className="title wrap-anywhere">{report.title}</div>
                  <div className="meta">
                    <span>{report.guardName ?? 'Guard'}</span>
                    <span>·</span>
                    <span>{report.staffId ?? '—'}</span>
                    <span>·</span>
                    <span>{report.reportDate}</span>
                    <span>·</span>
                    <span>{report.categoryLabel}</span>
                    <span>·</span>
                    <span>{timeOf(report.createdAt)}</span>
                  </div>
                  <p className="small muted wrap-anywhere" style={{ margin: '6px 0 0' }}>
                    {report.details.length > 220 ? `${report.details.slice(0, 220)}…` : report.details}
                  </p>
                  <div className="row tight" style={{ marginTop: 8 }}>
                    <Badge tone={STATUS_TONE[report.status] ?? 'grey'}>{STATUS_LABELS[report.status] ?? report.status}</Badge>
                    <Badge tone={PRIORITY_TONE[report.priority] ?? 'grey'}>{report.priority}</Badge>
                    {report.photo ? (
                      <button
                        type="button"
                        className="btn sm ghost"
                        onClick={() => setViewer(`/api/files/${report.photo!.id}`)}
                      >
                        <IconPhoto size={14} /> Photo
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
                  <button className="btn sm" onClick={() => openReview(report)}>
                    <IconEdit size={14} /> Review
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={active !== null}
        title={active?.title ?? 'Review report'}
        sub={active ? `${active.guardName} · ${active.reportDate} · ${active.categoryLabel}` : undefined}
        onClose={() => setActive(null)}
        footer={
          <div className="btn-row">
            <button className="btn primary" onClick={saveReview} disabled={saving}>
              {saving ? <span className="spinner" /> : <IconCheck size={16} />} Save review
            </button>
            <button className="btn" onClick={() => setActive(null)}>
              Cancel
            </button>
          </div>
        }
      >
        {active ? (
          <div className="stack" style={{ gap: 12 }}>
            <p className="small muted" style={{ whiteSpace: 'pre-wrap' }}>
              {active.details}
            </p>
            <div className="row tight">
              <Badge tone={PRIORITY_TONE[active.priority] ?? 'grey'}>{active.priority}</Badge>
              <Badge tone="gold">{active.shift}</Badge>
              <Badge tone={STATUS_TONE[active.status] ?? 'grey'}>{STATUS_LABELS[active.status]}</Badge>
            </div>
            {active.photo ? (
              <PhotoThumb src={`/api/files/${active.photo.id}`} onClick={() => setViewer(`/api/files/${active.photo!.id}`)} />
            ) : null}
            <Field label="Review status">
              <select className="input" value={reviewStatus} onChange={(event) => setReviewStatus(event.target.value)}>
                <option value="reviewed">Reviewed</option>
                <option value="action_required">Action required</option>
                <option value="closed">Closed</option>
                <option value="submitted">Reopen (submitted)</option>
              </select>
            </Field>
            <Field label="Manager note to the guard">
              <textarea
                className="input"
                rows={3}
                value={reviewNote}
                maxLength={2000}
                placeholder="Instruction or acknowledgement for this guard…"
                onChange={(event) => setReviewNote(event.target.value)}
              />
            </Field>
            {active.reviewedByName ? (
              <p className="tiny muted">
                Last reviewed by {active.reviewedByName} · {relativeTime(active.reviewedAt)}
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <PhotoViewer src={viewer} onClose={() => setViewer(null)} />
    </>
  );
}
