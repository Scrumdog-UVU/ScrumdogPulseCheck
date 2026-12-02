/*
 * =============================================================================
 * js/sample-data.js - made-up demo data, loaded the first time the app opens.
 * =============================================================================
 * So every feature can be shown without typing anything in, the first time
 * PulseCheck opens in a browser it fills itself with generic sample data:
 *
 *   - a busy clinic queue right now: waiting, called-in, and urgent patients,
 *     walk-ins and appointments, flagged allergies, and SMS / push opt-ins
 *   - one accidental duplicate check-in, to demo "Merge Duplicate Records"
 *   - patients at different Care Board stages, some over their time target
 *   - finished visits and a no-show from today, plus finished visits from
 *     past weeks, for Today's Key Metrics and the Wait-Time Reports
 *   - survey responses from the past year, for the Survey view and the
 *     Patient Satisfaction Trend report
 *   - messages from patients to the front desk
 *   - check-in confirmation emails for the patients who agreed to email, for
 *     the Staff View's Email Log (and one patient who gave an address but
 *     didn't agree, so got no email)
 *   - a patient already "logged in", so My Status works straight away
 *     (Emily Chen: second in the appointment line, with a text waiting)
 *
 * Text messages (SMS), "It's your turn" alerts, and the audit log are NOT
 * stored here. The app creates those by itself from the patients below.
 *
 * All names, phone numbers, and email addresses are made up. Phone numbers
 * ending in 555-01xx are reserved for fiction, and "example.com" addresses
 * can never reach a real inbox.
 *
 * Times are worked out from "now" each time the data loads, so the sample
 * always looks like today's clinic.
 *
 * WHEN IT LOADS
 *   - loadSampleDataOnFirstVisit(): called by js/app.js on page load. It
 *     only does anything on a browser's very first visit, and never if that
 *     browser already has patients saved.
 *   - resetToSampleData(): the "Reset to sample data" link in the page
 *     footer. Clears everything and loads a fresh copy.
 *
 * ADDING A FEATURE? If it needs saved data to show off, add an example here.
 *
 * This file saves through js/storage.js and never changes the page itself.
 *   Loaded: just before js/app.js (see the <script> tags in index.html).
 */

/* ---------------------------------------------------------------------------
 * SETTINGS
 * ------------------------------------------------------------------------- */

/** The sample patient who is "logged in" on My Status after loading. */
const SAMPLE_LOGGED_IN_PATIENT_ID = 'sample-emily';

/** Milliseconds in one minute and one day (saved times are in milliseconds). */
const ONE_MINUTE_MS = 60 * 1000;
const ONE_DAY_MS = 24 * 60 * ONE_MINUTE_MS;

/* ---------------------------------------------------------------------------
 * LOADING AND RESETTING
 * ------------------------------------------------------------------------- */

/**
 * Loads the sample data, but only on this browser's first visit. Someone
 * who already has patients saved keeps their own data untouched.
 * Called once by js/app.js when the page loads.
 */
function loadSampleDataOnFirstVisit() {
  if (hasLoadedSampleData()) return; // not the first visit

  if (getAllPatients().length === 0) {
    loadSampleData();
  }
  markSampleDataLoaded();
}

/**
 * Clears ALL saved data and loads a fresh copy of the sample data.
 * The light/dark and low-vision display choices are kept, because they're
 * preferences, not data. Used by the footer's "Reset to sample data" link.
 */
function resetToSampleData() {
  const savedTheme = getSavedTheme();
  const lowVisionWasOn = getSavedLowVisionMode();

  clearAllData();

  if (savedTheme) saveTheme(savedTheme);
  if (lowVisionWasOn) saveLowVisionMode(true);

  loadSampleData();
  markSampleDataLoaded();
}

/**
 * Saves every kind of sample data and "logs in" the sample patient.
 * Replaces whatever patients, surveys, messages, and emails were saved before.
 */
function loadSampleData() {
  const now = Date.now();
  const patients = buildSamplePatients(now);

  saveAllPatients(patients);
  // Emails mention each patient's place in line, so they're written AFTER
  // the patients are saved (that's where the line is worked out from).
  saveAllEmailMessages(buildSampleEmails(patients));
  saveAllSurveys(buildSampleSurveys(now, patients));
  saveAllPatientMessages(buildSamplePatientMessages(now, patients));

  setCurrentPatientId(SAMPLE_LOGGED_IN_PATIENT_ID);
}

