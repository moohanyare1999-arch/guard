import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { BrandLockup, ShieldLogo } from '../components/Logo';
import { Field, PasswordInput, useToast } from '../components/ui';
import { IconAlert, IconCheck, IconLock, IconShield } from '../components/icons';

export default function Login() {
  const { login, meta } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!identifier.trim() || !password) {
      setError('Enter your Gmail / mobile number and password.');
      return;
    }
    setBusy(true);
    try {
      await login(identifier.trim(), password);
      toast.toast('Welcome back to Hotel Security Command.', { title: 'Signed in' });
      navigate('/', { replace: true });
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Could not reach the security server. Check your connection.';
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center-page">
      <div className="auth">
        <div className="auth-hero">
          <BrandLockup />
          <h1 className="display">
            Duty, incidents and <em>VIP security</em> in one command centre.
          </h1>
          <p>
            {meta?.hotelName ?? 'Grand Meridian Hotel'} security department operations: server-stamped
            attendance, daily duty reports, CCTV assistance and encrypted department messaging — built for
            phones on post.
          </p>
          <div className="features">
            <div>
              <IconCheck size={17} /> Server-timestamped check-in and check-out
            </div>
            <div>
              <IconShield size={17} /> Private guard records with role-based access
            </div>
            <div>
              <IconLock size={17} /> Scrypt-hashed passwords and HttpOnly sessions
            </div>
          </div>
        </div>

        <div className="auth-card">
          <div className="show-mobile" style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <ShieldLogo size={40} />
              <div>
                <strong className="display" style={{ display: 'block', fontSize: '0.95rem', letterSpacing: '0.06em' }}>
                  HOTEL SECURITY
                </strong>
                <span className="eyebrow">Command</span>
              </div>
            </div>
          </div>

          <h2 className="display">Officer sign in</h2>
          <p className="auth-sub">Use the Gmail address or mobile number issued by your Security Manager.</p>

          {meta?.needsSetup ? (
            <div className="alert gold" style={{ marginBottom: 14 }}>
              <IconAlert size={17} />
              <div>
                No administrator account exists yet.{' '}
                <Link to="/setup">Create the first admin account</Link> to activate this command centre.
              </div>
            </div>
          ) : null}

          {error ? (
            <div className="alert error" style={{ marginBottom: 14 }} role="alert">
              <IconAlert size={17} />
              <div>{error}</div>
            </div>
          ) : null}

          <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
            <Field label="Gmail or mobile number">
              <input
                className="input"
                type="text"
                inputMode="email"
                autoComplete="username"
                placeholder="guard.name@gmail.com or +252 61 234 5678"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                autoFocus
              />
            </Field>
            <Field label="Password">
              <PasswordInput value={password} onChange={setPassword} />
            </Field>
            <button className="btn primary lg block" type="submit" disabled={busy}>
              {busy ? <span className="spinner" /> : <IconLock size={18} />} Sign in securely
            </button>
          </form>

          <p className="auth-foot">
            Access is logged with IP and device time. Lost credentials? Ask the Security Manager to issue a
            temporary password from the guard directory.
          </p>
        </div>
      </div>
    </div>
  );
}
