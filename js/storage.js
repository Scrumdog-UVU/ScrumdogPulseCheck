/*
 * =============================================================================
 * js/storage.js - the app's "database".
 * =============================================================================
 * There is no real server or database. Instead we save everything in the
 * browser storage, which keeps demo data on this one computer and browser.
 *
 * THE RULE: this is the ONLY file that should touch localStorage or cookies.
 * Every other file saves or loads data by calling the functions below.
 *
 * -----------------------------------------------------------------------------
 * WHAT A PATIENT RECORD LOOKS LIKE
 * -----------------------------------------------------------------------------
 * Every checked-in patient is saved as an object with these fields.
 * If you add or change a field, update this list AND the "Data model"
 * section of AGENTS.md so everyone stays in sync.
 *
 *   {
 *     id:              "1695400000000-ab12"   // unique id, never shown to users
 *     ticketNumber:    "T-123"                // short code shown to the patient
 *     name:            "Jane Doe"
 *     dob:             "1990-05-15"           // date of birth (YYYY-MM-DD)
 *     phone:           "(555) 123-4567"
 *     email:           "jane@example.com"     // optional email address (defaults to "")
 *     reason:          "Routine Checkup"      // one of the <option>s in index.html
 *     visitType:       "walk-in"              // VISIT_TYPE.WALK_IN or VISIT_TYPE.APPOINTMENT
 *     appointmentTime: "14:30" or null        // only set for appointments (24-hour "HH:MM")
 *     smsConsent:      false                  // true if patient consented to receive SMS updates
 *     pushConsent:     false                  // true if patient consented to receive push notifications
 *     messagingConsent: false                 // legacy consent flag kept for backward compatibility
 *     emailConsent:    false                  // true if patient agreed to receive a check-in confirmation email
 *     allergies:      "Penicillin"           // known/flagged allergies (optional string, defaults to "")
 *     isUrgent:        false                  // true if nurse/staff flagged patient as urgent to skip queue
 *     checkedInAt:     1695400000000          // Date.now() when they checked in
 *     calledAt:        1695400600000 or null  // Date.now() when called to desk
 *     completedAt:     1695401800000 or null  // Date.now() when visit marked complete
 *     careStageEnteredAt: 1695400000000     // when patient entered the current Kanban stage
 *     careStage:       "waiting-triage"       // staff Kanban stage (older records may omit it)
 *     status:          "waiting"              // one of PATIENT_STATUS below
 *   }
 */

/* ---------------------------------------------------------------------------
 * CONSTANTS
 * Named values used across the app. Always use these names instead of typing
 * the raw text (write PATIENT_STATUS.WAITING, not 'waiting') so a typo causes
 * an obvious error instead of a silent bug.
 * ------------------------------------------------------------------------- */

/** The names ("keys") our data is saved under in localStorage. */
const STORAGE_KEYS = {
  PATIENTS: 'pulsecheck_patients',                 // the list of all patient records
  CURRENT_PATIENT_ID: 'pulsecheck_current_patient', // which patient "My Status" is showing
  CURRENT_PATIENT_SESSION: 'pulsecheck_patient_session_fallback', // file:// fallback for the demo session
  CURRENT_VIEW: 'pulsecheck_current_view',          // old saved view, removed on reset
  SURVEYS: 'pulsecheck_surveys',                   // post-visit survey responses
  LOW_VISION: 'pulsecheck_low_vision',             // larger text and stronger contrast
  THEME: 'pulsecheck_theme',                       // user theme choice: "light" or "dark"
  CURRENT_ROLE: 'pulsecheck_current_role',          // old saved role, removed on reset
  ROLE_PERMISSIONS: 'pulsecheck_role_permissions', // matrix of role-based permissions
  SAMPLE_DATA_LOADED: 'pulsecheck_sample_data_loaded', // "true" once js/sample-data.js has run in this browser
  DISMISSED_TURN_ALERTS: 'pulsecheck_dismissed_turn_alerts', // patient ids that closed their "It's your turn" alert
  SMS_MESSAGES: 'pulsecheck_sms_messages',         // pretend text messages "sent" to patients (js/sms-alerts.js)
  PATIENT_MESSAGES: 'pulsecheck_patient_messages', // messages patients send to front-desk staff in this demo
  EMAIL_MESSAGES: 'pulsecheck_email_messages',     // pretend emails "sent" to patients (js/email-alerts.js)
  AUDIT_EVENTS: 'pulsecheck_audit_events'          // simulated audit events for this browser demo
};

/* ---------------------------------------------------------------------------
 * SIMULATED AUDIT LOG
 * This browser-only record demonstrates an audit event shape. It is not
 * secure, immutable, centrally stored, or suitable for real ePHI.
 * ------------------------------------------------------------------------- */

/**
 * Loads the simulated audit events, newest first.
 * @returns {Array<Object>} Saved audit event records.
 */
function getAuditEvents() {
  const savedText = localStorage.getItem(STORAGE_KEYS.AUDIT_EVENTS);
  if (!savedText) return [];
  try { return JSON.parse(savedText); }
  catch (error) {
    console.error('Saved audit events were unreadable, starting with an empty list.', error);
    return [];
  }
}

/**
 * Adds one structured demo audit event without patient health details.
 * @param {Object} details - Action, resource ID, outcome, and optional context.
 * @returns {Object} The saved audit event.
 */