/* ---------------------------------------------------------------------------
 * SAMPLE PATIENTS
 * ------------------------------------------------------------------------- */

/**
 * Builds the full list of sample patients.
 *
 * @param {number} now - Date.now() when the data is being loaded.
 * @returns {Array<Object>} Patient records (same shape as addPatient makes).
 */
function buildSamplePatients(now) {
  // e.g. minutesAgo(12) = the time 12 minutes ago.
  const minutesAgo = (minutes) => now - minutes * ONE_MINUTE_MS;

  // ---- Walk-ins in line right now ----------------------------------------
  // Line order: Sam (urgent, so first), then Noah, Jordan, Maria, Maria
  // again (duplicate), Alex, in check-in order.
  const walkIns = [
    makeSamplePatient({
      id: 'sample-sam', ticketNumber: 'T-112', name: 'Sam Carter', dob: '1979-11-02',
      phone: '(555) 555-0112', reason: 'Urgent Care / Acute Illness', allergies: 'Penicillin',
      isUrgent: true, // flagged by staff, so he skips to the front of the line
      checkedInAt: minutesAgo(12),
      careStage: 'waiting-triage', careStageEnteredAt: minutesAgo(10)
    }),
    makeSamplePatient({
      id: 'sample-noah', ticketNumber: 'T-108', name: 'Noah Brooks', dob: '1992-07-19',
      phone: '(555) 555-0108', reason: 'Urgent Care / Acute Illness', allergies: 'None',
      status: PATIENT_STATUS.CALLED,
      checkedInAt: minutesAgo(70), calledAt: minutesAgo(45),
      careStage: 'waiting-results', careStageEnteredAt: minutesAgo(30)
    }),
    makeSamplePatient({
      id: 'sample-jordan', ticketNumber: 'T-109', name: 'Jordan Lee', dob: '2001-01-23',
      phone: '(555) 555-0109', reason: 'Follow-up Visit', allergies: 'None',
      email: 'jordan.lee@example.com', emailConsent: true,
      smsConsent: true, pushConsent: true, // gets "It's your turn" as a text and a push alert
      status: PATIENT_STATUS.CALLED,
      checkedInAt: minutesAgo(55), calledAt: minutesAgo(3),
      careStage: 'in-triage', careStageEnteredAt: minutesAgo(3)
    }),
    makeSamplePatient({
      id: 'sample-maria', ticketNumber: 'T-104', name: 'Maria Lopez', dob: '1988-03-12',
      phone: '(555) 555-0104', reason: 'General Consultation', allergies: 'None',
      email: 'maria.lopez@example.com', emailConsent: true,
      smsConsent: true, pushConsent: true,
      // Waiting 40+ minutes: shows the "long wait" warning on the Dashboard
      // and an overdue time badge on the Care Board.
      checkedInAt: minutesAgo(42),
      careStage: 'waiting-triage', careStageEnteredAt: minutesAgo(40)
    }),
    // The SAME person checked in twice by mistake (same phone number, name
    // misspelled). The Staff View flags this for "Merge Duplicate Records".
    makeSamplePatient({
      id: 'sample-maria-duplicate', ticketNumber: 'T-105', name: 'Maria Lopes', dob: '1988-03-12',
      phone: '(555) 555-0104', reason: 'General Consultation',
      checkedInAt: minutesAgo(38),
      careStage: 'checked-in', careStageEnteredAt: minutesAgo(38)
    }),
    makeSamplePatient({
      id: 'sample-alex', ticketNumber: 'T-121', name: 'Alex Kim', dob: '1995-09-30',
      phone: '(555) 555-0121', reason: 'Routine Checkup', allergies: 'Latex',
      checkedInAt: minutesAgo(4),
      careStage: 'checked-in', careStageEnteredAt: minutesAgo(4)
    })
  ];

  // ---- Appointments in line right now ------------------------------------
  // Line order: Grace (earliest time, already called), Emily, David.
  const appointments = [
    makeSamplePatient({
      id: 'sample-grace', ticketNumber: 'T-127', name: 'Grace Wilson', dob: '1964-05-08',
      phone: '(555) 555-0127', reason: 'General Consultation', allergies: 'None',
      visitType: VISIT_TYPE.APPOINTMENT, appointmentTime: sampleClockTime(now, -20),
      pushConsent: true,
      status: PATIENT_STATUS.CALLED,
      checkedInAt: minutesAgo(35), calledAt: minutesAgo(18),
      careStage: 'with-provider', careStageEnteredAt: minutesAgo(15)
    }),
    // The "logged in" patient (see SAMPLE_LOGGED_IN_PATIENT_ID). Second in
    // line, so she has already been texted "Your turn is coming up!", and as
    // a waiting appointment she can try "Reschedule Appointment".
    makeSamplePatient({
      id: 'sample-emily', ticketNumber: 'T-131', name: 'Emily Chen', dob: '1990-05-15',
      phone: '(555) 555-0131', reason: 'Routine Checkup', allergies: 'None',
      visitType: VISIT_TYPE.APPOINTMENT, appointmentTime: sampleClockTime(now, 10),
      email: 'emily.chen@example.com', emailConsent: true, // My Status shows her email was sent
      smsConsent: true, pushConsent: true,
      checkedInAt: minutesAgo(15),
      careStage: 'waiting-triage', careStageEnteredAt: minutesAgo(12)
    }),
    makeSamplePatient({
      id: 'sample-david', ticketNumber: 'T-136', name: 'David Nguyen', dob: '1957-12-01',
      phone: '(555) 555-0136', reason: 'Follow-up Visit', allergies: 'Sulfa drugs',
      visitType: VISIT_TYPE.APPOINTMENT, appointmentTime: sampleClockTime(now, 40),
      // Typed an email address but did NOT tick the email agreement box,
      // so he was never emailed.
      email: 'david.nguyen@example.com', emailConsent: false,
      checkedInAt: minutesAgo(5),
      careStage: 'checked-in', careStageEnteredAt: minutesAgo(5)
    })
  ];

  // ---- Earlier today: a no-show and three finished visits ----------------
  const earlierToday = [
    makeSamplePatient({
      id: 'sample-chris', ticketNumber: 'T-102', name: 'Chris Martin', dob: '1985-06-27',
      phone: '(555) 555-0102', reason: 'Routine Checkup',
      status: PATIENT_STATUS.NO_SHOW, // called in, but never came to the desk
      checkedInAt: minutesAgo(130), calledAt: minutesAgo(100)
    }),
    makeSampleFinishedVisit({
      id: 'sample-hannah', ticketNumber: 'T-101', name: 'Hannah Scott', dob: '1972-02-14',
      phone: '(555) 555-0101', reason: 'Routine Checkup', allergies: 'None',
      visitType: VISIT_TYPE.APPOINTMENT, smsConsent: true,
      email: 'hannah.scott@example.com', emailConsent: true,
      checkedInAt: minutesAgo(180), minutesWaited: 9, visitMinutes: 25
    }),
    makeSampleFinishedVisit({
      id: 'sample-luis', ticketNumber: 'T-103', name: 'Luis Garcia', dob: '1999-10-10',
      phone: '(555) 555-0103', reason: 'Vaccination / Lab Work', allergies: 'Eggs',
      checkedInAt: minutesAgo(150), minutesWaited: 28, visitMinutes: 15
    }),
    makeSampleFinishedVisit({
      id: 'sample-ava', ticketNumber: 'T-106', name: 'Ava Thompson', dob: '2010-04-03',
      phone: '(555) 555-0106', reason: 'Urgent Care / Acute Illness', allergies: 'None',
      pushConsent: true,
      checkedInAt: minutesAgo(120), minutesWaited: 35, visitMinutes: 30
    })
  ];

  // ---- Finished visits from earlier days ---------------------------------
  // A spread of days, times of day, and wait lengths, so the Wait-Time
  // Reports have something to show for "Last 7 Days" and "All Time", including
  // a few long waits. Visits with an email address agreed to email updates.
  const pastVisits = [
    { name: 'Ethan Wright',   dob: '1983-08-21', daysAgo: 1,  time: '08:15', visitType: VISIT_TYPE.WALK_IN,     minutesWaited: 12, reason: 'Routine Checkup', email: 'ethan.wright@example.com' },
    { name: 'Sophia Rivera',  dob: '1976-03-04', daysAgo: 1,  time: '10:40', visitType: VISIT_TYPE.APPOINTMENT, minutesWaited: 6,  reason: 'Follow-up Visit', email: 'sophia.rivera@example.com' },
    { name: 'Mason Hall',     dob: '2004-12-12', daysAgo: 1,  time: '13:05', visitType: VISIT_TYPE.WALK_IN,     minutesWaited: 34, reason: 'Urgent Care / Acute Illness' },
    { name: 'Isabella Young', dob: '1968-06-30', daysAgo: 2,  time: '09:20', visitType: VISIT_TYPE.WALK_IN,     minutesWaited: 18, reason: 'General Consultation' },
    { name: 'Lucas Allen',    dob: '1991-02-17', daysAgo: 2,  time: '11:50', visitType: VISIT_TYPE.APPOINTMENT, minutesWaited: 9,  reason: 'Vaccination / Lab Work' },
    { name: 'Mia King',       dob: '1987-09-09', daysAgo: 3,  time: '14:10', visitType: VISIT_TYPE.WALK_IN,     minutesWaited: 41, reason: 'Urgent Care / Acute Illness' },
    { name: 'Henry Adams',    dob: '1950-01-28', daysAgo: 4,  time: '16:30', visitType: VISIT_TYPE.WALK_IN,     minutesWaited: 22, reason: 'General Consultation' },
    { name: 'Chloe Baker',    dob: '1998-11-11', daysAgo: 5,  time: '08:45', visitType: VISIT_TYPE.APPOINTMENT, minutesWaited: 4,  reason: 'Routine Checkup' },
    { name: 'Daniel Green',   dob: '1974-05-19', daysAgo: 6,  time: '12:00', visitType: VISIT_TYPE.WALK_IN,     minutesWaited: 27, reason: 'Follow-up Visit' },
    { name: 'Zoe Turner',     dob: '2007-07-07', daysAgo: 12, time: '15:20', visitType: VISIT_TYPE.WALK_IN,     minutesWaited: 16, reason: 'General Consultation' },
    { name: 'Ryan Cooper',    dob: '1981-10-25', daysAgo: 20, time: '10:05', visitType: VISIT_TYPE.APPOINTMENT, minutesWaited: 8,  reason: 'Routine Checkup' },
    { name: 'Lily Morgan',    dob: '1993-04-14', daysAgo: 35, time: '17:10', visitType: VISIT_TYPE.WALK_IN,     minutesWaited: 38, reason: 'Urgent Care / Acute Illness' }
  ].map((visit, index) => makeSampleFinishedVisit({
    // ids like "sample-past-1", tickets T-140, T-141, ..., phones 555-0140, ...
    id: `sample-past-${index + 1}`,
    ticketNumber: `T-${140 + index}`,
    phone: `(555) 555-01${40 + index}`,
    name: visit.name,
    dob: visit.dob,
    reason: visit.reason,
    email: visit.email,
    emailConsent: Boolean(visit.email),
    allergies: 'None',
    visitType: visit.visitType,
    checkedInAt: sampleTimeOnDay(now, visit.daysAgo, visit.time),
    minutesWaited: visit.minutesWaited,
    visitMinutes: 25
  }));

  return [...walkIns, ...appointments, ...earlierToday, ...pastVisits];
}

