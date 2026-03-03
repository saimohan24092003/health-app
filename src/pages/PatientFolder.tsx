import { useState, useEffect, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { useAuth } from '../context/AuthContext';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
    ArrowLeft, User, Phone, Mail, Droplets, Heart, Pill, AlertCircle,
    UploadCloud, Loader2, FileText, ShieldAlert, AlertTriangle,
    CheckCircle2, Download, Bell, BellRing, MessageCircle, Send, X,
    Calendar, ChevronDown, ChevronUp, Activity, ClipboardList, Edit2, Save
} from 'lucide-react';

interface ReportResult {
    id: number;
    name: string;
    value: string;
    normalRange: string;
    status: string;
    recommendation: string;
    followUp: string;
    followUpDays: number;
    urgency: string;
}

interface Report {
    id: number;
    originalName: string;
    uploadDate: string;
    status: string;
    results: ReportResult[];
}

interface Reminder {
    id: number;
    type: string;
    channel: string;
    message: string;
    sentAt: string | null;
    scheduledAt: string | null;
    status: string;
    createdAt: string;
}

interface PatientProfile {
    id: number;
    name: string;
    age: string;
    gender: string;
    dob: string;
    email: string;
    phone: string;
    whatsapp: string;
    bloodGroup: string;
    conditions: string;
    medications: string;
    allergies: string;
    medicalHistory: string;
    emergencyContact: string;
    notes: string;
    reports: Report[];
    reminders: Reminder[];
    totalReports: number;
    criticalAlerts: number;
    warnings: number;
    createdAt: string;
}

interface Props {
    profileId: number;
    onBack: () => void;
}

const STATUS_COLORS: Record<string, string> = {
    danger: 'var(--danger)',
    warning: 'var(--warning)',
    normal: 'var(--success)'
};