function recordAuditEvent(details) {
  const event = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    userId: details.userId || `demo-${getCurrentRole()}`,
    role: details.role || getCurrentRole(),
    action: details.action,
    resourceType: details.resourceType || 'patient',
    resourceId: details.resourceId || null,
    source: 'Browser demo',
    client: navigator.userAgent,
    serviceName: 'PulseCheck local demo',
    outcome: details.outcome || 'success',
    requestId: `demo-${Math.random().toString(36).slice(2, 10)}`
  };
  const events = getAuditEvents();
  events.unshift(event);
  // Keep local demo storage bounded; real audit retention would be governed by policy.
  localStorage.setItem(STORAGE_KEYS.AUDIT_EVENTS, JSON.stringify(events.slice(0, 2000)));
  return event;
}

/**
 * Roles available in the system for Role-Based Access Control (RBAC).
 */
const USER_ROLES = {
  ADMIN: 'admin',           // Clinic Administration
  PROVIDER: 'provider',     // Clinician / Provider
  FRONT_DESK: 'front_desk', // Front Desk Staff
  PATIENT: 'patient'        // Patient
};

/** Cookie and inactivity timeout for the simulated patient session. */
const PATIENT_SESSION_COOKIE_NAME = 'pulsecheck_patient_session';
const PATIENT_SESSION_TIMEOUT_MS = 60 * 60 * 1000;

/** Each tab starts as a patient and can switch to a staff demo role. */
let currentRole = USER_ROLES.PATIENT;

/**
 * Human-readable role names for display in the UI.
 */
const ROLE_LABELS = {
  [USER_ROLES.ADMIN]: 'Clinic Administration',
  [USER_ROLES.PROVIDER]: 'Provider',
  [USER_ROLES.FRONT_DESK]: 'Front Desk Staff',
  [USER_ROLES.PATIENT]: 'Patient'
};

/**
 * Default permissions configuration for each role.
 * Permissions dictate view visibility and functional capabilities across the app.
 */
const DEFAULT_ROLE_PERMISSIONS = {
  [USER_ROLES.ADMIN]: {
    canViewAdmin: true,
    canViewDashboard: true,
    canViewPatientStatus: true,
    canViewNewPatient: true,
    canViewSurvey: true,
    canManageQueue: true,
    canManageRoles: true,
    canResetData: true
  },
  [USER_ROLES.PROVIDER]: {
    canViewAdmin: true,
    canViewDashboard: true,
    canViewPatientStatus: true,
    canViewNewPatient: true,
    canViewSurvey: true,
    canManageQueue: true,
    canManageRoles: false,
    canResetData: false
  },
  [USER_ROLES.FRONT_DESK]: {
    canViewAdmin: true,
    canViewDashboard: true,
    canViewPatientStatus: true,
    canViewNewPatient: true,
    canViewSurvey: true,
    canManageQueue: true,
    canManageRoles: false,
    canResetData: false
  },
  [USER_ROLES.PATIENT]: {
    canViewAdmin: false,
    canViewDashboard: false,
    canViewPatientStatus: true,
    canViewNewPatient: true,
    canViewSurvey: true,
    canManageQueue: false,
    canManageRoles: false,
    canResetData: false
  }
};

/**
 * Where a patient is in their visit. A patient moves through these in order:
 *   WAITING  -> checked in, waiting in line
 *   CALLED   -> staff have called them in; they should come to the front desk
 *   DONE     -> visit finished
 *   NO_SHOW  -> patient did not show up when called or scheduled
 */
const PATIENT_STATUS = {
  WAITING: 'waiting',
  CALLED: 'called',
  DONE: 'done',
  NO_SHOW: 'no-show'
};

/** The two kinds of visit. Each kind has its own separate queue. */
const VISIT_TYPE = {
  WALK_IN: 'walk-in',
  APPOINTMENT: 'appointment'
};

/* ---------------------------------------------------------------------------
 * READING AND WRITING PATIENTS
 * ------------------------------------------------------------------------- */

/**
 * Loads every patient record (in every status) from storage.
 *
 * @returns {Array<Object>} A list of patient records. Empty list if none.
 */
function getAllPatients() {
  const savedText = localStorage.getItem(STORAGE_KEYS.PATIENTS);
  if (!savedText) return [];

  // localStorage only holds text, so the list was saved as JSON text.
  // JSON.parse turns it back into a real list. If the saved text is somehow
  // damaged, we log the problem and start fresh instead of crashing the page.
  try {
    return JSON.parse(savedText);
  } catch (error) {
    console.error('Saved patient data was unreadable, starting with an empty list.', error);
    return [];
  }
}

/**
 * Saves the full list of patient records, replacing what was there.
 * Most code should use addPatient / updatePatient / removePatient instead.
 *
 * @param {Array<Object>} patients - The complete list to save.
 */
function saveAllPatients(patients) {
  localStorage.setItem(STORAGE_KEYS.PATIENTS, JSON.stringify(patients));
}

/**
 * Finds one patient by their id.
 *
 * @param {string} patientId
 * @returns {Object|null} The patient record, or null if not found.
 */
function getPatientById(patientId) {
  return getAllPatients().find((patient) => patient.id === patientId) || null;
}

/**
 * Creates a new patient record, saves it, and returns it.
 * The record starts in the WAITING status.
 *
 * @param {Object} details - What the patient entered on the check-in form:
 *   { name, dob, phone, email, reason, visitType, appointmentTime, smsConsent, pushConsent,
 *     messagingConsent, emailConsent }
 * @returns {Object} The complete new patient record (including its new id).
 */
