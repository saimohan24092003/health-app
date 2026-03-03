const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'data.json');

const DEFAULT_DB = {
  users: [],
  patient_profiles: [],   // Doctor-created patient folders (persistent memory bank)
  reports: [],
  reportResults: [],
  notifications: [],
  reminders: []
};

function readDB() {
  try {
    if (!fs.existsSync(DB_PATH)) {
      fs.writeFileSync(DB_PATH, JSON.stringify(DEFAULT_DB, null, 2));
      return { ...DEFAULT_DB };
    }
    const raw = JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
    // Migrate old DBs to include new collections
    return {
      users: raw.users || [],
      patient_profiles: raw.patient_profiles || [],
      reports: raw.reports || [],
      reportResults: raw.reportResults || [],
      notifications: raw.notifications || [],
      reminders: raw.reminders || []
    };
  } catch {
    return { ...DEFAULT_DB };
  }
}

function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

function generateId(collection) {
  if (!collection || collection.length === 0) return 1;
  return Math.max(...collection.map(item => item.id)) + 1;
}

// ===================== USER OPERATIONS =====================

function createUser(name, email, phone, passwordHash, role) {
  const db = readDB();
  const existing = db.users.find(u => u.email === email);
  if (existing) return null;

  const user = {
    id: generateId(db.users),
    name,
    email,
    phone,
    password: passwordHash,
    role,
    createdAt: new Date().toISOString()
  };
  db.users.push(user);
  writeDB(db);
  return user;
}

function findUserByEmail(email) {
  const db = readDB();
  return db.users.find(u => u.email === email) || null;
}

function findUserById(id) {
  const db = readDB();
  return db.users.find(u => u.id === id) || null;
}

function getAllPatients() {
  const db = readDB();
  return db.users.filter(u => u.role === 'patient').map(u => {
    const { password, ...safe } = u;
    return safe;
  });
}

// ===================== PATIENT PROFILE OPERATIONS (Memory Bank) =====================
// These are doctor-created patient folders — persistent records for each patient

