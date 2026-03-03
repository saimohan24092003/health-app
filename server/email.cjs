const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  const host = process.env.EMAIL_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.EMAIL_PORT) || 587;
  const user = process.env.EMAIL_USER;
  const pass = (process.env.EMAIL_PASS || '').replace(/\s/g, ''); // strip spaces from App Password

  if (!user || !pass || user === 'your_email@gmail.com') {
    console.log('[Email] Email credentials not configured. Notifications will be logged only.');
    return null;
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    tls: { rejectUnauthorized: false }
  });

  console.log(`[Email] Transporter configured with ${user}`);
  return transporter;
}

async function sendEmailNotification(recipientEmail, recipientName, subject, htmlContent) {
  const transport = getTransporter();
  const logMessage = `[Email] To: ${recipientEmail} | Subject: ${subject}`;

  if (!transport) {
    console.log(logMessage + ' (LOGGED ONLY - email not configured)');
    return { success: true, method: 'logged', message: 'Email logged (SMTP not configured)' };
  }

  try {
    const info = await transport.sendMail({
      from: `"VitalsAI Health" <${process.env.EMAIL_USER}>`,
      to: recipientEmail,
      subject,
      html: htmlContent,
    });
    console.log(logMessage + ` | MessageID: ${info.messageId}`);
    return { success: true, method: 'smtp', messageId: info.messageId };
  } catch (err) {
    console.error(logMessage + ` | ERROR: ${err.message}`);
    return { success: false, method: 'smtp', error: err.message };
  }
}

// ===================== HEALTH ALERT EMAIL =====================

function buildAlertEmail(patientName, results, overallSummary) {
  const criticalResults = results.filter(r => r.status === 'danger');
  const warningResults = results.filter(r => r.status === 'warning');

  let alertRows = '';
  results.forEach(r => {
    const bgColor = r.status === 'danger' ? '#FEE2E2' : r.status === 'warning' ? '#FEF3C7' : '#D1FAE5';
    const textColor = r.status === 'danger' ? '#B91C1C' : r.status === 'warning' ? '#B45309' : '#047857';
    alertRows += `
      <tr>
        <td style="padding:12px;border-bottom:1px solid #E2E8F0;font-weight:600">${r.name}</td>
        <td style="padding:12px;border-bottom:1px solid #E2E8F0;font-weight:700">${r.value}</td>
        <td style="padding:12px;border-bottom:1px solid #E2E8F0">${r.normalRange || 'N/A'}</td>
        <td style="padding:12px;border-bottom:1px solid #E2E8F0">
          <span style="background:${bgColor};color:${textColor};padding:4px 12px;border-radius:999px;font-size:12px;font-weight:600;text-transform:uppercase">${r.status}</span>
        </td>
        <td style="padding:12px;border-bottom:1px solid #E2E8F0;color:${textColor}">${r.recommendation}</td>
      </tr>`;
  });

  return `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"></head>
    <body style="font-family:'Inter',Arial,sans-serif;background:#F8FAFC;padding:40px 20px">
      <div style="max-width:650px;margin:0 auto;background:white;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.1)">
        <div style="background:linear-gradient(135deg,#4F46E5,#818CF8);padding:32px;text-align:center">
          <h1 style="color:white;margin:0;font-size:26px">🏥 VitalsAI Health Alert</h1>
          <p style="color:rgba(255,255,255,0.85);margin:8px 0 0">Automated Health Report Analysis</p>
        </div>

        <div style="padding:32px">
          <p style="font-size:16px;color:#0F172A">Hello <strong>${patientName}</strong>,</p>
          <p style="color:#64748B;line-height:1.6">Your health report has been analyzed by AI. Here are the complete results:</p>

          ${criticalResults.length > 0 ? `
          <div style="background:#FEE2E2;border-left:4px solid #EF4444;padding:16px;border-radius:8px;margin:20px 0">
            <p style="margin:0;color:#B91C1C;font-weight:700">⚠️ ${criticalResults.length} Critical Alert(s) — Immediate Action Required</p>
            ${criticalResults.map(r => `<p style="margin:8px 0 0;color:#B91C1C">• ${r.name}: ${r.value} — ${r.recommendation}</p>`).join('')}
          </div>` : ''}

          ${warningResults.length > 0 ? `
          <div style="background:#FEF3C7;border-left:4px solid #F59E0B;padding:16px;border-radius:8px;margin:20px 0">
            <p style="margin:0;color:#B45309;font-weight:700">⚡ ${warningResults.length} Warning(s) — Attention Needed</p>
            ${warningResults.map(r => `<p style="margin:8px 0 0;color:#B45309">• ${r.name}: ${r.value} — ${r.recommendation}</p>`).join('')}
          </div>` : ''}

          <h3 style="color:#0F172A;margin:24px 0 12px">📊 Full Results</h3>
          <table style="width:100%;border-collapse:collapse;border:1px solid #E2E8F0;border-radius:8px">
            <thead>
              <tr style="background:#F8FAFC">
                <th style="padding:12px;text-align:left;font-size:12px;color:#64748B;text-transform:uppercase">Biomarker</th>
                <th style="padding:12px;text-align:left;font-size:12px;color:#64748B;text-transform:uppercase">Value</th>
                <th style="padding:12px;text-align:left;font-size:12px;color:#64748B;text-transform:uppercase">Normal Range</th>
                <th style="padding:12px;text-align:left;font-size:12px;color:#64748B;text-transform:uppercase">Status</th>
                <th style="padding:12px;text-align:left;font-size:12px;color:#64748B;text-transform:uppercase">Action</th>
              </tr>
            </thead>
            <tbody>${alertRows}</tbody>
          </table>

          <div style="background:#F8FAFC;padding:16px;border-radius:8px;margin-top:20px">
            <p style="margin:0;font-weight:600;color:#0F172A">📝 Overall Summary</p>
            <p style="margin:8px 0 0;color:#64748B;line-height:1.6">${overallSummary}</p>
          </div>

          <p style="margin-top:24px;color:#64748B;font-size:14px;line-height:1.6">
            <em>This is an AI-generated analysis. Please consult your healthcare provider for medical advice.</em>
          </p>
        </div>

        <div style="background:#F8FAFC;padding:20px;text-align:center;border-top:1px solid #E2E8F0">
          <p style="margin:0;color:#94A3B8;font-size:12px">VitalsAI Family Health Manager © 2026</p>
        </div>
      </div>
    </body>
    </html>
  `;
}

