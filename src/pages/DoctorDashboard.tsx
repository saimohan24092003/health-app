import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Search, ShieldAlert, User, BellRing, FileText, ChevronDown, ChevronUp, Activity } from 'lucide-react';

interface PatientResult {
  name: string;
  value: string;
  status: string;
  recommendation: string;
  followUp: string;
}

interface PatientData {
  id: number;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
  totalReports: number;
  criticalAlerts: number;
  warnings: number;
  compliance: string;
  latestResults: PatientResult[];
}

const DoctorDashboard = () => {
  const { token } = useAuth();
  const [patients, setPatients] = useState<PatientData[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedPatient, setExpandedPatient] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    loadPatients();
  }, []);

  const loadPatients = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/doctor/patients', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.status === 403) {
        setError('Access denied. Only doctors can view this page.');
        return;
      }
      if (!res.ok) throw new Error('Failed to load patients');
      const data = await res.json();
      setPatients(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const filteredPatients = patients.filter(p =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.email.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalCritical = patients.reduce((sum, p) => sum + p.criticalAlerts, 0);
  const totalWarnings = patients.reduce((sum, p) => sum + p.warnings, 0);
  const totalReports = patients.reduce((sum, p) => sum + p.totalReports, 0);

  if (error) {
    return (
      <div className="animate-fade-in" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div className="card" style={{ textAlign: 'center', maxWidth: 400, padding: '3rem' }}>
          <ShieldAlert size={48} style={{ color: 'var(--danger)', marginBottom: '1rem' }} />
          <h2 className="text-xl font-bold mb-2">{error}</h2>
          <p className="text-muted">Please log in with a doctor account to access this page.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <div className="header">
        <div>
          <h1 className="text-2xl font-bold">Doctor Dashboard</h1>
          <p className="text-muted mt-1">Patient Health Overview & AI Compliance Tracking</p>
        </div>
        <div className="flex gap-3 items-center">
          <div style={{ position: 'relative' }}>
            <Search style={{ position: 'absolute', left: '0.75rem', top: '0.625rem', color: 'var(--text-muted)' }} size={18} />
            <input
              type="text"
              placeholder="Search patients..."
              style={{
                paddingLeft: '2.5rem', paddingRight: '1rem', paddingTop: '0.5rem', paddingBottom: '0.5rem',
                border: '1px solid var(--border)', borderRadius: 'var(--radius)', outline: 'none',
                width: 250, fontFamily: 'inherit', fontSize: '0.875rem'
              }}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <button className="btn btn-outline" onClick={loadPatients}>
            <Activity size={16} /> Refresh
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid-4 mb-8">
        <div className="card" style={{ textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: 4, background: 'var(--danger)' }}></div>
          <h3 className="text-3xl font-bold mt-2" style={{ color: 'var(--danger)' }}>{totalCritical}</h3>
          <p className="text-muted text-sm font-medium">Critical Alerts</p>
        </div>
        <div className="card" style={{ textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: 4, background: 'var(--warning)' }}></div>
          <h3 className="text-3xl font-bold mt-2" style={{ color: 'var(--warning)' }}>{totalWarnings}</h3>
          <p className="text-muted text-sm font-medium">Warnings</p>
        </div>
        <div className="card" style={{ textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: 4, background: 'var(--primary)' }}></div>
          <h3 className="text-3xl font-bold mt-2" style={{ color: 'var(--primary)' }}>{totalReports}</h3>
          <p className="text-muted text-sm font-medium">Reports Analyzed</p>
        </div>
        <div className="card" style={{ textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: 4, background: 'var(--success)' }}></div>
          <h3 className="text-3xl font-bold mt-2" style={{ color: 'var(--success)' }}>{patients.length}</h3>
          <p className="text-muted text-sm font-medium">Total Patients</p>
        </div>
      </div>

      {/* Patients Table */}
      <div className="card animate-fade-in" style={{ animationDelay: '0.1s' }}>
        <h2 className="text-lg font-semibold mb-6 flex items-center gap-2">
          <User style={{ color: 'var(--primary)' }} /> Patient Queue & Alerts
        </h2>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem' }}>
            <Activity size={32} style={{ color: 'var(--primary)' }} className="spin-animation" />
            <p className="text-muted mt-4">Loading patients...</p>
          </div>
        ) : filteredPatients.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem' }}>
            <User size={40} style={{ color: 'var(--text-light)' }} />
            <p className="text-muted mt-4 font-medium">{searchTerm ? 'No patients found matching your search' : 'No patients registered yet'}</p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Email / Phone</th>
                  <th>Reports</th>
                  <th>Alerts</th>
                  <th>System Notification</th>
                  <th>Compliance</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filteredPatients.map((patient) => (
                  <>
                    <tr key={patient.id} style={{ cursor: 'pointer' }} onClick={() => setExpandedPatient(expandedPatient === patient.id ? null : patient.id)}>
                      <td>
                        <div className="flex items-center gap-3">
                          <div style={{
                            height: 40, width: 40, borderRadius: '50%',
                            background: 'var(--primary-light)', display: 'flex',
                            alignItems: 'center', justifyContent: 'center',
                            color: 'var(--primary)', fontWeight: 700
                          }}>
                            {patient.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-bold">{patient.name}</p>
                            <p className="text-xs text-muted">ID: #{patient.id}</p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <p className="text-sm">{patient.email}</p>
                        <p className="text-xs text-muted">{patient.phone || 'No phone'}</p>
                      </td>
                      <td className="font-bold">{patient.totalReports}</td>
                      <td>
                        {patient.criticalAlerts > 0 ? (
                          <span className="badge badge-danger">
                            <ShieldAlert size={14} style={{ marginRight: 4 }} /> {patient.criticalAlerts} Critical
                          </span>
                        ) : patient.warnings > 0 ? (
                          <span className="badge badge-warning">{patient.warnings} Warning</span>
                        ) : (
                          <span className="badge badge-success">Normal</span>
                        )}
                      </td>
                      <td className="text-sm">
                        <div className="flex items-center gap-2">
                          <BellRing size={16} style={{ color: patient.criticalAlerts > 0 ? 'var(--primary)' : 'var(--text-muted)' }} />
                          {patient.compliance === 'Contacted' ? 'Email Sent' : 'Pending'}
                        </div>
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <span className={`status-dot ${
                            patient.compliance === 'New' ? 'warning' :
                            patient.compliance === 'Pending' ? 'warning' : 'success'
                          }`}></span>
                          <span className="text-sm font-medium">{patient.compliance}</span>
                        </div>
                      </td>
                      <td>
                        {expandedPatient === patient.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </td>
                    </tr>
                    {expandedPatient === patient.id && patient.latestResults.length > 0 && (
                      <tr key={`${patient.id}-detail`}>
                        <td colSpan={7} style={{ padding: 0, background: 'var(--bg-color)' }}>
                          <div style={{ padding: '1rem 2rem' }}>
                            <h4 className="font-semibold mb-3 flex items-center gap-2">
                              <FileText size={16} style={{ color: 'var(--primary)' }} />
                              Latest Report Results for {patient.name}
                            </h4>
                            <table className="data-table" style={{ background: 'white' }}>
                              <thead>
                                <tr>
                                  <th>Biomarker</th>
                                  <th>Value</th>
                                  <th>Status</th>
                                  <th>Recommendation</th>
                                  <th>Follow-up</th>
                                </tr>
                              </thead>
                              <tbody>
                                {patient.latestResults.map((r, idx) => (
                                  <tr key={idx}>
                                    <td className="font-medium">{r.name}</td>
                                    <td className="font-bold">{r.value}</td>
                                    <td>
                                      <span className={`badge badge-${r.status === 'danger' ? 'danger' : r.status === 'warning' ? 'warning' : 'success'}`}>
                                        {r.status}
                                      </span>
                                    </td>
                                    <td className={r.status === 'danger' ? 'text-danger font-medium' : ''}>{r.recommendation}</td>
                                    <td className="text-sm text-muted">{r.followUp}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default DoctorDashboard;