function addPatient(details) {
  const now = Date.now();

  // Support separate SMS and Push consents, falling back to legacy messagingConsent if present
  const smsConsent = details.smsConsent !== undefined
    ? Boolean(details.smsConsent)
    : Boolean(details.messagingConsent);
  const pushConsent = details.pushConsent !== undefined
    ? Boolean(details.pushConsent)
    : Boolean(details.messagingConsent);

  const newPatient = {
    // Time + a few random letters, so two check-ins in the same
    // millisecond still get different ids.
    id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
    ticketNumber: createTicketNumber(),
    name: details.name,
    dob: details.dob || null,
    phone: details.phone,
    email: details.email ? details.email.trim() : '',
    reason: details.reason,
    visitType: details.visitType,
    appointmentTime: details.visitType === VISIT_TYPE.APPOINTMENT ? details.appointmentTime : null,
    smsConsent: smsConsent,
    pushConsent: pushConsent,
    messagingConsent: smsConsent || pushConsent,
    // Email consent only counts if there is an address to send to.
    emailConsent: Boolean(details.emailConsent && details.email),
    allergies: details.allergies ? details.allergies.trim() : '',
    isUrgent: Boolean(details.isUrgent),
    checkedInAt: now,
    calledAt: null,
    completedAt: null,
    status: PATIENT_STATUS.WAITING,
    careStage: 'waiting-triage',
    careStageEnteredAt: now
  };

  const patients = getAllPatients();
  patients.push(newPatient);
  saveAllPatients(patients);
  recordAuditEvent({ action: 'create', resourceId: newPatient.id });

  return newPatient;
}

/**
 * Changes some fields on one patient and saves the result.
 * Example: updatePatient(id, { status: PATIENT_STATUS.CALLED })
 *
 * @param {string} patientId - Which patient to change.
 * @param {Object} changes - Only the fields you want to change.
 */
function updatePatient(patientId, changes) {
  const existingPatient = getPatientById(patientId);
  const patients = getAllPatients().map((patient) =>
    patient.id === patientId ? { ...patient, ...changes } : patient
  );
  saveAllPatients(patients);
  if (existingPatient) {
    recordAuditEvent({ action: 'update', resourceId: patientId });
  }
}

/**
 * Deletes one patient record completely (used when a patient cancels).
 *
 * @param {string} patientId
 */
function removePatient(patientId) {
  const existed = Boolean(getPatientById(patientId));
  const patients = getAllPatients().filter((patient) => patient.id !== patientId);
  saveAllPatients(patients);
  if (existed) recordAuditEvent({ action: 'delete', resourceId: patientId });
}

/**
 * Deletes every patient whose visit is DONE. Used by the Staff View's
 * "Clear Finished Visits" button.
 */
function removeFinishedPatients() {
  const allPatients = getAllPatients();
  const finishedPatients = allPatients.filter((patient) => patient.status === PATIENT_STATUS.DONE);
  const patients = allPatients.filter((patient) => patient.status !== PATIENT_STATUS.DONE);
  saveAllPatients(patients);
  finishedPatients.forEach((patient) => recordAuditEvent({ action: 'delete', resourceId: patient.id }));
}

/**
 * Scans all patient records to find potential duplicate patients.
 * Duplicates are detected when two records share:
 *   - The same normalized phone number (digits only), OR
 *   - The same normalized full name (case-insensitive, trimmed) AND date of birth, OR
 *   - The same normalized full name.
 *
 * @returns {Array<Object>} List of duplicate pair objects:
 *   [{ patientA: Object, patientB: Object, matchReasons: Array<string> }]
 */
function findPotentialDuplicates() {
  const patients = getAllPatients();
  const duplicatePairs = [];
  const seenPairKeys = new Set();

  for (let i = 0; i < patients.length; i++) {
    for (let j = i + 1; j < patients.length; j++) {
      const p1 = patients[i];
      const p2 = patients[j];

      const matchReasons = [];

      // Cleaned phone numbers (digits only)
      const phone1 = (p1.phone || '').replace(/\D/g, '');
      const phone2 = (p2.phone || '').replace(/\D/g, '');
      const phoneMatch = phone1.length >= 7 && phone1 === phone2;

      // Cleaned names
      const name1 = (p1.name || '').trim().toLowerCase();
      const name2 = (p2.name || '').trim().toLowerCase();
      const nameMatch = name1.length > 0 && name1 === name2;

      // Cleaned date of birth
      const dob1 = (p1.dob || '').trim();
      const dob2 = (p2.dob || '').trim();
      const dobMatch = dob1.length > 0 && dob1 === dob2;

      if (phoneMatch) {
        matchReasons.push('Matching Phone Number');
      }
      if (nameMatch && dobMatch) {
        matchReasons.push('Matching Name & Date of Birth');
      } else if (nameMatch) {
        matchReasons.push('Matching Name');
      } else if (dobMatch && phoneMatch) {
        matchReasons.push('Matching DOB');
      }

      if (matchReasons.length > 0) {
        const pairKey = [p1.id, p2.id].sort().join('::');
        if (!seenPairKeys.has(pairKey)) {
          seenPairKeys.add(pairKey);
          duplicatePairs.push({
            patientA: p1,
            patientB: p2,
            matchReasons: matchReasons
          });
        }
      }
    }
  }

  return duplicatePairs;
}

/**
 * Merges two patient records into one.
 * The primary record is kept and updated; the secondary record is deleted.
 * Any SMS messages, survey responses, or current patient selections referencing
 * the secondary record are redirected to the primary record.
 *
 * @param {string} primaryPatientId - ID of the record to keep.
 * @param {string} secondaryPatientId - ID of the duplicate record to merge in and delete.
 * @returns {Object|null} The updated primary patient record, or null on failure.
 */
