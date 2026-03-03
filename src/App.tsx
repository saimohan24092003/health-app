import { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useLocation, Navigate } from 'react-router-dom';
import { Users, HeartPulse, LogOut, FolderHeart } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import DoctorDashboard from './pages/DoctorDashboard';
import FamilyHealthDashboard from './pages/FamilyHealthDashboard';
import Login from './pages/Login';
import Register from './pages/Register';

function AuthGate() {
  const [showLogin, setShowLogin] = useState(true);
  return showLogin
    ? <Login onSwitchToRegister={() => setShowLogin(false)} />
    : <Register onSwitchToLogin={() => setShowLogin(true)} />;
}

function Sidebar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const isDoctor = user?.role === 'doctor';

  return (
    <div className="sidebar">
      <div className="flex items-center gap-2 mb-8 animate-fade-in">
        <HeartPulse style={{ color: 'var(--primary)' }} size={32} />
        <h1 className="text-xl font-bold text-gradient">VitalsAI</h1>
      </div>

      <nav className="flex-col animate-fade-in" style={{ animationDelay: '0.1s' }}>
        <p className="text-xs font-semibold text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '1rem', marginLeft: '0.5rem' }}>
          MENU
        </p>

        {/* Health Records — available to ALL users */}
        <Link to="/records" className={`nav-link ${location.pathname.startsWith('/records') ? 'active' : ''}`}>
          <FolderHeart size={20} /> Health Records
        </Link>

        {isDoctor && (
          <Link to="/doctor" className={`nav-link ${location.pathname === '/doctor' ? 'active' : ''}`}>
            <Users size={20} /> All Patients
          </Link>
        )}
      </nav>

      <div style={{ marginTop: 'auto' }}>
        <div className="card" style={{ padding: '1rem', border: 'none', background: 'var(--primary-light)', marginBottom: '1rem' }}>
          <p className="text-sm font-semibold" style={{ color: 'var(--primary)' }}>Logged in as</p>
          <p className="text-sm font-bold mt-1">{user?.name}</p>
          <p className="text-xs text-muted">{user?.role === 'doctor' ? '🩺 Doctor' : '👤 Member'}</p>
        </div>
        <button
          className="nav-link"
          style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
          onClick={logout}
        >
          <LogOut size={20} /> Sign Out
        </button>
      </div>
    </div>
  );
}

function AppContent() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
        <div style={{ textAlign: 'center' }}>
          <HeartPulse size={48} style={{ color: 'var(--primary)' }} className="spin-animation" />
          <p className="text-muted mt-4">Loading VitalsAI...</p>
        </div>
      </div>
    );
  }

  if (!user) return <AuthGate />;

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content">
        <Routes>
          <Route path="/records" element={<FamilyHealthDashboard />} />
          {user.role === 'doctor' && (
            <Route path="/doctor" element={<DoctorDashboard />} />
          )}
          {/* Everyone defaults to Health Records */}
          <Route path="*" element={<Navigate to="/records" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <Router>
        <AppContent />
      </Router>
    </AuthProvider>
  );
}

export default App;
