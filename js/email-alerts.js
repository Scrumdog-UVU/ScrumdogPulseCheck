/*
 * =============================================================================
 * js/email-alerts.js - the pretend email service.
 * =============================================================================
 * User story: "As a patient, I want email confirmation of my check-in in
 * addition to the in-app screen."
 *
 * A real clinic would use an email service to send a message to the
 * patient's inbox. This demo has no server, so instead we SAVE each email in
 * the browser (see the SIMULATED EMAILS section of js/storage.js):
 *   - the check-in confirmation screen tells the patient the email was sent
 *     (js/views/check-in-confirmation.js),
 *   - My Status shows where and when it was sent (js/views/patient-status.js),
 *   - the Staff View lists every email in its Email Log (js/views/admin.js).
 *
 * WHO GETS AN EMAIL: only patients who typed an email address AND ticked the
 * "email me a confirmation" box on the check-in form. Everyone else is
 * skipped. Each patient gets each kind of email at most ONCE.
 *
 * WHEN EMAILS ARE "SENT": handleCheckIn() in js/views/new-patient.js calls
 * sendCheckInConfirmationEmail() right after the patient is saved.
 *
 * PRIVACY: email is not a secure channel, so emails show the ticket number
 * but never the patient's name or health details (reason for visit,
 * allergies). This matches the promise in the privacy summary on the
 * check-in form.
 *
 * This file only decides WHAT to send and WHEN. It never changes the page.
 *   Loaded after: js/queue.js (uses getQueuePosition and estimateWaitMinutes)
 *   Used by:      js/views/new-patient.js, js/views/check-in-confirmation.js,
 *                 js/views/patient-status.js and js/views/admin.js
 */

/* ---------------------------------------------------------------------------
 * SETTINGS
 * ------------------------------------------------------------------------- */

/**
 * Who the emails say they are from. ".example" is a web address reserved for
 * examples, so this can never point at a real inbox.
 */
const EMAIL_FROM_ADDRESS = 'PulseCheck Clinic <no-reply@pulsecheck.example>';

/** The kinds of email we send. Each patient gets each kind at most once. */
const EMAIL_TYPE = {
  CHECK_IN_CONFIRMATION: 'check-in-confirmation' // sent right after check-in
};

/* ---------------------------------------------------------------------------
 * SENDING EMAILS
 * ------------------------------------------------------------------------- */

/**
 * "Sends" the check-in confirmation email to a patient, if they agreed to it
 * and haven't already been sent one.
 *
 * @param {Object} patient - The patient who just checked in.
 * @returns {Object|null} The saved email, or null if nothing was sent.
 */
function sendCheckInConfirmationEmail(patient) {
  if (!patientHasEmailConsent(patient)) return null; // they didn't agree to email
  if (hasSentEmailMessage(patient.id, EMAIL_TYPE.CHECK_IN_CONFIRMATION)) return null; // already sent

  // "Sending" = saving it. A real app would hand it to an email service here.
  return addEmailMessage({
    patientId: patient.id,
    patientName: patient.name,
    ticketNumber: patient.ticketNumber,
    to: patient.email,
    emailType: EMAIL_TYPE.CHECK_IN_CONFIRMATION,
    subject: buildCheckInConfirmationSubject(patient),
    body: buildCheckInConfirmationBody(patient)
  });
}

/**
 * Checks whether a patient agreed to receive email and gave an address.
 * Older patient records have no email fields, so they count as "no".
 *
 * @param {Object} patient - A patient record.
 * @returns {boolean} True if we're allowed to email them.
 */
function patientHasEmailConsent(patient) {
  return Boolean(patient.emailConsent && patient.email);
}

/**
 * Finds the check-in confirmation email that was sent to a patient.
 *
 * @param {string} patientId
 * @returns {Object|null} The saved email, or null if none was sent.
 */
function getCheckInConfirmationEmail(patientId) {
  return getEmailMessagesForPatient(patientId)
    .find((email) => email.emailType === EMAIL_TYPE.CHECK_IN_CONFIRMATION) || null;
}

/* ---------------------------------------------------------------------------
 * WHAT THE EMAILS SAY
 * Edit the wording here. Keep the patient's name and health details OUT of
 * every email.
 * ------------------------------------------------------------------------- */

/**
 * Writes the subject line of the check-in confirmation email.
 *
 * @param {Object} patient - The patient being emailed.
 * @returns {string} e.g. "PulseCheck check-in confirmed - Ticket T-123"
 */
function buildCheckInConfirmationSubject(patient) {
  return `PulseCheck check-in confirmed - Ticket ${patient.ticketNumber}`;
}

/**
 * Writes the body of the check-in confirmation email as plain text.
 * Each item in the list below becomes one line of the email.
 *
 * @param {Object} patient - The patient being emailed.
 * @returns {string} The email text, with line breaks.
 */
function buildCheckInConfirmationBody(patient) {
  // e.g. "Mon, Nov 30 at 2:45 PM"
  const checkInDate = new Date(patient.checkedInAt)
    .toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const checkInTime = `${checkInDate} at ${formatClockTime(patient.checkedInAt)}`;

  const visitTypeText = patient.visitType === VISIT_TYPE.APPOINTMENT
    ? `Appointment at ${formatAppointmentTime(patient.appointmentTime)}`
    : 'Walk-in';

  const lines = [
    'Hello,',
    '',
    "Thank you for checking in with PulseCheck. This email confirms that you're in line.",
    '',
    `Ticket number: ${patient.ticketNumber}`,
    `Checked in: ${checkInTime}`,
    `Visit type: ${visitTypeText}`
  ];

  // Their place in line right now. (It can change, so we say so below.)
  const spot = getQueuePosition(patient);
  if (spot) {
    lines.push(`Place in line: #${spot.position} of ${spot.queueLength}`);
    lines.push(`Estimated wait: ${formatWaitTime(estimateWaitMinutes(spot.peopleAhead))}`);
  }

  lines.push(
    '',
    'Your place in line can change. Open My Status in the PulseCheck app for live updates.',
    "If you can't make it, please cancel your check-in from My Status or call the front desk.",
    '',
    'PulseCheck Clinic',
    '',
    'You received this email because you asked for an email confirmation when you checked in. ' +
      'To stop email updates, ask the front desk.'
  );

  return lines.join('\n');
}
