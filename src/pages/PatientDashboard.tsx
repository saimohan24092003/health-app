import { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { useAuth } from '../context/AuthContext';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  UploadCloud, AlertTriangle, FileText,
  ShieldAlert, FileClock, CheckCircle2, Loader2, Download, Bell
} from 'lucide-react';

interface ReportResult {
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

interface Notification {
  id: number;
  type: string;
  message: string;
  sentAt: string;
}

const PatientDashboard = () => {
  const { token, user } = useAuth();
  const [reports, setReports] = useState<Report[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  // Load data on first render
  const loadData = useCallback(async () => {
    if (loaded) return;
    try {
      const [reportsRes, notifRes] = await Promise.all([
        fetch('/api/reports/my', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/notifications/my', { headers: { Authorization: `Bearer ${token}` } })
      ]);
      if (reportsRes.ok) setReports(await reportsRes.json());
      if (notifRes.ok) setNotifications(await notifRes.json());
      setLoaded(true);
    } catch (err) {
      console.error('Failed to load data:', err);
    }
  }, [token, loaded]);

  // Trigger load
  if (!loaded) loadData();

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;
    setUploading(true);
    setError('');
    setUploadProgress(`Uploading ${acceptedFiles.length} file(s) and analyzing with AI...`);

    try {
      const formData = new FormData();
      acceptedFiles.forEach(file => formData.append('files', file));

      const res = await fetch('/api/reports/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });

      const text = await res.text();
      let data: any = {};
      try { data = JSON.parse(text); } catch { /* empty */ }

      if (!res.ok) throw new Error(data.error || 'Upload failed');

      // Check if any reports had analysis errors
      if (data.reports) {
        const failed = data.reports.filter((r: any) => r.error);
        if (failed.length > 0) {
          setError(failed[0].error);
        }
      }

      // Reload data
      setLoaded(false);
      setUploadProgress('');
    } catch (err: any) {
      setError(err.message);
      setUploadProgress('');
    } finally {
      setUploading(false);
    }
  }, [token]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/jpeg': ['.jpeg', '.jpg'],
      'image/png': ['.png'],
      'application/pdf': ['.pdf']
    },
    disabled: uploading
  });

  // Collect all results for PDF/summary purposes
  const allResults = reports.flatMap(r => r.results || []);
  // For ACTIVE ALERTS: only use the latest completed report
  const latestReport = [...reports]
    .sort((a, b) => new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime())
    .find(r => r.status === 'completed' && r.results && r.results.length > 0);
  const latestResults = latestReport?.results || [];
  const criticalResults = latestResults.filter(r => r.status === 'danger');
  const warningResults = latestResults.filter(r => r.status === 'warning');