function mergePatients(primaryPatientId, secondaryPatientId) {
  if (!primaryPatientId || !secondaryPatientId || primaryPatientId === secondaryPatientId) {
    console.error('Cannot merge: invalid patient IDs provided.');
    return null;
  }

  const primary = getPatientById(primaryPatientId);
  const secondary = getPatientById(secondaryPatientId);

  if (!primary || !secondary) {
    console.error('Cannot merge: one or both patient records do not exist.');
    return null;
  }

  // 1. Combine allergies (avoid duplicates)
  const allergiesSet = new Set();
  const splitAllergies = (str) => (str || '').split(',').map((item) => item.trim()).filter(Boolean);
  splitAllergies(primary.allergies).forEach((a) => allergiesSet.add(a));
  splitAllergies(secondary.allergies).forEach((a) => {
    // Skip placeholder strings like "None" if other real allergies exist
    if (!['none', 'no', 'n/a', 'nkda', 'none known'].includes(a.toLowerCase())) {
      allergiesSet.add(a);
    }
  });
  // If allergies set contains non-none allergies, remove any "None" tokens
  const realAllergies = Array.from(allergiesSet).filter(
    (a) => !['none', 'no', 'n/a', 'nkda', 'none known'].includes(a.toLowerCase())
  );
  const mergedAllergies = realAllergies.length > 0
    ? realAllergies.join(', ')
    : (primary.allergies || secondary.allergies || '');

  // 2. Consolidate communication consents (opt-in if either agreed)
  const mergedSmsConsent = Boolean(primary.smsConsent || secondary.smsConsent || primary.messagingConsent || secondary.messagingConsent);
  const mergedPushConsent = Boolean(primary.pushConsent || secondary.pushConsent || primary.messagingConsent || secondary.messagingConsent);

  // 2b. Consolidate email. Prefer the address the patient agreed to receive
  //     email at, so we never email an address nobody agreed to.
  let emailSource = primary.email ? primary : secondary;
  if (!primary.emailConsent && secondary.emailConsent) {
    emailSource = secondary;
  }
  const mergedEmail = emailSource.email || '';
  const mergedEmailConsent = Boolean(emailSource.emailConsent && emailSource.email);

  // 3. Consolidate urgent flag
  const mergedIsUrgent = Boolean(primary.isUrgent || secondary.isUrgent);

  // 4. Consolidate timestamps (preserve earliest check-in time)
  const mergedCheckedInAt = Math.min(
    primary.checkedInAt || Date.now(),
    secondary.checkedInAt || Date.now()
  );

  // 5. Consolidate appointment details if primary doesn't have an appointment but secondary does
  let mergedVisitType = primary.visitType;
  let mergedAppointmentTime = primary.appointmentTime;
  if (mergedVisitType !== VISIT_TYPE.APPOINTMENT && secondary.visitType === VISIT_TYPE.APPOINTMENT) {
    mergedVisitType = VISIT_TYPE.APPOINTMENT;
    mergedAppointmentTime = secondary.appointmentTime;
  }

  // 6. Consolidate date of birth and phone if primary is missing them
  const mergedDob = primary.dob || secondary.dob || null;
  const mergedPhone = primary.phone || secondary.phone;

  // 7. Consolidate reason for visit (if secondary had different notes, record them)
  let mergedReason = primary.reason;
  if (secondary.reason && secondary.reason !== primary.reason) {
    mergedReason = `${primary.reason} (Also: ${secondary.reason})`;
  }

  // 8. Update the primary patient record
  const updatedPrimary = {
    ...primary,
    phone: mergedPhone,
    dob: mergedDob,
    reason: mergedReason,
    visitType: mergedVisitType,
    appointmentTime: mergedAppointmentTime,
    smsConsent: mergedSmsConsent,
    pushConsent: mergedPushConsent,
    messagingConsent: mergedSmsConsent || mergedPushConsent,
    email: mergedEmail,
    emailConsent: mergedEmailConsent,
    allergies: mergedAllergies,
    isUrgent: mergedIsUrgent,
    checkedInAt: mergedCheckedInAt
  };

  // 9. Update patients array in storage: update primary, remove secondary
  const allPatients = getAllPatients()
    .filter((p) => p.id !== secondaryPatientId)
    .map((p) => (p.id === primaryPatientId ? updatedPrimary : p));
  saveAllPatients(allPatients);
  recordAuditEvent({ action: 'update', resourceId: primaryPatientId });
  recordAuditEvent({ action: 'delete', resourceId: secondaryPatientId });

  // 10. Re-assign SMS messages from secondary patient to primary patient
  const allSms = getAllSmsMessages().map((msg) => {
    if (msg.patientId === secondaryPatientId) {
      return { ...msg, patientId: primaryPatientId };
    }
    return msg;
  });
  localStorage.setItem(STORAGE_KEYS.SMS_MESSAGES, JSON.stringify(allSms));

  // 10b. Re-assign emails from secondary patient to primary patient. The
  //      email log keeps the name and ticket the email was sent with.
  const allEmails = getAllEmailMessages().map((email) => {
    if (email.patientId === secondaryPatientId) {
      return { ...email, patientId: primaryPatientId };
    }
    return email;
  });
  localStorage.setItem(STORAGE_KEYS.EMAIL_MESSAGES, JSON.stringify(allEmails));

  // 11. Re-assign surveys from secondary patient to primary patient
  const allSurveys = getAllSurveys().map((survey) => {
    if (survey.patientId === secondaryPatientId) {
      return { ...survey, patientId: primaryPatientId, patientName: updatedPrimary.name };
    }
    return survey;
  });
  localStorage.setItem(STORAGE_KEYS.SURVEYS, JSON.stringify(allSurveys));

  // Keep patient-to-staff messages with the retained record after a merge.
  const allPatientMessages = getAllPatientMessages().map((message) => {
    if (message.patientId === secondaryPatientId) {
      return {
        ...message,
        patientId: primaryPatientId,
        patientName: updatedPrimary.name,
        ticketNumber: updatedPrimary.ticketNumber
      };
    }
    return message;
  });
  saveAllPatientMessages(allPatientMessages);

  // 12. If the current view was "viewing as" the secondary patient, switch to primary
  if (getCurrentPatientId() === secondaryPatientId) {
    setCurrentPatientId(primaryPatientId);
  }

  return updatedPrimary;
}