/**
 * Fills in a full patient record from just the details that matter for the
 * demo. Anything not given gets the same default addPatient() would use.
 *
 * @param {Object} details - Some or all of the patient record fields.
 * @returns {Object} A complete patient record.
 */
function makeSamplePatient(details) {
  const smsConsent = Boolean(details.smsConsent);
  const pushConsent = Boolean(details.pushConsent);

  return {
    id: details.id,
    ticketNumber: details.ticketNumber,
    name: details.name,
    dob: details.dob,
    phone: details.phone,
    email: details.email || '',
    reason: details.reason,
    visitType: details.visitType || VISIT_TYPE.WALK_IN,
    appointmentTime: details.appointmentTime || null,
    smsConsent: smsConsent,
    pushConsent: pushConsent,
    messagingConsent: smsConsent || pushConsent,
    // Same rule as addPatient: email consent only counts with an address.
    emailConsent: Boolean(details.emailConsent && details.email),
    allergies: details.allergies || '',
    isUrgent: Boolean(details.isUrgent),
    checkedInAt: details.checkedInAt,
    calledAt: details.calledAt || null,
    completedAt: details.completedAt || null,
    status: details.status || PATIENT_STATUS.WAITING,
    careStage: details.careStage || null,
    careStageEnteredAt: details.careStageEnteredAt || null
  };
}