  // Generate PDF
  const downloadPDF = () => {
    if (allResults.length === 0) return;

    const doc = new jsPDF();

    // Header
    doc.setFillColor(79, 70, 229);
    doc.rect(0, 0, doc.internal.pageSize.width, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.text('VitalsAI Health Report', 14, 20);
    doc.setFontSize(11);
    doc.text(`Patient: ${user?.name || 'N/A'}  |  Email: ${user?.email || 'N/A'}`, 14, 32);

    // Date
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleDateString('en-IN', { dateStyle: 'full' })}`, 14, 50);

    // Table
    autoTable(doc, {
      startY: 58,
      head: [['Biomarker', 'Value', 'Normal Range', 'Status', 'Recommendation', 'Follow-Up']],
      body: allResults.map(r => [
        r.name,
        r.value,
        r.normalRange || 'N/A',
        r.status.toUpperCase(),
        r.recommendation,
        r.followUp
      ]),
      headStyles: {
        fillColor: [79, 70, 229],
        textColor: 255,
        fontSize: 9,
        fontStyle: 'bold'
      },
      bodyStyles: { fontSize: 8 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      didParseCell: (data: any) => {
        if (data.column.index === 3 && data.section === 'body') {
          const val = data.cell.raw as string;
          if (val === 'DANGER') {
            data.cell.styles.textColor = [185, 28, 28];
            data.cell.styles.fontStyle = 'bold';
          } else if (val === 'WARNING') {
            data.cell.styles.textColor = [180, 83, 9];
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = [4, 120, 87];
          }
        }
      }
    });

    // Disclaimer
    const finalY = (doc as any).lastAutoTable?.finalY || 180;
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text('Disclaimer: This report is AI-generated. Please consult your healthcare provider for medical advice.', 14, finalY + 15);

    doc.save(`VitalsAI_HealthReport_${user?.name?.replace(/\s/g, '_') || 'report'}.pdf`);
  };

  return (
    <div className="animate-fade-in">
      <div className="header">
        <div>
          <h1 className="text-2xl font-bold">My Health Dashboard</h1>
          <p className="text-muted mt-1">Welcome, {user?.name}. Upload your health reports for AI-powered analysis.</p>
        </div>
      </div>

      <div className="grid-2 mb-8">
        {/* Upload Card */}
        <div className="card">
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <UploadCloud style={{ color: 'var(--primary)' }} /> Upload Reports
          </h2>
          <div {...getRootProps()} className={`dropzone ${isDragActive ? 'active' : ''}`}>
            <input {...getInputProps()} />
            <div className="dropzone-icon">
              {uploading ? <Loader2 size={32} className="spin-animation" /> : <UploadCloud size={32} />}
            </div>
            {uploading ? (
              <div style={{ textAlign: 'center' }}>
                <p className="font-medium">{uploadProgress}</p>
                <p className="text-sm text-muted">Gemini AI is extracting biomarkers from your document...</p>
              </div>
            ) : (
              <div style={{ textAlign: 'center' }}>
                <p className="font-medium text-lg mb-1">Drag & drop health reports here</p>
                <p className="text-muted text-sm">Supports PDF, JPEG, PNG (Max 10MB each, up to 10 files)</p>
              </div>
            )}
          </div>

          {error && (
            <div className="alert-card danger mt-4">
              <ShieldAlert size={20} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <p className="font-semibold" style={{ color: 'var(--danger-dark)' }}>Upload Error</p>
                <p className="text-sm">{error}</p>
              </div>
            </div>
          )}
        </div>

        {/* Alerts Card */}
        <div className="card">
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <Bell style={{ color: 'var(--primary)' }} /> AI Alerts & Reminders
          </h2>
          {criticalResults.length > 0 || warningResults.length > 0 ? (
            <div className="flex-col gap-3">
              {criticalResults.map((r, idx) => (
                <div key={`crit-${idx}`} className="alert-card danger animate-fade-in" style={{ animationDelay: `${idx * 0.1}s` }}>
                  <ShieldAlert size={22} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 2 }} />
                  <div style={{ flex: 1 }}>
                    <div className="flex justify-between items-center mb-1">
                      <h3 className="font-bold" style={{ color: 'var(--danger-dark)' }}>🚨 {r.name}: {r.value}</h3>
                      <span className="badge badge-danger" style={{ whiteSpace: 'nowrap' }}>Critical</span>
                    </div>
                    <p className="text-sm" style={{ color: 'var(--danger-dark)' }}>{r.recommendation}</p>
                    <p className="text-xs text-muted mt-1">Follow-up: {r.followUp}</p>
                  </div>
                </div>
              ))}
              {warningResults.map((r, idx) => (
                <div key={`warn-${idx}`} className="alert-card warning animate-fade-in" style={{ animationDelay: `${(criticalResults.length + idx) * 0.1}s` }}>
                  <AlertTriangle size={22} style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 2 }} />
                  <div style={{ flex: 1 }}>
                    <div className="flex justify-between items-center mb-1">
                      <h3 className="font-bold" style={{ color: 'var(--warning-dark)' }}>⚡ {r.name}: {r.value}</h3>
                      <span className="badge badge-warning" style={{ whiteSpace: 'nowrap' }}>Warning</span>
                    </div>
                    <p className="text-sm" style={{ color: 'var(--warning-dark)' }}>{r.recommendation}</p>
                    <p className="text-xs text-muted mt-1">Follow-up: {r.followUp}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '3rem 1rem', textAlign: 'center' }}>
              <FileClock size={40} style={{ color: 'var(--text-light)', marginBottom: '0.75rem' }} />
              <p className="text-muted font-medium">No alerts yet</p>
              <p className="text-sm" style={{ color: 'var(--text-light)' }}>Upload a health report to get AI-powered insights</p>
            </div>
          )}
        </div>
      </div>

      {/* Notification History */}
      {notifications.length > 0 && (
        <div className="card mb-8 animate-fade-in">
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <Bell style={{ color: 'var(--primary)' }} /> Notification History
          </h2>
          <div className="flex-col gap-2">
            {notifications.slice().reverse().slice(0, 5).map(n => (
              <div key={n.id} className="alert-card info" style={{ marginBottom: 0 }}>
                <CheckCircle2 size={18} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1 }}>
                  <p className="text-sm">{n.message}</p>
                  <p className="text-xs text-muted">{new Date(n.sentAt).toLocaleString()} • {n.type.toUpperCase()}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Reports and Results Table */}
      {reports.length > 0 && (
        <div className="card animate-fade-in" style={{ animationDelay: '0.2s' }}>
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <FileText style={{ color: 'var(--primary)' }} /> Health Summary ({allResults.length} biomarkers)
            </h2>
            <button className="btn btn-primary" onClick={downloadPDF} disabled={allResults.length === 0}>
              <Download size={16} /> Download PDF
            </button>
          </div>

          {/* Individual report sections */}
          {reports.slice().reverse().map(report => (
            <div key={report.id} className="mb-6">
              <div className="flex items-center gap-3 mb-3">
                <FileText size={18} style={{ color: 'var(--text-muted)' }} />
                <div>
                  <p className="font-semibold">{report.originalName}</p>
                  <p className="text-xs text-muted">
                    Uploaded: {new Date(report.uploadDate).toLocaleString()} •
                    Status: <span className={report.status === 'completed' ? 'text-success' : report.status === 'failed' ? 'text-danger' : ''}>{report.status}</span>
                  </p>
                </div>
              </div>

              {report.results && report.results.length > 0 ? (
                <div style={{ overflowX: 'auto' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Biomarker</th>
                        <th>Value</th>
                        <th>Normal Range</th>
                        <th>Status</th>
                        <th>AI Recommendation</th>
                        <th>Follow-up</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.results.map((r, idx) => (
                        <tr key={idx}>
                          <td className="font-medium">{r.name}</td>
                          <td className="font-bold">{r.value}</td>
                          <td className="text-sm text-muted">{r.normalRange || 'N/A'}</td>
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
              ) : report.status === 'failed' ? (
                <div className="alert-card danger" style={{ margin: '0.5rem 1rem' }}>
                  <ShieldAlert size={18} style={{ color: 'var(--danger)', flexShrink: 0 }} />
                  <div>
                    <p className="font-semibold text-sm" style={{ color: 'var(--danger-dark)' }}>Analysis Failed</p>
                    <p className="text-sm text-muted mt-1">
                      {report.status === 'failed'
                        ? 'The AI could not process this report. This is usually due to API quota limits or an unreadable document.'
                        : 'Unknown error.'}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted" style={{ padding: '1rem' }}>Processing...</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PatientDashboard;