/**
 * Makes a ticket number like "T-482" that isn't already in use.
 * (Kept inside this file because only addPatient needs it.)
 *
 * @returns {string}
 */
function createTicketNumber() {
  const usedNumbers = new Set(getAllPatients().map((patient) => patient.ticketNumber));
  let ticketNumber;
  do {
    ticketNumber = `T-${Math.floor(100 + Math.random() * 900)}`;
  } while (usedNumbers.has(ticketNumber) && usedNumbers.size < 900);
  return ticketNumber;
}

/* ---------------------------------------------------------------------------
 * "WHO AM I?" - the patient shown on the My Status view
 * The patient selection acts as a demo session. Its cookie expires after one
 * hour without activity. The localStorage copy keeps the demo working when
 * the page is opened directly from a file:// URL that blocks cookies.
 * ------------------------------------------------------------------------- */

/**
 * Reads a valid session from the cookie, if the browser still has one.
 *
 * @returns {Object|null} The patient id and expiry time, or null if invalid.
 */
function readPatientSessionCookie() {
  const cookiePrefix = `${PATIENT_SESSION_COOKIE_NAME}=`;
  const cookie = document.cookie.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(cookiePrefix));
  if (!cookie) return null;

  const encodedSession = cookie.slice(cookiePrefix.length);
  const separatorIndex = encodedSession.lastIndexOf('|');
  if (separatorIndex < 1) {
    clearPatientSessionCookie();
    return null;
  }

  let patientId;
  try {
    patientId = decodeURIComponent(encodedSession.slice(0, separatorIndex));
  } catch (error) {
    console.error('The saved patient session cookie was unreadable.', error);
    clearPatientSessionCookie();
    return null;
  }

  const expiresAt = Number(encodedSession.slice(separatorIndex + 1));
  if (!patientId || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    clearPatientSessionCookie();
    return null;
  }

  return { patientId, expiresAt };
}

/**
 * Removes the simulated patient-session cookie.
 * @returns {void}
 */
function clearPatientSessionCookie() {
  document.cookie = `${PATIENT_SESSION_COOKIE_NAME}=; Max-Age=0; Path=/; SameSite=Lax`;
}

/**
 * Finds the active patient session in the cookie or file:// fallback storage.
 *
 * @returns {Object|null} The patient id and expiry time, or null if expired.
 */
function getCurrentPatientSession() {
  const cookieSession = readPatientSessionCookie();
  if (cookieSession) return cookieSession;

  const savedSession = localStorage.getItem(STORAGE_KEYS.CURRENT_PATIENT_SESSION);
  if (!savedSession) return null;

  let session;
  try {
    session = JSON.parse(savedSession);
  } catch (error) {
    console.error('The saved patient session was unreadable.', error);
    localStorage.removeItem(STORAGE_KEYS.CURRENT_PATIENT_SESSION);
    return null;
  }

  if (
    !session ||
    typeof session.patientId !== 'string' ||
    !session.patientId ||
    !Number.isFinite(session.expiresAt) ||
    session.expiresAt <= Date.now()
  ) {
    localStorage.removeItem(STORAGE_KEYS.CURRENT_PATIENT_SESSION);
    return null;
  }

  return session;
}

/**
 * Saves or refreshes the demo session and its one-hour inactivity expiry.
 *
 * @param {string} patientId - The patient represented by the session.
 * @returns {void}
 */
function saveCurrentPatientSession(patientId) {
  const expiresAt = Date.now() + PATIENT_SESSION_TIMEOUT_MS;
  const cookieValue = `${encodeURIComponent(patientId)}|${expiresAt}`;

  document.cookie = `${PATIENT_SESSION_COOKIE_NAME}=${cookieValue}; Max-Age=3600; Path=/; SameSite=Lax`;
  localStorage.setItem(STORAGE_KEYS.CURRENT_PATIENT_SESSION, JSON.stringify({ patientId, expiresAt }));
  // Remove the old non-expiring selection so it cannot restore an expired session.
  localStorage.removeItem(STORAGE_KEYS.CURRENT_PATIENT_ID);
}

/**
 * Returns the patient id for an active session, if one exists.
 *
 * @returns {string|null} The id of the patient My Status is showing.
 */
function getCurrentPatientId() {
  const session = getCurrentPatientSession();
  return session ? session.patientId : null;
}

/**
 * Starts a patient session or logs the patient out when passed null.
 *
 * @param {string|null} patientId - Pass null to "log out".
 * @returns {void}
 */
function setCurrentPatientId(patientId) {
  if (patientId) {
    saveCurrentPatientSession(patientId);
  } else {
    clearPatientSessionCookie();
    localStorage.removeItem(STORAGE_KEYS.CURRENT_PATIENT_SESSION);
    localStorage.removeItem(STORAGE_KEYS.CURRENT_PATIENT_ID);
  }
}

/**
 * Extends an active patient session after user activity.
 *
 * @returns {boolean} True if a live session was refreshed.
 */
function refreshCurrentPatientSession() {
  const session = getCurrentPatientSession();
  if (!session) return false;

  saveCurrentPatientSession(session.patientId);
  return true;
}

/* ---------------------------------------------------------------------------
 * THEME PREFERENCE - light mode vs dark mode
 * ------------------------------------------------------------------------- */

/** @returns {string|null} The saved theme choice ("light" or "dark"). */
function getSavedTheme() {
  return localStorage.getItem(STORAGE_KEYS.THEME);
}