/**
 * Makes a patient whose visit is finished (status DONE), working out when
 * they were called in and when they left.
 *
 * @param {Object} details - Patient details, plus:
 *   minutesWaited - minutes from check-in until staff called them in
 *   visitMinutes  - minutes from being called in until the visit was done
 * @returns {Object} A complete patient record.
 */
function makeSampleFinishedVisit(details) {
  const calledAt = details.checkedInAt + details.minutesWaited * ONE_MINUTE_MS;
  const completedAt = calledAt + details.visitMinutes * ONE_MINUTE_MS;

  // Appointment patients had an appointment about 10 minutes after arriving.
  const appointmentTime = details.visitType === VISIT_TYPE.APPOINTMENT
    ? formatSampleClockTime(new Date(details.checkedInAt + 10 * ONE_MINUTE_MS))
    : null;

  return makeSamplePatient({
    ...details,
    appointmentTime: appointmentTime,
    status: PATIENT_STATUS.DONE,
    calledAt: calledAt,
    completedAt: completedAt,
    careStage: 'discharged',
    careStageEnteredAt: completedAt
  });
}

/* ---------------------------------------------------------------------------
 * SAMPLE EMAILS, SURVEYS, AND PATIENT MESSAGES
 * ------------------------------------------------------------------------- */