function createPatientProfile(doctorId, profileData) {
  const db = readDB();

  const profile = {
    id: generateId(db.patient_profiles),
    doctorId,
    name: profileData.name || '',
    age: profileData.age || '',
    gender: profileData.gender || '',
    dob: profileData.dob || '',
    email: profileData.email || '',
    phone: profileData.phone || '',
    whatsapp: profileData.whatsapp || profileData.phone || '',
    bloodGroup: profileData.bloodGroup || '',
    conditions: profileData.conditions || '',      // Existing conditions e.g. "Diabetes, Hypertension"
    medications: profileData.medications || '',    // Current medications
    allergies: profileData.allergies || '',
    medicalHistory: profileData.medicalHistory || '',
    emergencyContact: profileData.emergencyContact || '',
    notes: profileData.notes || '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  db.patient_profiles.push(profile);
  writeDB(db);
  return profile;
}

function updatePatientProfile(profileId, updates) {
  const db = readDB();
  const profile = db.patient_profiles.find(p => p.id === profileId);
  if (!profile) return null;

  Object.assign(profile, updates, { updatedAt: new Date().toISOString() });
  writeDB(db);
  return profile;
}

function getPatientProfileById(profileId) {
  const db = readDB();
  return db.patient_profiles.find(p => p.id === profileId) || null;
}

function getPatientProfilesByDoctor(doctorId) {
  const db = readDB();
  return db.patient_profiles.filter(p => p.doctorId === doctorId);
}

function getAllPatientProfiles() {
  const db = readDB();
  return db.patient_profiles;
}

function deletePatientProfile(profileId) {
  const db = readDB();
  db.patient_profiles = db.patient_profiles.filter(p => p.id !== profileId);
  // Also clean up related reports, results, reminders
  const relatedReports = db.reports.filter(r => r.patientProfileId === profileId);
  const relatedReportIds = relatedReports.map(r => r.id);
  db.reports = db.reports.filter(r => r.patientProfileId !== profileId);
  db.reportResults = db.reportResults.filter(r => !relatedReportIds.includes(r.reportId));
  db.reminders = db.reminders.filter(r => r.patientProfileId !== profileId);
  writeDB(db);
  return true;
}

// ===================== REPORT OPERATIONS =====================

function createReport(userId, filename, originalName, patientProfileId = null) {
  const db = readDB();
  const report = {
    id: generateId(db.reports),
    userId,
    patientProfileId,   // null for self-uploaded; set for doctor-managed patients
    filename,
    originalName,
    uploadDate: new Date().toISOString(),
    status: 'processing'
  };
  db.reports.push(report);
  writeDB(db);
  return report;
}

function updateReportStatus(reportId, status) {
  const db = readDB();
  const report = db.reports.find(r => r.id === reportId);
  if (report) {
    report.status = status;
    writeDB(db);
  }
  return report;
}

function getReportsByUser(userId) {
  const db = readDB();
  return db.reports.filter(r => r.userId === userId);
}

function getReportsByProfile(patientProfileId) {
  const db = readDB();
  return db.reports.filter(r => r.patientProfileId === patientProfileId);
}

function getAllReports() {
  const db = readDB();
  return db.reports;
}

function getReportById(reportId) {
  const db = readDB();
  return db.reports.find(r => r.id === reportId) || null;
}

// ===================== REPORT RESULTS OPERATIONS =====================

function addReportResults(reportId, results) {
  const db = readDB();
  const newResults = results.map((r, idx) => ({
    id: generateId(db.reportResults) + idx,
    reportId,
    name: r.name,
    value: r.value,
    normalRange: r.normalRange || '',
    status: r.status,
    recommendation: r.recommendation,
    followUp: r.followUp,
    followUpDays: r.followUpDays || 0,
    urgency: r.urgency || 'low'
  }));
  db.reportResults.push(...newResults);
  writeDB(db);
  return newResults;
}

function getResultsByReport(reportId) {
  const db = readDB();
  return db.reportResults.filter(r => r.reportId === reportId);
}

function getResultsByUser(userId) {
  const db = readDB();
  const userReports = db.reports.filter(r => r.userId === userId);
  const reportIds = userReports.map(r => r.id);
  return db.reportResults.filter(r => reportIds.includes(r.reportId));
}

function getResultsByProfile(patientProfileId) {
  const db = readDB();
  const profileReports = db.reports.filter(r => r.patientProfileId === patientProfileId);
  const reportIds = profileReports.map(r => r.id);
  return db.reportResults.filter(r => reportIds.includes(r.reportId));
}

// ===================== NOTIFICATION OPERATIONS =====================

function addNotification(userId, reportId, type, message, recipientEmail) {
  const db = readDB();
  const notification = {
    id: generateId(db.notifications),
    userId,
    reportId,
    type,
    message,
    recipientEmail: recipientEmail || '',
    sentAt: new Date().toISOString(),
    status: 'sent'
  };
  db.notifications.push(notification);
  writeDB(db);
  return notification;
}

function getNotificationsByUser(userId) {
  const db = readDB();
  return db.notifications.filter(n => n.userId === userId);
}

// ===================== REMINDERS OPERATIONS =====================
// Persistent reminders stored in memory bank

function createReminder(data) {
  const db = readDB();
  const reminder = {
    id: generateId(db.reminders),
    patientProfileId: data.patientProfileId || null,
    userId: data.userId || null,
    reportId: data.reportId || null,
    type: data.type || 'followup',           // 'followup', 'medication', 'appointment', 'test'
    channel: data.channel || 'email',        // 'email', 'whatsapp', 'both'
    message: data.message || '',
    scheduledAt: data.scheduledAt || null,   // ISO date when to send
    sentAt: data.sentAt || null,
    status: data.status || 'pending',        // 'pending', 'sent', 'failed'
    createdAt: new Date().toISOString()
  };
  db.reminders.push(reminder);
  writeDB(db);
  return reminder;
}

function updateReminderStatus(reminderId, status, sentAt = null) {
  const db = readDB();
  const reminder = db.reminders.find(r => r.id === reminderId);
  if (reminder) {
    reminder.status = status;
    if (sentAt) reminder.sentAt = sentAt;
    writeDB(db);
  }
  return reminder;
}

function getRemindersByProfile(patientProfileId) {
  const db = readDB();
  return db.reminders.filter(r => r.patientProfileId === patientProfileId);
}

function getRemindersByUser(userId) {
  const db = readDB();
  return db.reminders.filter(r => r.userId === userId);
}

function getAllPendingReminders() {
  const db = readDB();
  return db.reminders.filter(r => r.status === 'pending');
}

module.exports = {
  readDB,
  // Users
  createUser,
  findUserByEmail,
  findUserById,
  getAllPatients,
  // Patient Profiles (Memory Bank)
  createPatientProfile,
  updatePatientProfile,
  getPatientProfileById,
  getPatientProfilesByDoctor,
  getAllPatientProfiles,
  deletePatientProfile,
  // Reports
  createReport,
  updateReportStatus,
  getReportsByUser,
  getReportsByProfile,
  getAllReports,
  getReportById,
  // Results
  addReportResults,
  getResultsByReport,
  getResultsByUser,
  getResultsByProfile,
  // Notifications
  addNotification,
  getNotificationsByUser,
  // Reminders
  createReminder,
  updateReminderStatus,
  getRemindersByProfile,
  getRemindersByUser,
  getAllPendingReminders
};
