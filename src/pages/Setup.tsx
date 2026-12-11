import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { BrandLockup, ShieldLogo } from '../components/Logo';
import { Field, PasswordInput, useToast } from '../components/ui';
import { IconAlert, IconShield } from '../components/icons';

export default function Setup() {
  const { refresh, refreshMeta } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [status, setStatus] = useState<{
    needsSetup: boolean;
    setupTokenRequired: boolean;
    hotelName: string;
    database: string;
  } | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    staffId: 'ADMIN-001',
    email: '',
    mobile: '',
    password: '',
    confirm: '',
    setupToken: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .setupStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!form.fullName.trim()) return setError('Enter the Security Manager’s full name.');
    if (!form.email.trim() && !form.mobile.trim()) return setError('Enter a Gmail address or a mobile number.');
    if (form.password.length < 8) return setError('Choose a password with at least 8 characters.');
    if (form.password !== form.confirm) return setError('The two passwords do not match.');

    setBusy(true);
    try {
      await api.setup({
        fullName: form.fullName.trim(),
        staffId: form.staffId.trim(),
        email: form.email.trim(),
        mobile: form.mobile.trim(),
        password: form.password,
        confirmPassword: form.confirm,
        setupToken: form.setupToken.trim(),
      });
      await refresh();
      await refreshMeta();
      toast.toast('Administrator account created. Add your guards from the Team screen.', { title: 'Command centre activated' });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Setup failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (status && !status.needsSetup) {
    return (
      <div className="center-page">
        <div className="auth-card" style={{ maxWidth: 460 }}>
          <BrandLockup />
          <h2 className="display" style={{ marginTop: 16 }}>Command centre already active</h2>
          <p className="auth-sub">An administrator account already exists. Sign in with your credentials.</p>
          <Link className="btn primary block lg" to="/login">
            Go to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="center-page">
      <div className="auth">
        <div className="auth-hero">
          <BrandLockup />
          <h1 className="display">
            Activate your <em>security command</em> centre.
          </h1>
          <p>
            This first-run step creates the Security Manager account with full access to guard records,
            attendance, reports and CCTV requests. Guards cannot self-register — every officer account is
            issued by you.
          </p>
          <div className="features">
            <div>
              <IconShield size={17} /> Full administrative authority
            </div>
            <div>
              <IconShield size={17} /> Guard accounts created by invitation only
            </div>
            <div>
              <IconShield size={17} /> {status?.database === 'postgres' ? 'Supabase Postgres connected' : 'Embedded secure database'}
            </div>
          </div>
        </div>

        <div className="auth-card">
          <div className="show-mobile" style={{ marginBottom: 14 }}>
            <ShieldLogo size={40} />
          </div>
          <h2 className="display">Create administrator</h2>
          <p className="auth-sub">{status?.hotelName ?? 'Hotel'} · first-run security setup</p>

          {error ? (
            <div className="alert error" style={{ marginBottom: 14 }} role="alert">
              <IconAlert size={17} />
              <div>{error}</div>
            </div>
          ) : null}

          <form className="form-grid two" onSubmit={submit}>
            <Field label="Full name" className="span-2">
              <input className="input" value={form.fullName} onChange={set('fullName')} placeholder="Abdirahman Yusuf" />
            </Field>
            <Field label="Staff ID">
              <input className="input" value={form.staffId} onChange={set('staffId')} placeholder="ADMIN-001" />
            </Field>
            <Field label="Mobile number">
              <input className="input" value={form.mobile} onChange={set('mobile')} placeholder="+252 61 234 5678" inputMode="tel" />
            </Field>
            <Field label="Gmail address" className="span-2">
              <input className="input" type="email" value={form.email} onChange={set('email')} placeholder="security.manager@gmail.com" />
            </Field>
            <Field label="Password" hint="Minimum 8 characters.">
              <PasswordInput value={form.password} onChange={(value) => setForm((p) => ({ ...p, password: value }))} autoComplete="new-password" />
            </Field>
            <Field label="Confirm password">
              <PasswordInput value={form.confirm} onChange={(value) => setForm((p) => ({ ...p, confirm: value }))} autoComplete="new-password" />
            </Field>
            {status?.setupTokenRequired ? (
              <Field label="Setup token" className="span-2" hint="Provided in the server SETUP_TOKEN environment variable.">
                <input className="input" value={form.setupToken} onChange={set('setupToken')} placeholder="Setup token" />
              </Field>
            ) : null}
            <div className="span-2">
              <button className="btn primary lg block" type="submit" disabled={busy}>
                {busy ? <span className="spinner" /> : <IconShield size={18} />} Create admin & activate
              </button>
            </div>
          </form>
          <p className="auth-foot">
            Already have credentials? <Link to="/login">Sign in instead</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