/** @param {string} theme - "light" or "dark" */
function saveTheme(theme) {
  localStorage.setItem(STORAGE_KEYS.THEME, theme);
}

/* ---------------------------------------------------------------------------
 * READING AND WRITING SURVEYS
 * ------------------------------------------------------------------------- */

/**
 * Loads all post-visit survey responses from storage.
 *
 * @returns {Array<Object>} A list of survey response objects.
 */
function getAllSurveys() {
  const savedText = localStorage.getItem(STORAGE_KEYS.SURVEYS);
  if (!savedText) return [];

  try {
    return JSON.parse(savedText);
  } catch (error) {
    console.error('Saved survey data was unreadable, starting fresh.', error);
    return [];
  }
}

/**
 * Saves a new post-visit survey response.
 *
 * @param {Object} details - { patientId, patientName, rating, comments }
 * @returns {Object} The complete created survey record.
 */
function addSurvey(details) {
  const now = Date.now();

  const newSurvey = {
    id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
    patientId: details.patientId || null,
    patientName: details.patientName || 'Anonymous',
    rating: Number(details.rating),
    comments: details.comments || '',
    createdAt: now
  };

  const surveys = getAllSurveys();
  surveys.push(newSurvey);
  localStorage.setItem(STORAGE_KEYS.SURVEYS, JSON.stringify(surveys));
  recordAuditEvent({ action: 'create', resourceType: 'survey', resourceId: newSurvey.patientId });

  return newSurvey;
}

/**
 * Saves the full list of survey responses, replacing what was there.
 * Most code should use addSurvey instead. (js/sample-data.js uses this to
 * save surveys with dates in the past, for the satisfaction trend report.)
 *
 * @param {Array<Object>} surveys - The complete list to save.
 */
function saveAllSurveys(surveys) {
  localStorage.setItem(STORAGE_KEYS.SURVEYS, JSON.stringify(surveys));
}

/* ---------------------------------------------------------------------------
 * PATIENT MESSAGES TO FRONT-DESK STAFF
 * This demo saves messages in this browser so the patient and staff views can
 * show them on the same device. A real app would send them to a secure service.
 * Each message stores its patient ID, displayed name and ticket, message text,
 * and sent time. The message text is never copied into the audit log.
 * ------------------------------------------------------------------------- */

/**
 * Loads every patient message from browser storage in saved order.
 *
 * @returns {Array<Object>} Saved patient messages, or an empty list.
 */
function getAllPatientMessages() {
  const savedText = localStorage.getItem(STORAGE_KEYS.PATIENT_MESSAGES);
  if (!savedText) return [];

  try {
    const messages = JSON.parse(savedText);
    return Array.isArray(messages) ? messages : [];
  } catch (error) {
    console.error('Saved patient messages were unreadable, starting fresh.', error);
    return [];
  }
}

/**
 * Saves the full patient-message list, replacing what was there.
 *
 * @param {Array<Object>} messages - The complete list of saved messages.
 * @returns {void} Saves the list in browser storage.
 */
function saveAllPatientMessages(messages) {
  localStorage.setItem(STORAGE_KEYS.PATIENT_MESSAGES, JSON.stringify(messages));
}

/**
 * Adds one message from a patient to the front-desk inbox.
 *
 * @param {Object} details - { patientId, patientName, ticketNumber, text }.
 * @returns {Object|null} The saved message, or null when the patient or text is missing.
 */
function addPatientMessage(details) {
  const messageText = String(details.text || '').trim();
  if (!details.patientId || !messageText) return null;

  const now = Date.now();

  const message = {
    id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
    patientId: details.patientId,
    patientName: details.patientName,
    ticketNumber: details.ticketNumber,
    text: messageText,
    createdAt: now
  };

  const messages = getAllPatientMessages();
  messages.push(message);
  saveAllPatientMessages(messages);
  recordAuditEvent({ action: 'create', resourceType: 'patient-message', resourceId: message.patientId });
  return message;
}

/* ---------------------------------------------------------------------------
 * ROLE-BASED ACCESS CONTROL (RBAC) & PERMISSIONS
 * ------------------------------------------------------------------------- */

/**
 * Gets the active demo role for this tab. Patient and staff tabs can stay open
 * at the same time while sharing queue data.
 *
 * @returns {string} The active role string.
 */
function getCurrentRole() {
  return currentRole;
}

/**
 * Sets and records a change to this tab's active demo role.
 *
 * @param {string} role - The role string from USER_ROLES.
 */
function setCurrentRole(role) {
  if (role !== currentRole && Object.values(USER_ROLES).includes(role)) {
    currentRole = role;
    recordAuditEvent({ action: 'permission change', resourceType: 'role', resourceId: role });
  }
}

/**
 * Loads the current matrix of permissions for all roles.
 * Falls back to DEFAULT_ROLE_PERMISSIONS if none saved or invalid.
 *
 * @returns {Object} Object mapping role keys to permission objects.
 */
function getRolePermissions() {
  const savedText = localStorage.getItem(STORAGE_KEYS.ROLE_PERMISSIONS);
  if (!savedText) return DEFAULT_ROLE_PERMISSIONS;

  try {
    const parsed = JSON.parse(savedText);
    // Ensure all roles and expected permissions are present by merging defaults
    const permissions = {};
    Object.values(USER_ROLES).forEach((role) => {
      permissions[role] = {
        ...DEFAULT_ROLE_PERMISSIONS[role],
        ...(parsed[role] || {})
      };
    });
    return permissions;
  } catch (error) {
    console.error('Saved role permissions were unreadable, using defaults.', error);
    return DEFAULT_ROLE_PERMISSIONS;
  }
}