async function sendHealthAlertEmail(user, analysisResults) {
  const subject = analysisResults.results.some(r => r.status === 'danger')
    ? '🚨 CRITICAL Health Alert — Immediate Action Required'
    : analysisResults.results.some(r => r.status === 'warning')
      ? '⚡ Health Report — Attention Needed'
      : '✅ Health Report Analysis — All Clear';

  const htmlContent = buildAlertEmail(
    user.name,
    analysisResults.results,
    analysisResults.overallSummary || 'Analysis complete.'
  );

  return sendEmailNotification(user.email, user.name, subject, htmlContent);
}

// ===================== REMINDER EMAIL =====================

function buildReminderEmail(patientName, reminderType, message, followUpItems = []) {
  const typeEmoji = {
    followup: '📅',
    medication: '💊',
    appointment: '🏥',
    test: '🔬'
  }[reminderType] || '🔔';

  const typeLabel = {
    followup: 'Follow-Up Reminder',
    medication: 'Medication Reminder',
    appointment: 'Appointment Reminder',
    test: 'Lab Test Reminder'
  }[reminderType] || 'Health Reminder';

  let followUpRows = '';
  if (followUpItems.length > 0) {
    followUpItems.forEach(item => {
      followUpRows += `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E2E8F0;font-weight:600">${item.name}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E2E8F0">${item.value}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E2E8F0;color:#64748B">${item.followUp}</td>
        </tr>`;
    });
  }

  return `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"></head>
    <body style="font-family:'Inter',Arial,sans-serif;background:#F8FAFC;padding:40px 20px">
      <div style="max-width:600px;margin:0 auto;background:white;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.1)">
        <div style="background:linear-gradient(135deg,#059669,#34D399);padding:32px;text-align:center">
          <h1 style="color:white;margin:0;font-size:26px">${typeEmoji} ${typeLabel}</h1>
          <p style="color:rgba(255,255,255,0.85);margin:8px 0 0">VitalsAI Family Health Reminder</p>
        </div>

        <div style="padding:32px">
          <p style="font-size:16px;color:#0F172A">Hello <strong>${patientName}</strong>,</p>
          <p style="color:#64748B;line-height:1.6">This is a friendly reminder from VitalsAI:</p>

          <div style="background:#ECFDF5;border-left:4px solid #10B981;padding:16px;border-radius:8px;margin:20px 0">
            <p style="margin:0;color:#065F46;font-size:15px;line-height:1.7">${message}</p>
          </div>

          ${followUpItems.length > 0 ? `
          <h3 style="color:#0F172A;margin:24px 0 12px">📋 Items Needing Attention</h3>
          <table style="width:100%;border-collapse:collapse;border:1px solid #E2E8F0;border-radius:8px">
            <thead>
              <tr style="background:#F8FAFC">
                <th style="padding:12px;text-align:left;font-size:12px;color:#64748B;text-transform:uppercase">Test</th>
                <th style="padding:12px;text-align:left;font-size:12px;color:#64748B;text-transform:uppercase">Last Value</th>
                <th style="padding:12px;text-align:left;font-size:12px;color:#64748B;text-transform:uppercase">Follow-Up Action</th>
              </tr>
            </thead>
            <tbody>${followUpRows}</tbody>
          </table>` : ''}

          <p style="margin-top:24px;color:#64748B;font-size:14px;line-height:1.6">
            <em>Please consult your healthcare provider for medical advice.</em>
          </p>
        </div>

        <div style="background:#F8FAFC;padding:20px;text-align:center;border-top:1px solid #E2E8F0">
          <p style="margin:0;color:#94A3B8;font-size:12px">VitalsAI Family Health Manager © 2026</p>
        </div>
      </div>
    </body>
    </html>
  `;
}

async function sendReminderEmail(recipientEmail, patientName, reminderType, message, followUpItems = []) {
  const typeLabel = {
    followup: 'Follow-Up',
    medication: 'Medication',
    appointment: 'Appointment',
    test: 'Lab Test'
  }[reminderType] || 'Health';

  const subject = `🔔 VitalsAI ${typeLabel} Reminder — ${patientName}`;
  const html = buildReminderEmail(patientName, reminderType, message, followUpItems);
  return sendEmailNotification(recipientEmail, patientName, subject, html);
}

module.exports = { sendHealthAlertEmail, sendReminderEmail, sendEmailNotification };
