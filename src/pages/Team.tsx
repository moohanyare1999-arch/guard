import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import type { Meta, User } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  Badge,
  Card,
  CardHead,
  Empty,
  Field,
  Loading,
  Modal,
  PasswordInput,
  useToast,
} from '../components/ui';
import { dateOf, relativeTime, titleCase } from '../lib/format';
import {
  IconAlert,
  IconCheck,
  IconEdit,
  IconLock,
  IconPlus,
  IconSearch,
  IconShield,
  IconUsers,
} from '../components/icons';

const ROLE_TONE: Record<string, 'gold' | 'green' | 'amber' | 'red' | 'grey'> = {
  admin: 'gold',
  manager: 'gold',
  cctv: 'amber',
  guard: 'green',
};

interface FormState {
  fullName: string;
  staffId: string;
  email: string;
  mobile: string;
  password: string;
  shift: string;
  post: string;
  role: 'admin' | 'manager' | 'guard' | 'cctv';
}

const EMPTY_FORM: FormState = {
  fullName: '',
  staffId: '',
  email: '',
  mobile: '',
  password: '',
  shift: 'Morning',
  post: '',
  role: 'guard',
};

export default function Team() {
  const { meta, user } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.users();
      setUsers(data.users);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load the team.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return users.filter((entry) => {
      if (roleFilter && entry.role !== roleFilter) return false;
      if (statusFilter && entry.status !== statusFilter) return false;
      if (!needle) return true;
      return [entry.fullName, entry.staffId, entry.email, entry.mobile, entry.shift, entry.post]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [users, search, roleFilter, statusFilter]);

  const stats = useMemo(
    () => ({
      total: users.length,
      guards: users.filter((entry) => entry.role === 'guard').length,
      active: users.filter((entry) => entry.status === 'active').length,
      disabled: users.filter((entry) => entry.status === 'disabled').length,
    }),
    [users],
  );

  const suggestStaffId = () => {
    const numbers = users
      .map((entry) => Number(String(entry.staffId ?? '').replace(/\D/g, '')))
      .filter((value) => Number.isFinite(value) && value > 0);
    const next = (numbers.length > 0 ? Math.max(...numbers) : 1000) + 1;
    return `HS-${next}`;
  };

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, staffId: suggestStaffId(), shift: meta?.shifts[0] ?? 'Morning' });
    setCreateOpen(true);
  };

  const openEdit = (entry: User) => {
    setEditing(entry);
    setForm({
      fullName: entry.fullName,
      staffId: entry.staffId ?? '',
      email: entry.email ?? '',
      mobile: entry.mobile ?? '',
      password: '',
      shift: entry.shift ?? (meta?.shifts[0] ?? 'Morning'),
      post: entry.post ?? '',
      role: entry.role,
    });
  };

  const create = async () => {
    if (form.fullName.trim().length < 3) {
      toast.error('Enter the guard’s full name.');
      return;
    }
    if (!form.email.trim() && !form.mobile.trim()) {
      toast.error('Provide a Gmail address or a mobile number for login.');
      return;
    }
    if (form.password.length < 8) {
      toast.error('Set a password of at least 8 characters.');
      return;
    }
    setSaving(true);
    try {
      await api.createUser({
        fullName: form.fullName.trim(),
        staffId: form.staffId.trim(),
        email: form.email.trim(),
        mobile: form.mobile.trim(),
        password: form.password,
        shift: form.shift,
        post: form.post.trim(),
        role: form.role,
      });
      toast.toast(`${form.fullName.trim()} can now sign in.`, { title: 'Account created' });
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create that account.');
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await api.updateUser(editing.id, {
        fullName: form.fullName.trim(),
        staffId: form.staffId.trim(),
        email: form.email.trim(),
        mobile: form.mobile.trim(),
        shift: form.shift,
        post: form.post.trim(),
        role: form.role,
      });
      toast.toast('Account details updated.');
      setEditing(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update that account.');
    } finally {
      setSaving(false);
    }
  };

  const resetPassword = async () => {
    if (!resetting) return;
    if (newPassword.length < 8) {
      toast.error('The new password must be at least 8 characters.');
      return;
    }
    setSaving(true);
    try {
      await api.resetPassword(resetting.id, newPassword);
      toast.toast(`${resetting.fullName} must use the new password at next sign-in.`, { title: 'Password reset' });
      setResetting(null);
      setNewPassword('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not reset that password.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (entry: User) => {
    const next = entry.status === 'active' ? 'disabled' : 'active';
    try {
      await api.setUserStatus(entry.id, next);
      toast.toast(`${entry.fullName} is now ${next}.`, { title: 'Account updated' });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change that account.');
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Personnel control</div>
          <h1 className="display">Team & accounts</h1>
          <p>Create guard accounts, assign staff IDs, shifts and posts, then edit, disable or reset access.</p>
        </div>
        <button className="btn primary" onClick={openCreate}>
          <IconPlus size={16} /> Add guard
        </button>
      </div>

      <div className="grid two four">
        <div className="stat accent">
          <span className="label">Accounts</span>
          <span className="value">{stats.total}</span>
          <span className="foot">Admin, managers, guards, CCTV</span>
        </div>
        <div className="stat">
          <span className="label">Guards</span>
          <span className="value gold">{stats.guards}</span>
          <span className="foot">Field officers</span>
        </div>
        <div className="stat">
          <span className="label">Active</span>
          <span className="value">{stats.active}</span>
          <span className="foot">Can sign in</span>
        </div>
        <div className="stat">
          <span className="label">Disabled</span>
          <span className="value">{stats.disabled}</span>
          <span className="foot">Access suspended</span>
        </div>
      </div>

      <Card>
        <CardHead title="Find an account" sub="Search by name, staff ID, Gmail, mobile, shift or post" />
        <div className="grid two three">
          <Field label="Search">
            <div className="search">
              <IconSearch size={16} />
              <input
                className="input"
                value={search}
                placeholder="Name, staff ID, Gmail, mobile…"
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </Field>
          <Field label="Role">
            <select className="input" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
              <option value="">All roles</option>
              {(meta?.roles ?? []).map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select className="input" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </Field>
        </div>
      </Card>

      <Card gold>
        <CardHead title="Personnel register" sub={`${filtered.length} of ${users.length} accounts`} />
        {loading ? (
          <Loading label="Loading personnel…" />
        ) : filtered.length === 0 ? (
          <Empty text="No accounts match this search." icon={<IconUsers size={26} />} />
        ) : (
          <div className="list">
            {filtered.map((entry) => (
              <div className="list-item" key={entry.id}>
                <div className="avatar">{entry.fullName.slice(0, 2).toUpperCase()}</div>
                <div className="body">
                  <div className="title">
                    {entry.fullName}
                    {entry.id === user?.id ? <span className="tiny muted"> (you)</span> : null}
                  </div>
                  <div className="meta">
                    <span className="mono">{entry.staffId ?? '—'}</span>
                    <span>·</span>
                    <span>{entry.shift ?? 'No shift'}</span>
                    {entry.post ? (
                      <>
                        <span>·</span>
                        <span>{entry.post}</span>
                      </>
                    ) : null}
                  </div>
                  <div className="meta">
                    <span className="wrap-anywhere">{entry.email ?? 'No email'}</span>
                    <span>·</span>
                    <span className="mono">{entry.mobile ?? 'No mobile'}</span>
                  </div>
                  <div className="meta">
                    <span>Last login {entry.lastLoginAt ? relativeTime(entry.lastLoginAt) : 'never'}</span>
                    <span>·</span>
                    <span>Joined {dateOf(entry.createdAt)}</span>
                  </div>
                </div>
                <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
                  <div className="row tight">
                    <Badge tone={ROLE_TONE[entry.role] ?? 'grey'}>{titleCase(entry.role)}</Badge>
                    <Badge tone={entry.status === 'active' ? 'green' : 'red'} pip={entry.status === 'active'}>
                      {entry.status === 'active' ? 'Active' : 'Disabled'}
                    </Badge>
                  </div>
                  <div className="row tight">
                    <button className="btn sm" onClick={() => openEdit(entry)}>
                      <IconEdit size={14} /> Edit
                    </button>
                    <button className="btn sm ghost" onClick={() => { setResetting(entry); setNewPassword(''); }}>
                      <IconLock size={14} /> Password
                    </button>
                    <button
                      className={`btn sm ${entry.status === 'active' ? 'danger' : ''}`}
                      onClick={() => void toggleStatus(entry)}
                      disabled={entry.id === user?.id}
                    >
                      {entry.status === 'active' ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={createOpen}
        title="Create guard account"
        sub="The guard signs in with their Gmail address or mobile number"
        onClose={() => setCreateOpen(false)}
        footer={
          <div className="btn-row">
            <button className="btn primary" onClick={create} disabled={saving}>
              {saving ? <span className="spinner" /> : <IconCheck size={16} />} Create account
            </button>
            <button className="btn" onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
          </div>
        }
      >
        <PersonForm form={form} setForm={setForm} meta={meta} showPassword />
      </Modal>

      <Modal
        open={editing !== null}
        title={`Edit ${editing?.fullName ?? 'account'}`}
        sub="Changes apply immediately"
        onClose={() => setEditing(null)}
        footer={
          <div className="btn-row">
            <button className="btn primary" onClick={saveEdit} disabled={saving}>
              {saving ? <span className="spinner" /> : <IconCheck size={16} />} Save changes
            </button>
            <button className="btn" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        }
      >
        <PersonForm form={form} setForm={setForm} meta={meta} />
      </Modal>

      <Modal
        open={resetting !== null}
        title="Reset password"
        sub={resetting ? `${resetting.fullName} · ${resetting.staffId ?? 'no staff ID'}` : undefined}
        onClose={() => setResetting(null)}
        footer={
          <div className="btn-row">
            <button className="btn primary" onClick={resetPassword} disabled={saving}>
              {saving ? <span className="spinner" /> : <IconShield size={16} />} Set new password
            </button>
            <button className="btn" onClick={() => setResetting(null)}>
              Cancel
            </button>
          </div>
        }
      >
        <div className="stack" style={{ gap: 12 }}>
          <div className="alert">
            <IconAlert size={17} />
            <div className="small">
              The guard will be asked to choose a new password at next sign-in. Existing sessions stay valid until they
              sign out.
            </div>
          </div>
          <Field label="New password" hint="At least 8 characters">
            <PasswordInput value={newPassword} onChange={setNewPassword} autoComplete="new-password" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

function PersonForm({
  form,
  setForm,
  meta,
  showPassword = false,
}: {
  form: FormState;
  setForm: (updater: (prev: FormState) => FormState) => void;
  meta: Meta | null;
  showPassword?: boolean;
}) {
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="grid two">
        <Field label="Full name">
          <input
            className="input"
            value={form.fullName}
            placeholder="e.g. Ahmed Yusuf"
            onChange={(event) => setForm((prev) => ({ ...prev, fullName: event.target.value }))}
          />
        </Field>
        <Field label="Staff ID">
          <input
            className="input mono"
            value={form.staffId}
            placeholder="HS-1001"
            onChange={(event) => setForm((prev) => ({ ...prev, staffId: event.target.value }))}
          />
        </Field>
      </div>
      <div className="grid two">
        <Field label="Gmail address" hint="Used for login">
          <input
            className="input"
            type="email"
            value={form.email}
            placeholder="guard@gmail.com"
            onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
          />
        </Field>
        <Field label="Mobile number" hint="Alternative login">
          <input
            className="input mono"
            value={form.mobile}
            placeholder="+252 61 234 5678"
            onChange={(event) => setForm((prev) => ({ ...prev, mobile: event.target.value }))}
          />
        </Field>
      </div>
      <div className="grid two three">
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
        <Field label="Post / location">
          <input
            className="input"
            value={form.post}
            placeholder="e.g. Lobby, VIP floor"
            onChange={(event) => setForm((prev) => ({ ...prev, post: event.target.value }))}
          />
        </Field>
        <Field label="Role">
          <select
            className="input"
            value={form.role}
            onChange={(event) => setForm((prev) => ({ ...prev, role: event.target.value as FormState['role'] }))}
          >
            {(meta?.roles ?? []).map((role) => (
              <option key={role.value} value={role.value}>
                {role.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {showPassword ? (
        <Field label="Temporary password" hint="At least 8 characters — share it with the guard privately">
          <PasswordInput value={form.password} onChange={(value) => setForm((prev) => ({ ...prev, password: value }))} autoComplete="new-password" />
        </Field>
      ) : null}
    </div>
  );
}