/**
 * Saves the full role permissions matrix to localStorage.
 *
 * @param {Object} permissionsMatrix - Matrix mapping roles to permission flags.
 */
function saveRolePermissions(permissionsMatrix) {
  localStorage.setItem(STORAGE_KEYS.ROLE_PERMISSIONS, JSON.stringify(permissionsMatrix));
}

/**
 * Updates a single permission flag for a specific role and saves to storage.
 *
 * @param {string} role - Which role to modify.
 * @param {string} permissionKey - e.g. "canManageQueue" or "canViewAdmin".
 * @param {boolean} value - Whether permission is granted.
 */
function updateRolePermission(role, permissionKey, value) {
  const permissions = getRolePermissions();
  if (permissions[role] && permissionKey in DEFAULT_ROLE_PERMISSIONS[USER_ROLES.ADMIN]) {
    permissions[role][permissionKey] = Boolean(value);
    saveRolePermissions(permissions);
    recordAuditEvent({ action: 'permission change', resourceType: 'role', resourceId: role });
  }
}

/**
 * Checks if the current active user role has a specific permission.
 *
 * @param {string} permissionKey - The permission flag name to check.
 * @returns {boolean} True if current role has permission, false otherwise.
 */
function hasPermission(permissionKey) {
  const role = getCurrentRole();
  const permissionsMatrix = getRolePermissions();
  const rolePerms = permissionsMatrix[role] || DEFAULT_ROLE_PERMISSIONS[role];
  return Boolean(rolePerms && rolePerms[permissionKey]);
}

/* ---------------------------------------------------------------------------
 * "IT'S YOUR TURN" ALERTS - the pretend push notification on My Status
 * Remembers which patients have already closed their alert, so it doesn't
 * pop up again after a page refresh or in a second browser tab.
 * ------------------------------------------------------------------------- */

/**
 * Checks whether a patient has already closed their "It's your turn" alert.
 *
 * @param {string} patientId
 * @returns {boolean} True if they already dismissed it.
 */
function hasDismissedTurnAlert(patientId) {
  return getDismissedTurnAlertIds().includes(patientId);
}

/**
 * Remembers that a patient closed their "It's your turn" alert.
 *
 * @param {string} patientId
 */
function dismissTurnAlert(patientId) {
  const dismissedIds = getDismissedTurnAlertIds();
  if (dismissedIds.includes(patientId)) return; // already saved, nothing to do

  dismissedIds.push(patientId);
  localStorage.setItem(STORAGE_KEYS.DISMISSED_TURN_ALERTS, JSON.stringify(dismissedIds));
}

/**
 * Loads the list of patient ids whose alert has been dismissed.
 * (Other files should use the two functions above instead.)
 *
 * @returns {Array<string>} Patient ids. Empty list if none.
 */
function getDismissedTurnAlertIds() {
  const savedText = localStorage.getItem(STORAGE_KEYS.DISMISSED_TURN_ALERTS);
  if (!savedText) return [];

  try {
    return JSON.parse(savedText);
  } catch (error) {
    console.error('Saved turn-alert data was unreadable, starting fresh.', error);
    return [];
  }
}

/* ---------------------------------------------------------------------------
 * SIMULATED SMS TEXT MESSAGES - "Your turn is coming up!"
 * The texts the clinic has "sent" to patients. This demo can't send real
 * texts, so js/sms-alerts.js saves them here instead and the My Status view
 * shows them. Each saved text looks like this:
 *
 *   {
 *     id:        "1695400000000-ab12"    // unique id, never shown to users
 *     patientId: "1695300000000-cd34"    // which patient it was sent to
 *     phone:     "(555) 123-4567"        // the number it "went" to
 *     alertType: "turn-approaching"      // one of SMS_ALERT_TYPE in js/sms-alerts.js
 *     text:      "PulseCheck: Your turn is coming up! ..."
 *     sentAt:    1695400600000           // Date.now() when it was "sent"
 *   }
 * ------------------------------------------------------------------------- */

/**
 * Loads every saved text message, oldest first.
 *
 * @returns {Array<Object>} Text message records. Empty list if none.
 */
function getAllSmsMessages() {
  const savedText = localStorage.getItem(STORAGE_KEYS.SMS_MESSAGES);
  if (!savedText) return [];

  try {
    return JSON.parse(savedText);
  } catch (error) {
    console.error('Saved text message data was unreadable, starting fresh.', error);
    return [];
  }
}

/**
 * Loads the texts sent to one patient, oldest first (the order a phone
 * shows them in).
 *
 * @param {string} patientId
 * @returns {Array<Object>} That patient's text message records.
 */
function getSmsMessagesForPatient(patientId) {
  return getAllSmsMessages().filter((message) => message.patientId === patientId);
}

/**
 * Checks whether a patient has already been sent a certain kind of text,
 * so the same text is never sent twice.
 *
 * @param {string} patientId
 * @param {string} alertType - One of SMS_ALERT_TYPE in js/sms-alerts.js.
 * @returns {boolean} True if that text was already sent.
 */
function hasSentSmsMessage(patientId, alertType) {
  return getSmsMessagesForPatient(patientId).some((message) => message.alertType === alertType);
}

/**
 * Saves a new text message and returns it.
 *
 * @param {Object} details - { patientId, phone, alertType, text }
 * @returns {Object} The complete saved text message record.
 */
function addSmsMessage(details) {
  const now = Date.now();

  const newMessage = {
    id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
    patientId: details.patientId,
    phone: details.phone,
    alertType: details.alertType,
    text: details.text,
    sentAt: now
  };

  const messages = getAllSmsMessages();
  messages.push(newMessage);
  localStorage.setItem(STORAGE_KEYS.SMS_MESSAGES, JSON.stringify(messages));

  return newMessage;
}