/**
 * Builds the check-in confirmation email each patient who agreed to email
 * would have been sent, dated at the moment they checked in. Uses the same
 * wording as a real check-in (js/email-alerts.js).
 * Call this only AFTER the patients are saved: the emails mention each
 * patient's place in line, which is worked out from the saved patients.
 *
 * @param {Array<Object>} patients - The sample patients.
 * @returns {Array<Object>} Email records (same shape as addEmailMessage makes).
 */
function buildSampleEmails(patients) {
  return patients
    .filter(patientHasEmailConsent) // nobody is emailed without agreeing
    .map((patient, index) => ({
      id: `sample-email-${index + 1}`,
      patientId: patient.id,
      patientName: patient.name,
      ticketNumber: patient.ticketNumber,
      to: patient.email,
      emailType: EMAIL_TYPE.CHECK_IN_CONFIRMATION,
      subject: buildCheckInConfirmationSubject(patient),
      body: buildCheckInConfirmationBody(patient),
      sentAt: patient.checkedInAt // sent the moment they checked in
    }));
}

/**
 * Builds sample survey responses. Older ratings are lower and recent ones
 * higher, so the Patient Satisfaction Trend report shows an improving trend.
 *
 * @param {number} now - Date.now() when the data is being loaded.
 * @param {Array<Object>} patients - The sample patients (to look up names).
 * @returns {Array<Object>} Survey records (same shape as addSurvey makes).
 */
function buildSampleSurveys(now, patients) {
  // patientId: null means the survey was sent anonymously.
  const surveys = [
    { daysAgo: 0,   rating: 5, patientId: 'sample-hannah', comments: 'In and out in under an hour. Getting a text when it was my turn was really handy.' },
    { daysAgo: 0,   rating: 4, patientId: 'sample-luis',   comments: 'Quick vaccination. The wait estimate was pretty accurate.' },
    { daysAgo: 1,   rating: 5, patientId: 'sample-past-1', comments: 'Checked in from home and arrived right on time. Great system!' },
    { daysAgo: 1,   rating: 4, patientId: 'sample-past-2', comments: '' },
    { daysAgo: 1,   rating: 3, patientId: 'sample-past-3', comments: 'The wait was longer than the estimate, but the staff were kind.' },
    { daysAgo: 2,   rating: 5, patientId: 'sample-past-4', comments: 'Friendly front desk and a clean waiting room.' },
    { daysAgo: 3,   rating: 4, patientId: 'sample-past-6', comments: 'Busy afternoon, but I always knew where I was in line.' },
    { daysAgo: 4,   rating: 5, patientId: 'sample-past-7', comments: 'Easy to use, even for me!' },
    { daysAgo: 12,  rating: 4, patientId: null, comments: 'Would love more seating in the waiting area.' },
    { daysAgo: 20,  rating: 5, patientId: null, comments: '' },
    { daysAgo: 33,  rating: 4, patientId: null, comments: 'Good experience overall.' },
    { daysAgo: 40,  rating: 3, patientId: null, comments: 'Parking was hard to find.' },
    { daysAgo: 55,  rating: 4, patientId: null, comments: '' },
    { daysAgo: 68,  rating: 3, patientId: null, comments: 'Not sure how long I would be waiting.' },
    { daysAgo: 75,  rating: 4, patientId: null, comments: 'Nurse explained everything clearly.' },
    { daysAgo: 95,  rating: 3, patientId: null, comments: '' },
    { daysAgo: 110, rating: 2, patientId: null, comments: 'The waiting room was crowded and I had no idea when I would be seen.' },
    { daysAgo: 130, rating: 3, patientId: null, comments: 'Long wait at the front desk to check in.' },
    { daysAgo: 150, rating: 3, patientId: null, comments: '' },
    { daysAgo: 170, rating: 2, patientId: null, comments: 'Waited over an hour with no updates.' },
    { daysAgo: 200, rating: 3, patientId: null, comments: 'Staff were helpful, but the wait was long.' },
    { daysAgo: 260, rating: 2, patientId: null, comments: 'Too much paperwork at check-in.' }
  ];

  return surveys.map((survey, index) => {
    const patient = patients.find((samplePatient) => samplePatient.id === survey.patientId);
    return {
      id: `sample-survey-${index + 1}`,
      patientId: patient ? patient.id : null,
      patientName: patient ? patient.name : 'Anonymous',
      rating: survey.rating,
      comments: survey.comments,
      // 20 minutes earlier than "now" on that day, so it's never in the future.
      createdAt: now - survey.daysAgo * ONE_DAY_MS - 20 * ONE_MINUTE_MS
    };
  });
}

