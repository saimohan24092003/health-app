require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');

const db = require('./db.cjs');
const { analyzeReport } = require('./gemini.cjs');
const { sendHealthAlertEmail, sendReminderEmail, sendEmailNotification } = require('./email.cjs');
const { sendWhatsAppMessage } = require('./whatsapp.cjs');

const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'vitalsai_default_secret';

// Ensure upload directory exists
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Middleware
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Always return JSON
app.use((req, res, next) => {
  res.setHeader('Content-Type', 'application/json');
  next();
});

// Multer setup for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1E9)}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.jpg', '.jpeg', '.png'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) cb(null, true);
    else cb(new Error('Only PDF, JPG, JPEG, and PNG files are allowed'));
  }
});

// ===================== AUTH MIDDLEWARE =====================

function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

function doctorOnly(req, res, next) {
  if (req.user.role !== 'doctor') {
    return res.status(403).json({ error: 'Access denied. Doctors only.' });
  }
  next();
}

// ===================== AUTH ROUTES =====================

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, phone, password, role } = req.body;
    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: 'Name, email, password, and role are required' });
    }
    if (!['patient', 'doctor'].includes(role)) {
      return res.status(400).json({ error: 'Role must be patient or doctor' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = db.createUser(name, email, phone || '', hashedPassword, role);
    if (!user) return res.status(409).json({ error: 'Email already registered' });

    const token = jwt.sign(
      { id: user.id, email: user.email, name: user.name, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    res.status(201).json({
      token,
      user: { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role }
    });
  } catch (err) {
    console.error('[Auth] Register error:', err.message);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

    const user = db.findUserByEmail(email);
    if (!user) return res.status(401).json({ error: 'Invalid email or password' });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ error: 'Invalid email or password' });

    const token = jwt.sign(
      { id: user.id, email: user.email, name: user.name, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role }
    });
  } catch (err) {
    console.error('[Auth] Login error:', err.message);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  const user = db.findUserById(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const { password, ...safe } = user;
  res.json(safe);
});

// ===================== PATIENT PROFILE / FOLDER ROUTES =====================
// Available to ALL logged-in users (patients can manage family folders too)

// Create a new patient folder
app.post('/api/profiles', authMiddleware, (req, res) => {
  try {
    const { name, age, gender, dob, email, phone, whatsapp, bloodGroup, conditions, medications, allergies, medicalHistory, emergencyContact, notes } = req.body;
    if (!name) return res.status(400).json({ error: 'Patient name is required' });

    const profile = db.createPatientProfile(req.user.id, {
      name, age, gender, dob, email, phone, whatsapp, bloodGroup,
      conditions, medications, allergies, medicalHistory, emergencyContact, notes
    });
    res.status(201).json(profile);
  } catch (err) {
    console.error('[Profile] Create error:', err.message);
    res.status(500).json({ error: 'Failed to create patient profile' });
  }
});

// Get all profiles belonging to the logged-in user
app.get('/api/profiles', authMiddleware, (req, res) => {
  try {
    const profiles = db.getPatientProfilesByDoctor(req.user.id);

    // Enrich each profile with report stats
    const enriched = profiles.map(profile => {
      const reports = db.getReportsByProfile(profile.id);
      const allResults = db.getResultsByProfile(profile.id);
      const reminders = db.getRemindersByProfile(profile.id);
      const latestReport = reports.length > 0 ? reports[reports.length - 1] : null;

      return {
        ...profile,
        totalReports: reports.length,
        criticalAlerts: allResults.filter(r => r.status === 'danger').length,
        warnings: allResults.filter(r => r.status === 'warning').length,
        latestReport,
        latestResults: latestReport ? db.getResultsByReport(latestReport.id) : [],
        pendingReminders: reminders.filter(r => r.status === 'pending').length
      };
    });

    res.json(enriched);
  } catch (err) {
    console.error('[Profile] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch profiles' });
  }
});