/* ---------------------------------------------------------------------------
 * SIMULATED EMAILS - "Your check-in is confirmed"
 * The emails the clinic has "sent" to patients. This demo can't send real
 * email, so js/email-alerts.js saves them here instead. The check-in
 * confirmation screen says an email was sent, and the Staff View lists every
 * email in its Email Log. Each saved email looks like this:
 *
 *   {
 *     id:           "1695400000000-ab12"    // unique id, never shown to users
 *     patientId:    "1695300000000-cd34"    // which patient it was sent to
 *     patientName:  "Jane Doe"              // shown only in the staff Email Log
 *     ticketNumber: "T-123"                 // the patient's ticket when it was sent
 *     to:           "jane@example.com"      // the address it "went" to
 *     emailType:    "check-in-confirmation" // one of EMAIL_TYPE in js/email-alerts.js
 *     subject:      "PulseCheck check-in confirmed - Ticket T-123"
 *     body:         "Hello, ..."            // plain text, line breaks included
 *     sentAt:       1695400600000           // Date.now() when it was "sent"
 *   }
 * ------------------------------------------------------------------------- */

/**
 * Loads every saved email, oldest first.
 *
 * @returns {Array<Object>} Email records. Empty list if none.
 */
function getAllEmailMessages() {
  const savedText = localStorage.getItem(STORAGE_KEYS.EMAIL_MESSAGES);
  if (!savedText) return [];

  try {
    const emails = JSON.parse(savedText);
    return Array.isArray(emails) ? emails : [];
  } catch (error) {
    console.error('Saved email data was unreadable, starting fresh.', error);
    return [];
  }
}

/**
 * Loads the emails sent to one patient, oldest first.
 *
 * @param {string} patientId
 * @returns {Array<Object>} That patient's email records.
 */
function getEmailMessagesForPatient(patientId) {
  return getAllEmailMessages().filter((email) => email.patientId === patientId);
}

/**
 * Checks whether a patient has already been sent a certain kind of email,
 * so the same email is never sent twice.
 *
 * @param {string} patientId
 * @param {string} emailType - One of EMAIL_TYPE in js/email-alerts.js.
 * @returns {boolean} True if that email was already sent.
 */
function hasSentEmailMessage(patientId, emailType) {
  return getEmailMessagesForPatient(patientId).some((email) => email.emailType === emailType);
}

/**
 * Saves a new email and returns it.
 *
 * @param {Object} details - { patientId, patientName, ticketNumber, to, emailType, subject, body }
 * @returns {Object} The complete saved email record.
 */
function addEmailMessage(details) {
  const now = Date.now();

  const newEmail = {
    id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
    patientId: details.patientId,
    patientName: details.patientName,
    ticketNumber: details.ticketNumber,
    to: details.to,
    emailType: details.emailType,
    subject: details.subject,
    body: details.body,
    sentAt: now
  };

  const emails = getAllEmailMessages();
  emails.push(newEmail);
  localStorage.setItem(STORAGE_KEYS.EMAIL_MESSAGES, JSON.stringify(emails));

  return newEmail;
}

/**
 * Saves the full list of emails, replacing what was there.
 * Most code should use addEmailMessage instead. (js/sample-data.js uses this
 * to save emails that were "sent" in the past, at each patient's check-in.)
 *
 * @param {Array<Object>} emails - The complete list to save.
 */
function saveAllEmailMessages(emails) {
  localStorage.setItem(STORAGE_KEYS.EMAIL_MESSAGES, JSON.stringify(emails));
}

/* ---------------------------------------------------------------------------
 * RESET
 * ------------------------------------------------------------------------- */

/**
 * Wipes every piece of PulseCheck data from this browser.
 * One thing is kept: the note that sample data was already loaded. That way
 * "Reset All Demo Data" in the Staff View leaves the app empty even after a
 * page reload, instead of the sample data coming back by itself.
 */
function clearAllData() {
  Object.values(STORAGE_KEYS)
    .filter((key) => key !== STORAGE_KEYS.SAMPLE_DATA_LOADED)
    .forEach((key) => localStorage.removeItem(key));
  clearPatientSessionCookie();
}

/* ---- SAMPLE DATA: "has this browser been given the sample data yet?" ----
 * Used by js/sample-data.js so the sample data only loads on the very first
 * visit, never on top of data someone has entered. */

/**
 * Checks whether sample data has already been loaded in this browser.
 *
 * @returns {boolean} True after the first visit.
 */
function hasLoadedSampleData() {
  return localStorage.getItem(STORAGE_KEYS.SAMPLE_DATA_LOADED) === 'true';
}

/**
 * Remembers that this browser has had its first visit, so the sample data
 * isn't loaded again on the next page load.
 */
function markSampleDataLoaded() {
  localStorage.setItem(STORAGE_KEYS.SAMPLE_DATA_LOADED, 'true');
}

/* ---- LOW-VISION DISPLAY PREFERENCE ---- */

/**
 * Reads the display preference, defaulting to the standard display.
 * @returns {boolean} Whether low-vision mode was saved as enabled.
 */
function getSavedLowVisionMode() {
  try {
    return localStorage.getItem(STORAGE_KEYS.LOW_VISION) === 'true';
  } catch (error) {
    // The display toggle still works when the browser blocks saved preferences.
    return false;
  }
}

/**
 * Remembers the display preference without changing any patient records.
 * @param {boolean} enabled - Whether low-vision mode should stay enabled.
 * @returns {void}
 */
function saveLowVisionMode(enabled) {
  try {
    localStorage.setItem(STORAGE_KEYS.LOW_VISION, String(enabled));
  } catch (error) {
    // Keep the selected display usable even if browser storage is unavailable.
  }
}