// ── Auto-draft a meaningful message based on real report results ──
function generateMessage(profile: PatientProfile, results: ReportResult[], type: string): string {
    const critical = results.filter(r => r.status === 'danger');
    const warning = results.filter(r => r.status === 'warning');
    const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

    if (type === 'followup' || type === 'test') {
        if (critical.length > 0) {
            return `Hi ${profile.name},

This is an URGENT health alert from VitalsAI (${date}).

Your recent health report shows ${critical.length} CRITICAL finding(s) that require immediate medical attention:

${critical.map(r => `• ${r.name}: ${r.value} (Normal: ${r.normalRange || 'N/A'})
  → ${r.recommendation}
  → Follow-up: ${r.followUp}`).join('\n\n')}

Please visit your doctor or the nearest hospital as soon as possible. Do not delay.

– VitalsAI Health Monitor`;
        } else if (warning.length > 0) {
            return `Hi ${profile.name},

This is a health follow-up reminder from VitalsAI (${date}).

Your recent report shows ${warning.length} value(s) that need attention:

${warning.map(r => `• ${r.name}: ${r.value} (Normal: ${r.normalRange || 'N/A'})
  → ${r.recommendation}
  → Follow-up: ${r.followUp}`).join('\n\n')}

Please book a follow-up appointment with your doctor soon.

– VitalsAI Health Monitor`;
        } else {
            return `Hi ${profile.name},

This is a health check-in from VitalsAI (${date}).

Your recent health report looks good overall! Please continue with your healthy routine and don't forget your regular checkups.

– VitalsAI Health Monitor`;
        }
    }

    if (type === 'medication') {
        const meds = profile.medications || 'your prescribed medications';
        return `Hi ${profile.name},

This is a medication reminder from VitalsAI (${date}).

Please remember to take ${meds} as prescribed by your doctor.

${critical.length > 0 || warning.length > 0 ? `Your recent report showed some abnormal values — taking your medication regularly is very important right now.\n\n${[...critical, ...warning].slice(0, 3).map(r => `• ${r.name}: ${r.value} → ${r.recommendation}`).join('\n')}\n` : ''}Stay consistent with your medication schedule.

– VitalsAI Health Monitor`;
    }

    if (type === 'appointment') {
        return `Hi ${profile.name},

This is an appointment reminder from VitalsAI (${date}).

Please schedule or attend your upcoming medical appointment.${critical.length > 0 ? `\n\n⚠️ Your recent report showed ${critical.length} critical finding(s) — it's important to discuss these with your doctor:\n${critical.slice(0, 3).map(r => `• ${r.name}: ${r.value}`).join('\n')}` : ''}

Don't postpone your health checkup.

– VitalsAI Health Monitor`;
    }

    return `Hi ${profile.name}, this is a health reminder from VitalsAI (${date}). Please take care of your health and follow your doctor's advice.`;
}

const PatientFolder = ({ profileId, onBack }: Props) => {
    const { token } = useAuth();
    const [profile, setProfile] = useState<PatientProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState('');
    const [error, setError] = useState('');
    const [expandedReport, setExpandedReport] = useState<number | null>(null);
    const [showReminderModal, setShowReminderModal] = useState(false);
    const [reminderForm, setReminderForm] = useState({ type: 'followup', channel: 'both', message: '' });
    const [sendingReminder, setSendingReminder] = useState(false);
    const [reminderResult, setReminderResult] = useState<{ whatsappSent?: boolean; whatsappFailed?: boolean; whatsappError?: string; emailSent?: boolean; emailFailed?: boolean; emailError?: string; error?: string } | null>(null);
    const [editMode, setEditMode] = useState(false);
    const [editData, setEditData] = useState<Partial<PatientProfile>>({});
    const [activeTab, setActiveTab] = useState<'reports' | 'info' | 'reminders'>('reports');

    const loadProfile = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const res = await fetch(`/api/profiles/${profileId}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (!res.ok) throw new Error('Failed to load patient data');
            const data = await res.json();
            setProfile(data);
            setEditData(data);
            // Auto-expand latest report
            if (data.reports && data.reports.length > 0) {
                const latest = [...data.reports].reverse()[0];
                setExpandedReport(latest.id);
            }
        } catch (err: any) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [profileId, token]);

    useEffect(() => { loadProfile(); }, [loadProfile]);

    const onDrop = useCallback(async (acceptedFiles: File[]) => {
        if (acceptedFiles.length === 0) return;
        setUploading(true);
        setError('');
        setUploadProgress(`Uploading ${acceptedFiles.length} file(s)...`);

        try {
            const formData = new FormData();
            acceptedFiles.forEach(file => formData.append('files', file));

            setUploadProgress('🔍 AI is reading and extracting health data...');
            const res = await fetch(`/api/profiles/${profileId}/upload`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: formData
            });

            const text = await res.text();
            let data: any = {};
            try { data = JSON.parse(text); } catch { /* empty */ }

            if (!res.ok) throw new Error(data.error || 'Upload failed');

            const failed = (data.reports || []).filter((r: any) => r.error);
            if (failed.length > 0) setError(failed[0].error);

            await loadProfile();
            setActiveTab('reports');
        } catch (err: any) {
            setError(err.message);
        } finally {
            setUploading(false);
            setUploadProgress('');
        }
    }, [token, profileId, loadProfile]);

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        accept: {
            'image/jpeg': ['.jpeg', '.jpg'],
            'image/png': ['.png'],
            'application/pdf': ['.pdf']
        },
        disabled: uploading
    });

    const saveProfile = async () => {
        try {
            const res = await fetch(`/api/profiles/${profileId}`, {
                method: 'PUT',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(editData)
            });
            if (!res.ok) throw new Error('Failed to save');
            await loadProfile();
            setEditMode(false);
        } catch (err: any) {
            setError(err.message);
        }
    };

    // Get latest completed report results for message drafting
    const getLatestResults = (): ReportResult[] => {
        const sorted = [...(profile?.reports || [])].sort(
            (a, b) => new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime()
        );
        const latest = sorted.find(r => r.status === 'completed' && r.results?.length > 0);
        return latest?.results || [];
    };

    // Open reminder modal and auto-draft message from report
    const openReminderModal = (type = 'followup') => {
        if (!profile) return;
        const results = getLatestResults();
        const drafted = generateMessage(profile, results, type);
        setReminderForm({ type, channel: 'both', message: drafted });
        setReminderResult(null);
        setShowReminderModal(true);
    };

    // Update message when type changes (re-draft)
    const handleTypeChange = (newType: string) => {
        if (!profile) return;
        const results = getLatestResults();
        const drafted = generateMessage(profile, results, newType);
        setReminderForm(p => ({ ...p, type: newType, message: drafted }));
    };

    const sendReminder = async () => {
        if (!reminderForm.message.trim()) return;
        setSendingReminder(true);
        setReminderResult(null);
        try {
            const latestResults = getLatestResults();
            const abnormal = latestResults
                .filter(r => r.status !== 'normal')
                .slice(0, 5)
                .map(r => ({ name: r.name, value: r.value, followUp: r.followUp }));

            const res = await fetch(`/api/profiles/${profileId}/remind`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...reminderForm, followUpItems: abnormal })
            });
            const data = await res.json();

            if (!res.ok) throw new Error(data.error || 'Failed to send reminder');

            setReminderResult({
                emailSent: data.emailResult?.success === true,
                emailFailed: data.emailResult != null && data.emailResult?.success === false,
                emailError: data.emailResult?.error,
                whatsappSent: data.whatsappResult?.success === true,
                whatsappFailed: data.whatsappResult != null && data.whatsappResult?.success === false,
                whatsappError: data.whatsappResult?.error
            });
            await loadProfile();
        } catch (err: any) {
            setReminderResult({ error: err.message });
        } finally {
            setSendingReminder(false);
        }
    };

    const downloadPDF = () => {
        if (!profile) return;
        const allResults = (profile.reports || []).flatMap(r => r.results || []);
        if (allResults.length === 0) return;

        const doc = new jsPDF();
        doc.setFillColor(79, 70, 229);
        doc.rect(0, 0, doc.internal.pageSize.width, 40, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(20);
        doc.text('VitalsAI Health Report', 14, 18);
        doc.setFontSize(10);
        doc.text(`Patient: ${profile.name}  |  Age: ${profile.age || 'N/A'}  |  Gender: ${profile.gender || 'N/A'}`, 14, 28);
        doc.text(`Blood Group: ${profile.bloodGroup || 'N/A'}  |  Phone: ${profile.phone || 'N/A'}`, 14, 36);

        doc.setTextColor(100, 116, 139);
        doc.setFontSize(9);
        doc.text(`Generated: ${new Date().toLocaleDateString('en-IN', { dateStyle: 'full' })}`, 14, 50);

        if (profile.conditions) {
            doc.setFontSize(9);
            doc.text(`Conditions: ${profile.conditions}`, 14, 58);
        }

        autoTable(doc, {
            startY: profile.conditions ? 64 : 58,
            head: [['Biomarker', 'Value', 'Normal Range', 'Status', 'Recommendation', 'Follow-Up']],
            body: allResults.map(r => [
                r.name,
                r.value,
                r.normalRange || 'N/A',
                r.status.toUpperCase(),
                r.recommendation,
                r.followUp
            ]),
            headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 8, fontStyle: 'bold' },
            bodyStyles: { fontSize: 7.5 },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            didParseCell: (data: any) => {
                if (data.column.index === 3 && data.section === 'body') {
                    const val = data.cell.raw as string;
                    if (val === 'DANGER') { data.cell.styles.textColor = [185, 28, 28]; data.cell.styles.fontStyle = 'bold'; }
                    else if (val === 'WARNING') { data.cell.styles.textColor = [180, 83, 9]; data.cell.styles.fontStyle = 'bold'; }
                    else { data.cell.styles.textColor = [4, 120, 87]; }
                }
            }
        });

        const finalY = (doc as any).lastAutoTable?.finalY || 180;
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text('Disclaimer: This report is AI-generated. Please consult your healthcare provider for medical advice.', 14, finalY + 12);
        doc.save(`VitalsAI_${profile.name.replace(/\s/g, '_')}_HealthReport.pdf`);
    };

    if (loading) return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
            <div style={{ textAlign: 'center' }}>
                <Activity size={40} style={{ color: 'var(--primary)' }} className="spin-animation" />
                <p className="text-muted mt-4">Loading patient records...</p>
            </div>
        </div>
    );

    if (!profile) return (
        <div style={{ textAlign: 'center', padding: '4rem' }}>
            <ShieldAlert size={40} style={{ color: 'var(--danger)' }} />
            <p className="text-muted mt-4">{error || 'Patient not found'}</p>
            <button className="btn btn-outline mt-4" onClick={onBack}><ArrowLeft size={16} /> Go Back</button>
        </div>
    );

    // For the PDF and stats: all results across all reports
    const allResults = (profile.reports || []).flatMap(r => r.results || []);
    // For ACTIVE ALERTS: only use the LATEST completed report (not old ones)
    const sortedReports = [...(profile.reports || [])].sort((a, b) => new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime());
    const latestCompletedReport = sortedReports.find(r => r.status === 'completed' && r.results && r.results.length > 0);
    const latestResults = latestCompletedReport?.results || [];
    const criticalResults = latestResults.filter(r => r.status === 'danger');
    const warningResults = latestResults.filter(r => r.status === 'warning');
    const initials = profile.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);

    return (
        <div className="animate-fade-in">
            {/* Header */}
            <div className="header" style={{ marginBottom: '1.5rem' }}>
                <div className="flex items-center gap-4">
                    <button className="btn btn-outline" style={{ padding: '0.5rem 1rem' }} onClick={onBack}>
                        <ArrowLeft size={16} /> Back
                    </button>
                    <div className="flex items-center gap-3">
                        <div style={{
                            width: 52, height: 52, borderRadius: '50%',
                            background: 'linear-gradient(135deg, var(--primary), var(--primary-hover))',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            color: 'white', fontWeight: 700, fontSize: '1.1rem', flexShrink: 0
                        }}>{initials}</div>
                        <div>
                            <h1 className="text-2xl font-bold">{profile.name}</h1>
                            <p className="text-muted text-sm mt-1">
                                {profile.age ? `Age ${profile.age}` : ''}{profile.age && profile.gender ? ' · ' : ''}
                                {profile.gender || ''}{profile.bloodGroup ? ` · ${profile.bloodGroup}` : ''}
                            </p>
                        </div>
                    </div>
                </div>
                <div className="flex gap-3">
                    <button className="btn btn-outline" onClick={downloadPDF} disabled={allResults.length === 0}>
                        <Download size={16} /> PDF
                    </button>
                    <button className="btn btn-outline" style={{ color: '#25D366', borderColor: '#25D366' }}
                        onClick={() => openReminderModal()}>
                        <MessageCircle size={16} /> Remind
                    </button>
                </div>
            </div>

            {/* Stats Row */}
            <div className="grid-4 mb-6">
                {[
                    { label: 'Total Reports', value: profile.totalReports, color: 'var(--primary)' },
                    { label: 'Critical Alerts', value: criticalResults.length, color: criticalResults.length > 0 ? 'var(--danger)' : 'var(--success)' },
                    { label: 'Warnings', value: warningResults.length, color: warningResults.length > 0 ? 'var(--warning)' : 'var(--success)' },
                    { label: 'Reminders Sent', value: (profile.reminders || []).length, color: 'var(--primary)' }
                ].map((stat, i) => (
                    <div key={i} className="card" style={{ textAlign: 'center', position: 'relative', overflow: 'hidden', padding: '1.25rem' }}>
                        <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: 3, background: stat.color }} />
                        <h3 className="text-3xl font-bold mt-1" style={{ color: stat.color }}>{stat.value}</h3>
                        <p className="text-muted text-sm mt-1">{stat.label}</p>
                    </div>
                ))}
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem', borderBottom: '2px solid var(--border)', paddingBottom: '0' }}>
                {(['reports', 'info', 'reminders'] as const).map(tab => (
                    <button
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        style={{
                            padding: '0.6rem 1.25rem', border: 'none', background: 'none', cursor: 'pointer',
                            fontFamily: 'inherit', fontSize: '0.9rem', fontWeight: 600,
                            color: activeTab === tab ? 'var(--primary)' : 'var(--text-muted)',
                            borderBottom: activeTab === tab ? '2px solid var(--primary)' : '2px solid transparent',
                            marginBottom: '-2px', transition: 'all 0.2s'
                        }}
                    >
                        {tab === 'reports' && <><FileText size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />Reports</>}
                        {tab === 'info' && <><ClipboardList size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />Patient Info</>}
                        {tab === 'reminders' && <><Bell size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />Reminders</>}
                    </button>
                ))}
            </div>

            {/* ===================== REPORTS TAB ===================== */}
            {activeTab === 'reports' && (
                <div>
                    {/* Upload Zone */}
                    <div className="card mb-6">
                        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                            <UploadCloud style={{ color: 'var(--primary)' }} size={20} /> Upload Health Report
                        </h2>
                        <div {...getRootProps()} className={`dropzone ${isDragActive ? 'active' : ''}`} style={{ padding: '1.5rem' }}>
                            <input {...getInputProps()} />
                            <div className="dropzone-icon">
                                {uploading ? <Loader2 size={28} className="spin-animation" /> : <UploadCloud size={28} />}
                            </div>
                            {uploading ? (
                                <div style={{ textAlign: 'center' }}>
                                    <p className="font-medium">{uploadProgress}</p>
                                    <p className="text-sm text-muted mt-1">This may take a moment...</p>
                                </div>
                            ) : (
                                <div style={{ textAlign: 'center' }}>
                                    <p className="font-medium">Drop PDF or image report here</p>
                                    <p className="text-sm text-muted">PDF, JPEG, PNG · Max 10MB</p>
                                </div>
                            )}
                        </div>
                        {error && (
                            <div className="alert-card danger mt-4">
                                <ShieldAlert size={18} style={{ color: 'var(--danger)', flexShrink: 0 }} />
                                <p className="text-sm">{error}</p>
                            </div>
                        )}
                    </div>

                    {/* Critical / Warning Alerts — LATEST REPORT ONLY */}
                    {(criticalResults.length > 0 || warningResults.length > 0) && (
                        <div className="card mb-6" style={{ border: criticalResults.length > 0 ? '1px solid var(--danger-light)' : '1px solid var(--warning-light)' }}>
                            <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                                <BellRing style={{ color: criticalResults.length > 0 ? 'var(--danger)' : 'var(--warning)' }} size={20} />
                                Latest Report Alerts
                            </h2>
                            <p className="text-xs text-muted mb-3" style={{ marginTop: '-0.75rem' }}>From: {latestCompletedReport?.originalName} · {new Date(latestCompletedReport!.uploadDate).toLocaleDateString()}</p>
                            <div className="flex-col gap-3">
                                {criticalResults.map((r, idx) => (
                                    <div key={idx} className="alert-card danger">
                                        <ShieldAlert size={20} style={{ color: 'var(--danger)', flexShrink: 0 }} />
                                        <div style={{ flex: 1 }}>
                                            <div className="flex justify-between items-center">
                                                <h3 className="font-bold" style={{ color: 'var(--danger-dark)' }}>🚨 {r.name}: {r.value}</h3>
                                                <span className="badge badge-danger">Critical</span>
                                            </div>
                                            <p className="text-sm mt-1" style={{ color: 'var(--danger-dark)' }}>{r.recommendation}</p>
                                            <p className="text-xs text-muted mt-1">Follow-up: {r.followUp}</p>
                                        </div>
                                    </div>
                                ))}
                                {warningResults.map((r, idx) => (
                                    <div key={idx} className="alert-card warning">
                                        <AlertTriangle size={20} style={{ color: 'var(--warning)', flexShrink: 0 }} />
                                        <div style={{ flex: 1 }}>
                                            <div className="flex justify-between items-center">
                                                <h3 className="font-bold" style={{ color: 'var(--warning-dark)' }}>⚡ {r.name}: {r.value}</h3>
                                                <span className="badge badge-warning">Warning</span>
                                            </div>
                                            <p className="text-sm mt-1" style={{ color: 'var(--warning-dark)' }}>{r.recommendation}</p>
                                            <p className="text-xs text-muted mt-1">Follow-up: {r.followUp}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Reports List */}
                    {profile.reports && profile.reports.length > 0 ? (
                        <div className="card">
                            <div className="flex justify-between items-center mb-5">
                                <h2 className="text-lg font-semibold flex items-center gap-2">
                                    <FileText style={{ color: 'var(--primary)' }} size={20} /> Report History ({profile.reports.length})
                                </h2>
                            </div>
                            <div className="flex-col gap-4">
                                {[...profile.reports].reverse().map(report => (
                                    <div key={report.id} style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
                                        <div
                                            onClick={() => setExpandedReport(expandedReport === report.id ? null : report.id)}
                                            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1rem 1.25rem', cursor: 'pointer', background: expandedReport === report.id ? 'var(--primary-light)' : 'transparent', transition: 'background 0.2s' }}
                                        >
                                            <div className="flex items-center gap-3">
                                                <FileText size={18} style={{ color: expandedReport === report.id ? 'var(--primary)' : 'var(--text-muted)' }} />
                                                <div>
                                                    <p className="font-semibold text-sm">{report.originalName}</p>
                                                    <p className="text-xs text-muted">{new Date(report.uploadDate).toLocaleString()}</p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <span className={`badge badge-${report.status === 'completed' ? 'success' : report.status === 'failed' ? 'danger' : 'warning'}`}>
                                                    {report.status}
                                                </span>
                                                {report.results && (
                                                    <span className="text-xs text-muted">{report.results.length} biomarkers</span>
                                                )}
                                                {expandedReport === report.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                            </div>
                                        </div>

                                        {expandedReport === report.id && report.results && report.results.length > 0 && (
                                            <div style={{ overflowX: 'auto', borderTop: '1px solid var(--border)' }}>
                                                <table className="data-table" style={{ width: '100%' }}>
                                                    <thead>
                                                        <tr>
                                                            <th>Biomarker</th>
                                                            <th>Value</th>
                                                            <th>Normal Range</th>
                                                            <th>Status</th>
                                                            <th>AI Recommendation</th>
                                                            <th>Follow-Up</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {report.results.map((r, idx) => (
                                                            <tr key={idx} style={{ background: r.status === 'danger' ? 'rgba(239,68,68,0.04)' : r.status === 'warning' ? 'rgba(245,158,11,0.04)' : 'transparent' }}>
                                                                <td className="font-medium">{r.name}</td>
                                                                <td className="font-bold" style={{ color: STATUS_COLORS[r.status] }}>{r.value}</td>
                                                                <td className="text-sm text-muted">{r.normalRange || 'N/A'}</td>
                                                                <td>
                                                                    <span className={`badge badge-${r.status === 'danger' ? 'danger' : r.status === 'warning' ? 'warning' : 'success'}`}>
                                                                        {r.status === 'danger' ? '🔴 Critical' : r.status === 'warning' ? '⚡ Warning' : '✅ Normal'}
                                                                    </span>
                                                                </td>
                                                                <td className="text-sm" style={{ color: r.status === 'danger' ? 'var(--danger-dark)' : 'inherit' }}>{r.recommendation}</td>
                                                                <td className="text-sm text-muted">{r.followUp}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
                            <FileText size={40} style={{ color: 'var(--text-light)', marginBottom: '1rem' }} />
                            <p className="font-medium text-muted">No reports uploaded yet</p>
                            <p className="text-sm" style={{ color: 'var(--text-light)' }}>Upload a health report above to get AI-powered analysis</p>
                        </div>
                    )}
                </div>
            )}

            {/* ===================== PATIENT INFO TAB ===================== */}
            {activeTab === 'info' && (
                <div className="card">
                    <div className="flex justify-between items-center mb-6">
                        <h2 className="text-lg font-semibold flex items-center gap-2">
                            <User style={{ color: 'var(--primary)' }} size={20} /> Patient Information
                        </h2>
                        {!editMode ? (
                            <button className="btn btn-outline" onClick={() => setEditMode(true)}>
                                <Edit2 size={16} /> Edit
                            </button>
                        ) : (
                            <div className="flex gap-2">
                                <button className="btn btn-outline" onClick={() => setEditMode(false)}><X size={16} /> Cancel</button>
                                <button className="btn btn-primary" onClick={saveProfile}><Save size={16} /> Save</button>
                            </div>
                        )}
                    </div>

                    <div className="grid-2" style={{ gap: '1.5rem' }}>
                        {/* Basic Info */}
                        <div>
                            <p className="text-xs font-semibold text-muted mb-3" style={{ textTransform: 'uppercase', letterSpacing: '0.08em' }}>Basic Details</p>
                            {[
                                { label: 'Full Name', key: 'name', icon: <User size={15} /> },
                                { label: 'Age', key: 'age', icon: <Calendar size={15} /> },
                                { label: 'Gender', key: 'gender', icon: <User size={15} />, type: 'select', options: ['', 'Male', 'Female', 'Other'] },
                                { label: 'Date of Birth', key: 'dob', icon: <Calendar size={15} />, type: 'date' },
                                { label: 'Blood Group', key: 'bloodGroup', icon: <Droplets size={15} />, type: 'select', options: ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] }
                            ].map(field => (
                                <div key={field.key} style={{ marginBottom: '1rem' }}>
                                    <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                                        {field.icon} {field.label}
                                    </label>
                                    {editMode ? (
                                        field.type === 'select' ? (
                                            <select
                                                value={(editData as any)[field.key] || ''}
                                                onChange={e => setEditData(prev => ({ ...prev, [field.key]: e.target.value }))}
                                                style={{ width: '100%', padding: '0.5rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.9rem', outline: 'none' }}
                                            >
                                                {field.options!.map(o => <option key={o} value={o}>{o || 'Select...'}</option>)}
                                            </select>
                                        ) : (
                                            <input
                                                type={field.type || 'text'}
                                                value={(editData as any)[field.key] || ''}
                                                onChange={e => setEditData(prev => ({ ...prev, [field.key]: e.target.value }))}
                                                style={{ width: '100%', padding: '0.5rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }}
                                            />
                                        )
                                    ) : (
                                        <p className="font-medium" style={{ fontSize: '0.95rem', color: (profile as any)[field.key] ? 'inherit' : 'var(--text-light)' }}>
                                            {(profile as any)[field.key] || '—'}
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>

                        {/* Contact Info */}
                        <div>
                            <p className="text-xs font-semibold text-muted mb-3" style={{ textTransform: 'uppercase', letterSpacing: '0.08em' }}>Contact & Medical</p>
                            {[
                                { label: 'Email', key: 'email', icon: <Mail size={15} /> },
                                { label: 'Phone', key: 'phone', icon: <Phone size={15} /> },
                                { label: 'WhatsApp', key: 'whatsapp', icon: <MessageCircle size={15} /> },
                                { label: 'Emergency Contact', key: 'emergencyContact', icon: <AlertCircle size={15} /> }
                            ].map(field => (
                                <div key={field.key} style={{ marginBottom: '1rem' }}>
                                    <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                                        {field.icon} {field.label}
                                    </label>
                                    {editMode ? (
                                        <input
                                            type="text"
                                            value={(editData as any)[field.key] || ''}
                                            onChange={e => setEditData(prev => ({ ...prev, [field.key]: e.target.value }))}
                                            style={{ width: '100%', padding: '0.5rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }}
                                        />
                                    ) : (
                                        <p className="font-medium" style={{ fontSize: '0.95rem', color: (profile as any)[field.key] ? 'inherit' : 'var(--text-light)' }}>
                                            {(profile as any)[field.key] || '—'}
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Medical Details */}
                    <div style={{ marginTop: '1.5rem', borderTop: '1px solid var(--border)', paddingTop: '1.5rem' }}>
                        <p className="text-xs font-semibold text-muted mb-3" style={{ textTransform: 'uppercase', letterSpacing: '0.08em' }}>Medical Details</p>
                        <div className="grid-2" style={{ gap: '1.5rem' }}>
                            {[
                                { label: 'Existing Conditions', key: 'conditions', icon: <Heart size={15} />, placeholder: 'e.g., Diabetes, Hypertension' },
                                { label: 'Current Medications', key: 'medications', icon: <Pill size={15} />, placeholder: 'e.g., Metformin 500mg, Amlodipine 5mg' },
                                { label: 'Allergies', key: 'allergies', icon: <AlertTriangle size={15} />, placeholder: 'e.g., Penicillin, Aspirin' },
                                { label: 'Medical History', key: 'medicalHistory', icon: <ClipboardList size={15} />, placeholder: 'Past surgeries, hospitalizations...' }
                            ].map(field => (
                                <div key={field.key}>
                                    <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                                        {field.icon} {field.label}
                                    </label>
                                    {editMode ? (
                                        <textarea
                                            value={(editData as any)[field.key] || ''}
                                            onChange={e => setEditData(prev => ({ ...prev, [field.key]: e.target.value }))}
                                            placeholder={field.placeholder}
                                            rows={3}
                                            style={{ width: '100%', padding: '0.5rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.85rem', outline: 'none', resize: 'vertical', boxSizing: 'border-box' }}
                                        />
                                    ) : (
                                        <p style={{ fontSize: '0.9rem', color: (profile as any)[field.key] ? 'inherit' : 'var(--text-light)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                                            {(profile as any)[field.key] || '—'}
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>
                        {/* Notes */}
                        <div style={{ marginTop: '1.25rem' }}>
                            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600, marginBottom: 4, display: 'block' }}>📝 Notes</label>
                            {editMode ? (
                                <textarea
                                    value={editData.notes || ''}
                                    onChange={e => setEditData(prev => ({ ...prev, notes: e.target.value }))}
                                    rows={3}
                                    placeholder="Any additional notes..."
                                    style={{ width: '100%', padding: '0.5rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontFamily: 'inherit', fontSize: '0.85rem', outline: 'none', resize: 'vertical', boxSizing: 'border-box' }}
                                />
                            ) : (
                                <p style={{ fontSize: '0.9rem', color: profile.notes ? 'inherit' : 'var(--text-light)' }}>{profile.notes || '—'}</p>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* ===================== REMINDERS TAB ===================== */}
            {activeTab === 'reminders' && (
                <div>
                    <div className="card mb-4">
                        <div className="flex justify-between items-center mb-5">
                            <h2 className="text-lg font-semibold flex items-center gap-2">
                                <Bell style={{ color: 'var(--primary)' }} size={20} /> Reminders & Notifications
                            </h2>
                            <button className="btn btn-primary" onClick={() => openReminderModal()}>
                                <Send size={16} /> Send Reminder
                            </button>
                        </div>

                        {profile.reminders && profile.reminders.length > 0 ? (
                            <div className="flex-col gap-3">
                                {[...profile.reminders].reverse().map(r => (
                                    <div key={r.id} className="alert-card info" style={{ marginBottom: 0 }}>
                                        <CheckCircle2 size={18} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: 2 }} />
                                        <div style={{ flex: 1 }}>
                                            <div className="flex justify-between items-center mb-1">
                                                <span className="text-sm font-semibold" style={{ textTransform: 'capitalize' }}>
                                                    {r.type === 'followup' ? '📅 Follow-Up' : r.type === 'medication' ? '💊 Medication' : r.type === 'appointment' ? '🏥 Appointment' : '🔬 Lab Test'} via {r.channel}
                                                </span>
                                                <span className={`badge badge-${r.status === 'sent' ? 'success' : 'warning'}`}>{r.status}</span>
                                            </div>
                                            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>{r.message}</p>
                                            <p className="text-xs text-muted mt-1">
                                                {r.sentAt ? `Sent: ${new Date(r.sentAt).toLocaleString()}` : `Created: ${new Date(r.createdAt).toLocaleString()}`}
                                            </p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div style={{ textAlign: 'center', padding: '2.5rem' }}>
                                <Bell size={36} style={{ color: 'var(--text-light)', marginBottom: '0.75rem' }} />
                                <p className="text-muted font-medium">No reminders sent yet</p>
                                <p className="text-sm" style={{ color: 'var(--text-light)' }}>Click "Send Reminder" to notify this patient</p>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ===================== REMINDER MODAL ===================== */}
            {showReminderModal && (
                <div style={{
                    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
                }}>
                    <div className="card animate-fade-in" style={{ width: '100%', maxWidth: 520, maxHeight: '92vh', overflowY: 'auto', borderRadius: 16, padding: '1.75rem' }}>

                        {/* Header */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
                            <div>
                                <h2 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                                    <Send size={18} style={{ color: 'var(--primary)' }} />
                                    Send Reminder to {profile.name}
                                </h2>
                                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 4 }}>✨ AI-drafted from your report — edit before sending</p>
                            </div>
                            <button onClick={() => { setShowReminderModal(false); setReminderResult(null); }}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, marginLeft: 8, flexShrink: 0 }}>
                                <X size={20} style={{ color: 'var(--text-muted)' }} />
                            </button>
                        </div>

                        {reminderResult ? (
                            reminderResult.error ? (
                                /* ── Error state ── */
                                <div>
                                    <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 12, padding: '1rem 1.25rem', display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: '1rem' }}>
                                        <AlertCircle size={22} style={{ color: '#DC2626', flexShrink: 0, marginTop: 1 }} />
                                        <div>
                                            <p style={{ fontWeight: 700, color: '#991B1B', marginBottom: 4 }}>Failed to send reminder</p>
                                            <p style={{ fontSize: '0.85rem', color: '#B91C1C' }}>{reminderResult.error}</p>
                                        </div>
                                    </div>
                                    <button className="btn btn-outline" style={{ width: '100%' }}
                                        onClick={() => setReminderResult(null)}>
                                        Try Again
                                    </button>
                                </div>
                            ) : (
                                /* ── Success state ── */
                                <div>
                                    <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: 12, padding: '1.25rem', marginBottom: '1rem' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                                            <CheckCircle2 size={22} style={{ color: '#16A34A', flexShrink: 0 }} />
                                            <p style={{ fontWeight: 700, color: '#15803D', fontSize: '1rem' }}>Reminder Sent!</p>
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 32 }}>
                                            {reminderResult.emailSent && (
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    <span style={{ background: '#D1FAE5', color: '#065F46', fontSize: '0.75rem', fontWeight: 600, padding: '2px 10px', borderRadius: 999 }}>✉️ Email</span>
                                                    <span style={{ fontSize: '0.82rem', color: '#15803D' }}>Delivered successfully</span>
                                                </div>
                                            )}
                                            {reminderResult.emailFailed && (
                                                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                                                    <span style={{ background: '#FEF3C7', color: '#92400E', fontSize: '0.75rem', fontWeight: 600, padding: '2px 10px', borderRadius: 999, whiteSpace: 'nowrap' }}>✉️ Email</span>
                                                    <span style={{ fontSize: '0.82rem', color: '#B45309' }}>{reminderResult.emailError || 'Delivery failed — check SMTP settings'}</span>
                                                </div>
                                            )}
                                            {reminderResult.whatsappSent && (
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    <span style={{ background: '#D1FAE5', color: '#065F46', fontSize: '0.75rem', fontWeight: 600, padding: '2px 10px', borderRadius: 999 }}>📱 WhatsApp</span>
                                                    <span style={{ fontSize: '0.82rem', color: '#15803D' }}>Message delivered</span>
                                                </div>
                                            )}
                                            {reminderResult.whatsappFailed && (
                                                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                                                    <span style={{ background: '#FEF3C7', color: '#92400E', fontSize: '0.75rem', fontWeight: 600, padding: '2px 10px', borderRadius: 999, whiteSpace: 'nowrap' }}>📱 WhatsApp</span>
                                                    <span style={{ fontSize: '0.82rem', color: '#B45309' }}>{reminderResult.whatsappError || 'Delivery failed'}</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    <button className="btn btn-primary" style={{ width: '100%' }}
                                        onClick={() => { setReminderResult(null); openReminderModal(reminderForm.type); }}>
                                        <Send size={15} /> Send Another
                                    </button>
                                </div>
                            )
                        ) : (
                            /* ── Form ── */
                            <div>
                                {/* Reminder Type */}
                                <div style={{ marginBottom: '1rem' }}>
                                    <p style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Reminder Type</p>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                        {[
                                            { value: 'followup', label: '📅 Follow-Up' },
                                            { value: 'medication', label: '💊 Medication' },
                                            { value: 'appointment', label: '🏥 Appointment' },
                                            { value: 'test', label: '🔬 Lab Test' }
                                        ].map(opt => (
                                            <button key={opt.value} type="button" onClick={() => handleTypeChange(opt.value)}
                                                style={{
                                                    padding: '0.55rem 0.75rem', borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit',
                                                    fontSize: '0.85rem', fontWeight: 600, textAlign: 'center', transition: 'all 0.15s',
                                                    border: `2px solid ${reminderForm.type === opt.value ? 'var(--primary)' : 'var(--border)'}`,
                                                    background: reminderForm.type === opt.value ? 'var(--primary-light)' : 'white',
                                                    color: reminderForm.type === opt.value ? 'var(--primary)' : 'var(--text-muted)'
                                                }}
                                            >{opt.label}</button>
                                        ))}
                                    </div>
                                </div>

                                {/* Send Via */}
                                <div style={{ marginBottom: '1rem' }}>
                                    <p style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Send Via</p>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                                        {[
                                            { value: 'email', label: '✉️ Email' },
                                            { value: 'whatsapp', label: '📱 WhatsApp' },
                                            { value: 'both', label: '🔔 Both' }
                                        ].map(opt => (
                                            <button key={opt.value} type="button" onClick={() => setReminderForm(p => ({ ...p, channel: opt.value }))}
                                                style={{
                                                    padding: '0.55rem 0.5rem', borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit',
                                                    fontSize: '0.85rem', fontWeight: 600, textAlign: 'center', transition: 'all 0.15s',
                                                    border: `2px solid ${reminderForm.channel === opt.value ? 'var(--primary)' : 'var(--border)'}`,
                                                    background: reminderForm.channel === opt.value ? 'var(--primary-light)' : 'white',
                                                    color: reminderForm.channel === opt.value ? 'var(--primary)' : 'var(--text-muted)'
                                                }}
                                            >{opt.label}</button>
                                        ))}
                                    </div>
                                </div>

                                {/* Warnings */}
                                {reminderForm.channel !== 'whatsapp' && !profile.email && (
                                    <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 8, padding: '0.65rem 1rem', display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                                        <AlertCircle size={15} style={{ color: '#D97706', flexShrink: 0 }} />
                                        <p style={{ fontSize: '0.82rem', color: '#92400E' }}>No email saved for this patient. Add it in Patient Info tab.</p>
                                    </div>
                                )}
                                {reminderForm.channel !== 'email' && !profile.whatsapp && (
                                    <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 8, padding: '0.65rem 1rem', display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                                        <AlertCircle size={15} style={{ color: '#D97706', flexShrink: 0 }} />
                                        <p style={{ fontSize: '0.82rem', color: '#92400E' }}>No WhatsApp number saved. Add it in Patient Info tab.</p>
                                    </div>
                                )}

                                {/* Message */}
                                <div style={{ marginBottom: '1.25rem' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                                        <p style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Message</p>
                                        <span style={{ fontSize: '0.72rem', color: 'var(--primary)', background: 'var(--primary-light)', padding: '2px 10px', borderRadius: 999, fontWeight: 600 }}>✨ AI-drafted · editable</span>
                                    </div>
                                    <textarea
                                        value={reminderForm.message}
                                        onChange={e => setReminderForm(p => ({ ...p, message: e.target.value }))}
                                        rows={8}
                                        style={{ width: '100%', padding: '0.75rem', border: '1.5px solid var(--border)', borderRadius: 10, fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none', resize: 'vertical', boxSizing: 'border-box', lineHeight: 1.7, transition: 'border-color 0.15s' }}
                                        onFocus={e => e.currentTarget.style.borderColor = 'var(--primary)'}
                                        onBlur={e => e.currentTarget.style.borderColor = 'var(--border)'}
                                    />
                                </div>

                                <button className="btn btn-primary" style={{ width: '100%', padding: '0.75rem', fontSize: '0.95rem', borderRadius: 10 }}
                                    onClick={sendReminder}
                                    disabled={sendingReminder || !reminderForm.message.trim()}
                                >
                                    {sendingReminder
                                        ? <><Loader2 size={16} className="spin-animation" /> Sending...</>
                                        : <><Send size={16} /> Send Reminder</>}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default PatientFolder;