// Get specific profile
app.get('/api/profiles/:id', authMiddleware, (req, res) => {
  try {
    const profile = db.getPatientProfileById(parseInt(req.params.id));
    if (!profile) return res.status(404).json({ error: 'Profile not found' });
    if (profile.doctorId !== req.user.id && req.user.role !== 'doctor') {
      return res.status(403).json({ error: 'Access denied' });
    }

    const reports = db.getReportsByProfile(profile.id);
    const enrichedReports = reports.map(report => ({
      ...report,
      results: db.getResultsByReport(report.id)
    }));
    const reminders = db.getRemindersByProfile(profile.id);
    const allResults = db.getResultsByProfile(profile.id);

    res.json({
      ...profile,
      reports: enrichedReports,
      reminders,
      totalReports: reports.length,
      criticalAlerts: allResults.filter(r => r.status === 'danger').length,
      warnings: allResults.filter(r => r.status === 'warning').length
    });
  } catch (err) {
    console.error('[Profile] Get error:', err.message);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// Update patient profile
app.put('/api/profiles/:id', authMiddleware, (req, res) => {
  try {
    const profile = db.getPatientProfileById(parseInt(req.params.id));
    if (!profile) return res.status(404).json({ error: 'Profile not found' });
    if (profile.doctorId !== req.user.id && req.user.role !== 'doctor') {
      return res.status(403).json({ error: 'Access denied' });
    }

    const updated = db.updatePatientProfile(parseInt(req.params.id), req.body);
    res.json(updated);
  } catch (err) {
    console.error('[Profile] Update error:', err.message);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Delete patient profile
app.delete('/api/profiles/:id', authMiddleware, (req, res) => {
  try {
    const profile = db.getPatientProfileById(parseInt(req.params.id));
    if (!profile) return res.status(404).json({ error: 'Profile not found' });
    if (profile.doctorId !== req.user.id && req.user.role !== 'doctor') {
      return res.status(403).json({ error: 'Access denied' });
    }

    db.deletePatientProfile(parseInt(req.params.id));
    res.json({ success: true });
  } catch (err) {
    console.error('[Profile] Delete error:', err.message);
    res.status(500).json({ error: 'Failed to delete profile' });
  }
});

// Upload & analyze report FOR a specific patient profile
app.post('/api/profiles/:id/upload', authMiddleware, upload.array('files', 10), async (req, res) => {
  try {
    const profileId = parseInt(req.params.id);
    const profile = db.getPatientProfileById(profileId);
    if (!profile) return res.status(404).json({ error: 'Patient profile not found' });
    if (profile.doctorId !== req.user.id && req.user.role !== 'doctor') {
      return res.status(403).json({ error: 'Access denied' });
    }
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    const uploadedReports = [];

    for (const file of req.files) {
      const report = db.createReport(req.user.id, file.filename, file.originalname, profileId);

      try {
        console.log(`[Report] Analyzing ${file.originalname} for patient profile: ${profile.name}`);
        const analysis = await analyzeReport(file.path);

        if (analysis.results && analysis.results.length > 0) {
          db.addReportResults(report.id, analysis.results);
        }

        db.updateReportStatus(report.id, 'completed');

        // Send email alert if profile has email
        if (profile.email) {
          try {
            await sendHealthAlertEmail({ name: profile.name, email: profile.email }, analysis);
            console.log(`[Email] Alert sent to ${profile.email} for ${profile.name}`);
          } catch (emailErr) {
            console.error('[Email] Alert failed:', emailErr.message);
          }
        }

        // Auto-create reminders for critical/warning results
        const criticalResults = analysis.results.filter(r => r.status === 'danger');
        const warningResults = analysis.results.filter(r => r.status === 'warning');

        if (criticalResults.length > 0) {
          const followUpDate = new Date();
          followUpDate.setDate(followUpDate.getDate() + 7); // one week for critical
          db.createReminder({
            patientProfileId: profileId,
            userId: req.user.id,
            reportId: report.id,
            type: 'followup',
            channel: 'email',
            message: `URGENT: ${profile.name} has ${criticalResults.length} critical result(s). ${criticalResults.map(r => `${r.name}: ${r.value}`).join(', ')}. Immediate medical attention recommended.`,
            scheduledAt: followUpDate.toISOString(),
            status: 'pending'
          });
        } else if (warningResults.length > 0) {
          const followUpDate = new Date();
          followUpDate.setDate(followUpDate.getDate() + 30); // one month for warnings
          db.createReminder({
            patientProfileId: profileId,
            userId: req.user.id,
            reportId: report.id,
            type: 'followup',
            channel: 'email',
            message: `${profile.name} has ${warningResults.length} borderline result(s) needing monitoring: ${warningResults.map(r => `${r.name}: ${r.value}`).join(', ')}.`,
            scheduledAt: followUpDate.toISOString(),
            status: 'pending'
          });
        }

        uploadedReports.push({ report, analysis, resultsCount: analysis.results.length });
      } catch (analysisErr) {
        console.error(`[Report] Analysis failed for ${file.originalname}:`, analysisErr.message);
        db.updateReportStatus(report.id, 'failed');

        let friendlyError = analysisErr.message;
        if (analysisErr.message.includes('429') || analysisErr.message.includes('quota')) {
          friendlyError = 'API rate limit reached. Please wait and try again.';
        } else if (analysisErr.message.includes('not configured') || analysisErr.message.includes('401')) {
          friendlyError = 'API key is not configured. Please check your .env file.';
        }

        uploadedReports.push({ report: { ...report, status: 'failed' }, error: friendlyError });
      }
    }

    res.json({ reports: uploadedReports });
  } catch (err) {
    console.error('[Report] Profile upload error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get reminders for a profile
app.get('/api/profiles/:id/reminders', authMiddleware, (req, res) => {
  try {
    const profileId = parseInt(req.params.id);
    const reminders = db.getRemindersByProfile(profileId);
    res.json(reminders);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch reminders' });
  }
});

// Send a reminder (email or generate WhatsApp link)
app.post('/api/profiles/:id/remind', authMiddleware, async (req, res) => {
  try {
    const profileId = parseInt(req.params.id);
    const profile = db.getPatientProfileById(profileId);
    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const { type, channel, message, followUpItems } = req.body;

    let emailResult = null;
    let whatsappResult = null;

    // Send email if requested and email exists
    if ((channel === 'email' || channel === 'both') && profile.email) {
      emailResult = await sendReminderEmail(
        profile.email,
        profile.name,
        type || 'followup',
        message,
        followUpItems || []
      );
    }

    // Send WhatsApp message directly via Twilio if requested and phone exists
    if ((channel === 'whatsapp' || channel === 'both') && profile.whatsapp) {
      whatsappResult = await sendWhatsAppMessage(profile.whatsapp, message);
    }

    // Save reminder to memory bank
    const reminder = db.createReminder({
      patientProfileId: profileId,
      userId: req.user.id,
      type: type || 'followup',
      channel,
      message,
      sentAt: new Date().toISOString(),
      status: 'sent'
    });

    res.json({
      success: true,
      reminder,
      emailResult,
      whatsappResult
    });
  } catch (err) {
    console.error('[Reminder] Send error:', err.message);
    res.status(500).json({ error: 'Failed to send reminder' });
  }
});

// ===================== SELF-UPLOAD ROUTES (Patient's own records) =====================

app.post('/api/reports/upload', authMiddleware, upload.array('files', 10), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    const user = db.findUserById(req.user.id);
    const uploadedReports = [];

    for (const file of req.files) {
      const report = db.createReport(req.user.id, file.filename, file.originalname, null);

      try {
        console.log(`[Report] Analyzing ${file.originalname} for user ${req.user.name}...`);
        const analysis = await analyzeReport(file.path);

        if (analysis.results && analysis.results.length > 0) {
          db.addReportResults(report.id, analysis.results);
        }
        db.updateReportStatus(report.id, 'completed');

        try {
          const emailResult = await sendHealthAlertEmail(user, analysis);
          db.addNotification(
            req.user.id, report.id, 'email',
            `Health alert email sent: ${analysis.results.filter(r => r.status === 'danger').length} critical, ${analysis.results.filter(r => r.status === 'warning').length} warnings`,
            user.email
          );
          console.log(`[Notification] Email sent to ${user.email}:`, emailResult.method);
        } catch (emailErr) {
          console.error('[Notification] Email error:', emailErr.message);
        }

        uploadedReports.push({ report, analysis, resultsCount: analysis.results.length });
      } catch (analysisErr) {
        console.error(`[Report] Analysis failed for ${file.originalname}:`, analysisErr.message);
        db.updateReportStatus(report.id, 'failed');

        let friendlyError = analysisErr.message;
        if (analysisErr.message.includes('429') || analysisErr.message.includes('quota')) {
          friendlyError = 'API rate limit reached. Please wait and try again.';
        } else if (analysisErr.message.includes('not configured') || analysisErr.message.includes('401')) {
          friendlyError = 'API key is not configured. Please check your .env file.';
        }

        uploadedReports.push({ report: { ...report, status: 'failed' }, error: friendlyError });
      }
    }

    res.json({ reports: uploadedReports });
  } catch (err) {
    console.error('[Report] Upload error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/reports/my', authMiddleware, (req, res) => {
  const reports = db.getReportsByUser(req.user.id).filter(r => !r.patientProfileId);
  const enrichedReports = reports.map(report => ({
    ...report,
    results: db.getResultsByReport(report.id)
  }));
  res.json(enrichedReports);
});

app.get('/api/notifications/my', authMiddleware, (req, res) => {
  const notifications = db.getNotificationsByUser(req.user.id);
  res.json(notifications);
});

// ===================== DOCTOR ROUTES (view all patient folders) =====================

app.get('/api/doctor/patients', authMiddleware, doctorOnly, (req, res) => {
  // Doctors can view all patient profiles in the system
  const profiles = db.getAllPatientProfiles();

  const enriched = profiles.map(profile => {
    const reports = db.getReportsByProfile(profile.id);
    const allResults = db.getResultsByProfile(profile.id);
    const reminders = db.getRemindersByProfile(profile.id);
    const latestReport = reports.length > 0 ? reports[reports.length - 1] : null;

    return {
      ...profile,
      totalReports: reports.length,
      criticalAlerts: allResults.filter(r => r.status === 'danger').length,
      warnings: allResults.filter(r => r.status === 'warning').length,
      latestReport,
      latestResults: latestReport ? db.getResultsByReport(latestReport.id) : [],
      pendingReminders: reminders.filter(r => r.status === 'pending').length,
      compliance: reminders.length > 0 ? 'Contacted' : reports.length > 0 ? 'Pending' : 'New'
    };
  });

  res.json(enriched);
});

// ===================== TEST ENDPOINT =====================

app.post('/api/test-notify', authMiddleware, async (req, res) => {
  const { email, phone } = req.body;
  const results = {};

  if (email) {
    results.email = await sendEmailNotification(
      email, 'Test', '✅ VitalsAI Email Test',
      '<h2>Email is working!</h2><p>Your VitalsAI SMTP is configured correctly.</p>'
    );
  }

  if (phone) {
    results.whatsapp = await sendWhatsAppMessage(phone, '✅ VitalsAI WhatsApp test — your messaging is working!');
  }

  res.json(results);
});

// ===================== GLOBAL ERROR HANDLERS =====================

app.use((err, req, res, next) => {
  console.error('[Server Error]', err.message);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

// ===================== START SERVER =====================
// Export app for Vercel serverless; listen only when run directly (local dev)

module.exports = app;

if (require.main === module) {
  (async () => {
    await app.listen(PORT, '127.0.0.1');
    console.log(`\n🏥 VitalsAI Server running on http://127.0.0.1:${PORT}`);
    console.log(`   Memory Bank: ${require('path').join(__dirname, 'data.json')}`);
    console.log(`   OpenAI API: ${process.env.OPENAI_API_KEY && !process.env.OPENAI_API_KEY.includes('YOUR_') ? '✅ Configured' : '❌ Not configured'}`);
    console.log(`   Email SMTP: ${process.env.EMAIL_USER && process.env.EMAIL_USER !== 'your_email@gmail.com' ? '✅ Configured' : '⚠️ Not configured (logging only)'}`);
    console.log(`   WhatsApp:   ${process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_ACCOUNT_SID !== 'your_account_sid' ? '✅ Twilio configured' : '⚠️ Not configured (add TWILIO_ACCOUNT_SID & TWILIO_AUTH_TOKEN)'}`);
    console.log('');
  })();
}
