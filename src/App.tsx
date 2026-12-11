import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { isAdminRole, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { ShieldLogo } from './components/Logo';
import Login from './pages/Login';
import Setup from './pages/Setup';
import Dashboard from './pages/Dashboard';
import Attendance from './pages/Attendance';
import Reports from './pages/Reports';
import Cctv from './pages/Cctv';
import Messages from './pages/Messages';
import Team from './pages/Team';
import Settings from './pages/Settings';

function Splash({ label = 'Establishing secure session…' }: { label?: string }) {
  return (
    <div className="center-page">
      <div style={{ display: 'grid', justifyItems: 'center', gap: 14 }}>
        <ShieldLogo size={62} />
        <div className="eyebrow">Hotel Security Command</div>
        <div className="row tight">
          <span className="spinner" />
          <span className="small muted">{label}</span>
        </div>
      </div>
    </div>
  );
}

function Protected({ children }: { children: ReactNode }) {
  const { user, loading, meta } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Navigate to={meta?.needsSetup ? '/setup' : '/login'} replace />;
  return <Layout>{children}</Layout>;
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!isAdminRole(user?.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  const { user, loading, meta } = useAuth();

  return (
    <Routes>
      <Route
        path="/login"
        element={loading ? <Splash /> : user ? <Navigate to="/" replace /> : <Login />}
      />
      <Route
        path="/setup"
        element={loading ? <Splash /> : user ? <Navigate to="/" replace /> : <Setup />}
      />
      <Route
        path="/"
        element={
          <Protected>
            <Dashboard />
          </Protected>
        }
      />
      <Route
        path="/attendance"
        element={
          <Protected>
            <Attendance />
          </Protected>
        }
      />
      <Route
        path="/reports"
        element={
          <Protected>
            <Reports />
          </Protected>
        }
      />
      <Route
        path="/cctv"
        element={
          <Protected>
            <Cctv />
          </Protected>
        }
      />
      <Route
        path="/messages"
        element={
          <Protected>
            <Messages />
          </Protected>
        }
      />
      <Route
        path="/team"
        element={
          <Protected>
            <AdminOnly>
              <Team />
            </AdminOnly>
          </Protected>
        }
      />
      <Route
        path="/settings"
        element={
          <Protected>
            <Settings />
          </Protected>
        }
      />
      <Route path="*" element={<Navigate to={meta?.needsSetup ? '/setup' : '/'} replace />} />
    </Routes>
  );
}