/**
 * Builds sample messages from waiting patients to the front desk.
 *
 * @param {number} now - Date.now() when the data is being loaded.
 * @param {Array<Object>} patients - The sample patients (to look up names).
 * @returns {Array<Object>} Patient message records (same shape as addPatientMessage makes).
 */
function buildSamplePatientMessages(now, patients) {
  const messages = [
    { patientId: 'sample-maria', minutesAgo: 14, text: "Is it OK if I step outside for a few minutes? I don't want to lose my place in line." },
    { patientId: 'sample-emily', minutesAgo: 6,  text: "I'm in the parking lot. Should I come inside now or wait for a text?" }
  ];

  return messages.map((message, index) => {
    const patient = patients.find((samplePatient) => samplePatient.id === message.patientId);
    return {
      id: `sample-message-${index + 1}`,
      patientId: patient.id,
      patientName: patient.name,
      ticketNumber: patient.ticketNumber,
      text: message.text,
      createdAt: now - message.minutesAgo * ONE_MINUTE_MS
    };
  });
}

/* ---------------------------------------------------------------------------
 * TIME HELPERS
 * ------------------------------------------------------------------------- */

/**
 * Works out a time on an earlier day, e.g. "2 days ago at 09:20".
 *
 * @param {number} now - Date.now() when the data is being loaded.
 * @param {number} daysAgo - 1 = yesterday, 2 = the day before, ...
 * @param {string} clockTime - 24-hour "HH:MM", e.g. "09:20".
 * @returns {number} That moment as a timestamp (milliseconds).
 */
function sampleTimeOnDay(now, daysAgo, clockTime) {
  const [hours, minutes] = clockTime.split(':').map(Number);
  const date = new Date(now);
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hours, minutes, 0, 0);
  return date.getTime();
}

/**
 * Works out an appointment time ("HH:MM") a number of minutes from now,
 * rounded down to 5 minutes like a real booking. Late at night it stops at
 * midnight instead of rolling over to tomorrow, so the line order still
 * makes sense.
 *
 * @param {number} now - Date.now() when the data is being loaded.
 * @param {number} minutesFromNow - Negative for a time that has passed.
 * @returns {string} e.g. "14:35"
 */
function sampleClockTime(now, minutesFromNow) {
  const time = new Date(now + minutesFromNow * ONE_MINUTE_MS);
  if (time.getDate() !== new Date(now).getDate()) {
    return minutesFromNow < 0 ? '00:00' : '23:55';
  }
  return formatSampleClockTime(time);
}

/**
 * Turns a date into a 24-hour "HH:MM" appointment time, rounded down to
 * 5 minutes (the format <input type="time"> uses).
 *
 * @param {Date} date
 * @returns {string} e.g. "09:05"
 */
function formatSampleClockTime(date) {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes() - (date.getMinutes() % 5)).padStart(2, '0');
  return `${hours}:${minutes}`;
}
