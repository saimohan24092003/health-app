import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import PatientFolder from './PatientFolder';
import {
    Plus, Search, User, Users, ShieldAlert, AlertTriangle,
    FileText, Bell, ChevronRight, X, Loader2, Activity,
    Heart, Phone, Mail, Droplets, Calendar
} from 'lucide-react';

interface PatientProfileSummary {
    id: number;
    name: string;
    age: string;
    gender: string;
    dob: string;
    email: string;
    phone: string;
    bloodGroup: string;
    conditions: string;
    createdAt: string;
    totalReports: number;
    criticalAlerts: number;
    warnings: number;
    pendingReminders: number;
    latestResults: any[];
}

const EMPTY_FORM = {
    name: '', age: '', gender: '', dob: '', email: '', phone: '',
    whatsapp: '', bloodGroup: '', conditions: '', medications: '',
    allergies: '', medicalHistory: '', emergencyContact: '', notes: ''
};

const FamilyHealthDashboard = () => {
    const { token } = useAuth();
    const [profiles, setProfiles] = useState<PatientProfileSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [showAddModal, setShowAddModal] = useState(false);
    const [formData, setFormData] = useState({ ...EMPTY_FORM });
    const [creating, setCreating] = useState(false);
    const [formError, setFormError] = useState('');
    const [selectedProfileId, setSelectedProfileId] = useState<number | null>(null);

    const loadProfiles = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/profiles', {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (!res.ok) throw new Error('Failed to load');
            const data = await res.json();
            setProfiles(data);
        } catch (err) {
            console.error('Failed to load profiles:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { loadProfiles(); }, []);

    const createProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.name.trim()) { setFormError('Patient name is required'); return; }
        setCreating(true);
        setFormError('');
        try {
            const res = await fetch('/api/profiles', {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to create');
            setShowAddModal(false);
            setFormData({ ...EMPTY_FORM });
            setSelectedProfileId(data.id); // Open the new folder immediately
            await loadProfiles();
        } catch (err: any) {
            setFormError(err.message);
        } finally {
            setCreating(false);
        }
    };

    // If a folder is selected, show the PatientFolder view
    if (selectedProfileId !== null) {
        return (
            <PatientFolder
                profileId={selectedProfileId}
                onBack={async () => {
                    setSelectedProfileId(null);
                    await loadProfiles(); // Refresh stats when coming back
                }}
            />
        );
    }

    const filtered = profiles.filter(p =>
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.conditions || '').toLowerCase().includes(searchTerm.toLowerCase())
    );

    const totalCritical = profiles.reduce((s, p) => s + p.criticalAlerts, 0);
    const totalReports = profiles.reduce((s, p) => s + p.totalReports, 0);
    const totalReminders = profiles.reduce((s, p) => s + p.pendingReminders, 0);

    return (
        <div className="animate-fade-in">
            {/* Header */}
            <div className="header">
                <div>
                    <h1 className="text-2xl font-bold">Health Records</h1>
                    <p className="text-muted mt-1">Manage health folders for your family members & patients</p>
                </div>
                <div className="flex gap-3 items-center">
                    <div style={{ position: 'relative' }}>
                        <Search style={{ position: 'absolute', left: '0.75rem', top: '0.625rem', color: 'var(--text-muted)' }} size={16} />
                        <input
                            type="text"
                            placeholder="Search by name or condition..."
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            style={{
                                paddingLeft: '2.25rem', paddingRight: '1rem', paddingTop: '0.5rem', paddingBottom: '0.5rem',
                                border: '1px solid var(--border)', borderRadius: 'var(--radius)', outline: 'none',
                                width: 240, fontFamily: 'inherit', fontSize: '0.875rem'
                            }}
                        />
                    </div>
                    <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
                        <Plus size={16} /> New Patient Folder
                    </button>
                </div>
            </div>

            {/* Summary Stats */}
            <div className="grid-4 mb-8">
                {[
                    { label: 'Patient Folders', value: profiles.length, color: 'var(--primary)', icon: <Users size={20} /> },
                    { label: 'Total Reports', value: totalReports, color: 'var(--primary)', icon: <FileText size={20} /> },
                    { label: 'Critical Alerts', value: totalCritical, color: totalCritical > 0 ? 'var(--danger)' : 'var(--success)', icon: <ShieldAlert size={20} /> },
                    { label: 'Pending Reminders', value: totalReminders, color: totalReminders > 0 ? 'var(--warning)' : 'var(--success)', icon: <Bell size={20} /> }
                ].map((stat, i) => (
                    <div key={i} className="card" style={{ textAlign: 'center', position: 'relative', overflow: 'hidden', padding: '1.5rem' }}>
                        <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: 3, background: stat.color }} />
                        <div style={{ color: stat.color, marginBottom: '0.5rem', display: 'flex', justifyContent: 'center' }}>{stat.icon}</div>
                        <h3 className="text-3xl font-bold" style={{ color: stat.color }}>{stat.value}</h3>
                        <p className="text-muted text-sm mt-1">{stat.label}</p>
                    </div>
                ))}
            </div>

            {/* Patient Folder Cards */}
            {loading ? (
                <div style={{ textAlign: 'center', padding: '4rem' }}>
                    <Activity size={36} style={{ color: 'var(--primary)' }} className="spin-animation" />
                    <p className="text-muted mt-4">Loading health records...</p>
                </div>
            ) : filtered.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: '4rem' }}>
                    <div style={{
                        width: 80, height: 80, borderRadius: '50%', background: 'var(--primary-light)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        margin: '0 auto 1.5rem'
                    }}>
                        <Users size={36} style={{ color: 'var(--primary)' }} />
                    </div>
                    <h2 className="text-xl font-bold mb-2">{searchTerm ? 'No matching records' : 'No patient folders yet'}</h2>
                    <p className="text-muted mb-6">
                        {searchTerm
                            ? 'Try a different name or condition'
                            : 'Create a folder for each family member to track their health records, upload reports, and send reminders.'}
                    </p>
                    {!searchTerm && (
                        <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
                            <Plus size={16} /> Create First Folder
                        </button>
                    )}
                </div>
            ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.25rem' }}>
                    {filtered.map(profile => {
                        const initials = profile.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
                        const hasCritical = profile.criticalAlerts > 0;
                        const hasWarning = profile.warnings > 0;

                        return (
                            <div
                                key={profile.id}
                                className="card"
                                onClick={() => setSelectedProfileId(profile.id)}
                                style={{
                                    cursor: 'pointer', transition: 'all 0.2s', position: 'relative', overflow: 'hidden',
                                    border: hasCritical ? '1.5px solid var(--danger-light)' : '1px solid var(--border)'
                                }}
                                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)'; (e.currentTarget as HTMLElement).style.boxShadow = 'var(--shadow-lg)'; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = 'none'; (e.currentTarget as HTMLElement).style.boxShadow = 'var(--shadow)'; }}
                            >
                                {/* Alert stripe at top */}
                                {hasCritical && <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: 'var(--danger)' }} />}
                                {!hasCritical && hasWarning && <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: 'var(--warning)' }} />}
                                {!hasCritical && !hasWarning && profile.totalReports > 0 && <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: 'var(--success)' }} />}

                                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1rem' }}>
                                    <div className="flex items-center gap-3">
                                        <div style={{
                                            width: 48, height: 48, borderRadius: '50%',
                                            background: hasCritical ? 'rgba(239,68,68,0.1)' : 'var(--primary-light)',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            color: hasCritical ? 'var(--danger)' : 'var(--primary)',
                                            fontWeight: 700, fontSize: '1rem', flexShrink: 0
                                        }}>{initials}</div>
                                        <div>
                                            <h3 className="font-bold text-lg">{profile.name}</h3>
                                            <p className="text-sm text-muted">
                                                {profile.age ? `Age ${profile.age}` : ''}
                                                {profile.age && profile.gender ? ' · ' : ''}
                                                {profile.gender || ''}
                                                {profile.bloodGroup ? ` · ${profile.bloodGroup}` : ''}
                                            </p>
                                        </div>
                                    </div>
                                    <ChevronRight size={18} style={{ color: 'var(--text-muted)', marginTop: 4 }} />
                                </div>

                                {/* Contact row */}
                                {(profile.email || profile.phone) && (
                                    <div className="flex gap-4 mb-3" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                        {profile.phone && <span className="flex items-center gap-1"><Phone size={11} /> {profile.phone}</span>}
                                        {profile.email && <span className="flex items-center gap-1" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><Mail size={11} /> {profile.email}</span>}
                                    </div>
                                )}

                                {/* Conditions */}
                                {profile.conditions && (
                                    <div style={{ marginBottom: '0.75rem' }}>
                                        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                            <Heart size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
                                            {profile.conditions.split(',').slice(0, 3).map(c => (
                                                <span key={c} style={{
                                                    background: 'var(--bg-color)', border: '1px solid var(--border)',
                                                    borderRadius: 999, padding: '1px 8px', marginRight: 4, fontSize: '0.73rem', whiteSpace: 'nowrap'
                                                }}>{c.trim()}</span>
                                            ))}
                                        </p>
                                    </div>
                                )}

                                {/* Stats */}
                                <div style={{ display: 'flex', gap: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
                                    <div style={{ flex: 1, textAlign: 'center' }}>
                                        <p className="text-lg font-bold" style={{ color: 'var(--primary)' }}>{profile.totalReports}</p>
                                        <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Reports</p>
                                    </div>
                                    <div style={{ flex: 1, textAlign: 'center', borderLeft: '1px solid var(--border)' }}>
                                        <p className="text-lg font-bold" style={{ color: hasCritical ? 'var(--danger)' : 'var(--success)' }}>{profile.criticalAlerts}</p>
                                        <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Critical</p>
                                    </div>
                                    <div style={{ flex: 1, textAlign: 'center', borderLeft: '1px solid var(--border)' }}>
                                        <p className="text-lg font-bold" style={{ color: hasWarning ? 'var(--warning)' : 'var(--success)' }}>{profile.warnings}</p>
                                        <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Warnings</p>
                                    </div>
                                    <div style={{ flex: 1, textAlign: 'center', borderLeft: '1px solid var(--border)' }}>
                                        <p className="text-lg font-bold" style={{ color: 'var(--primary)' }}>{profile.pendingReminders}</p>
                                        <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Reminders</p>
                                    </div>
                                </div>

                                {/* Alert badges */}
                                {(hasCritical || hasWarning) && (
                                    <div className="flex gap-2 mt-3">
                                        {hasCritical && (
                                            <span className="badge badge-danger" style={{ fontSize: '0.7rem' }}>
                                                <ShieldAlert size={11} style={{ marginRight: 3 }} /> {profile.criticalAlerts} Critical
                                            </span>
                                        )}
                                        {hasWarning && (
                                            <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>
                                                <AlertTriangle size={11} style={{ marginRight: 3 }} /> {profile.warnings} Warnings
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* ===================== ADD PATIENT MODAL ===================== */}
            {showAddModal && (
                <div style={{
                    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
                }}>
                    <div className="card animate-fade-in" style={{ width: '100%', maxWidth: 560, maxHeight: '92vh', overflowY: 'auto' }}>
                        <div className="flex justify-between items-center mb-6">
                            <div>
                                <h2 className="text-xl font-bold">New Patient Folder</h2>
                                <p className="text-muted text-sm mt-1">Fill in the details to create a health record</p>
                            </div>
                            <button onClick={() => { setShowAddModal(false); setFormData({ ...EMPTY_FORM }); setFormError(''); }}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}>
                                <X size={20} style={{ color: 'var(--text-muted)' }} />
                            </button>
                        </div>

                        <form onSubmit={createProfile}>
                            {formError && (
                                <div className="alert-card danger mb-4">
                                    <ShieldAlert size={16} style={{ color: 'var(--danger)' }} />
                                    <p className="text-sm">{formError}</p>
                                </div>
                            )}

                            {/* Required */}
                            <div className="form-group mb-4">
                                <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: 6 }}>
                                    Full Name <span style={{ color: 'var(--danger)' }}>*</span>
                                </label>
                                <div style={{ position: 'relative' }}>
                                    <User size={16} style={{ position: 'absolute', left: '0.75rem', top: '0.65rem', color: 'var(--text-muted)' }} />
                                    <input
                                        type="text"
                                        value={formData.name}
                                        onChange={e => setFormData(p => ({ ...p, name: e.target.value }))}
                                        placeholder="e.g., Rajesh Kumar"
                                        required
                                        style={{ width: '100%', paddingLeft: '2.25rem', paddingRight: '0.75rem', paddingTop: '0.6rem', paddingBottom: '0.6rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }}
                                    />
                                </div>
                            </div>

                            {/* Age + Gender + Blood Group */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem', marginBottom: '1rem' }}>
                                <div>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Age</label>
                                    <input type="number" value={formData.age} onChange={e => setFormData(p => ({ ...p, age: e.target.value }))} placeholder="e.g., 65" min="0" max="120"
                                        style={{ width: '100%', padding: '0.6rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' }} />
                                </div>
                                <div>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Gender</label>
                                    <select value={formData.gender} onChange={e => setFormData(p => ({ ...p, gender: e.target.value }))}
                                        style={{ width: '100%', padding: '0.6rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' }}>
                                        <option value="">Select</option>
                                        <option>Male</option><option>Female</option><option>Other</option>
                                    </select>
                                </div>
                                <div>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                                        <Droplets size={11} style={{ marginRight: 3 }} />Blood Group
                                    </label>
                                    <select value={formData.bloodGroup} onChange={e => setFormData(p => ({ ...p, bloodGroup: e.target.value }))}
                                        style={{ width: '100%', padding: '0.6rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' }}>
                                        <option value="">Select</option>
                                        {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(g => <option key={g}>{g}</option>)}
                                    </select>
                                </div>
                            </div>

                            {/* Date of Birth */}
                            <div className="form-group mb-4">
                                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                                    <Calendar size={11} style={{ marginRight: 3 }} />Date of Birth
                                </label>
                                <input type="date" value={formData.dob} onChange={e => setFormData(p => ({ ...p, dob: e.target.value }))}
                                    style={{ width: '100%', padding: '0.6rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' }} />
                            </div>

                            {/* Email + Phone */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1rem' }}>
                                <div>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                                        <Mail size={11} style={{ marginRight: 3 }} />Email (for alerts)
                                    </label>
                                    <input type="email" value={formData.email} onChange={e => setFormData(p => ({ ...p, email: e.target.value }))} placeholder="patient@email.com"
                                        style={{ width: '100%', padding: '0.6rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' }} />
                                </div>
                                <div>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                                        <Phone size={11} style={{ marginRight: 3 }} />Phone / WhatsApp
                                    </label>
                                    <input type="tel" value={formData.phone} onChange={e => setFormData(p => ({ ...p, phone: e.target.value, whatsapp: e.target.value }))} placeholder="+91 98765 43210"
                                        style={{ width: '100%', padding: '0.6rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' }} />
                                </div>
                            </div>

                            {/* Conditions + Medications */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1rem' }}>
                                <div>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                                        <Heart size={11} style={{ marginRight: 3 }} />Existing Conditions
                                    </label>
                                    <input type="text" value={formData.conditions} onChange={e => setFormData(p => ({ ...p, conditions: e.target.value }))} placeholder="Diabetes, Hypertension..."
                                        style={{ width: '100%', padding: '0.6rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' }} />
                                </div>
                                <div>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Current Medications</label>
                                    <input type="text" value={formData.medications} onChange={e => setFormData(p => ({ ...p, medications: e.target.value }))} placeholder="Metformin 500mg..."
                                        style={{ width: '100%', padding: '0.6rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' }} />
                                </div>
                            </div>

                            {/* Medical History */}
                            <div className="form-group mb-6">
                                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Medical History / Notes</label>
                                <textarea value={formData.medicalHistory} onChange={e => setFormData(p => ({ ...p, medicalHistory: e.target.value }))} rows={3}
                                    placeholder="Past surgeries, hospitalizations, family history..."
                                    style={{ width: '100%', padding: '0.6rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none', resize: 'vertical', boxSizing: 'border-box' }} />
                            </div>

                            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={creating}>
                                {creating ? <><Loader2 size={16} className="spin-animation" /> Creating...</> : <><Plus size={16} /> Create Patient Folder</>}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default FamilyHealthDashboard;
