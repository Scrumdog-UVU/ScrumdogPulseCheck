/*
 * =============================================================================
 * js/views/check-in-confirmation.js - confirms successful patient check-in.
 * =============================================================================
 * HTML: <section id="view-check-in-confirmation"> in index.html.
 * Styles: css/check-in-confirmation.css.
 *
 * EMAIL CONFIRMATION: if the patient agreed to email at check-in, this screen
 * also says "Confirmation email sent" and names the address. The email
 * itself is "sent" by js/email-alerts.js; this file only shows the note.
 */

// Remember which check-in opened this screen in this tab.
let confirmedPatientId = null;

/**
 * Connects the button that takes the checked-in patient to My Status.
 * @returns {void}
 */
function initCheckInConfirmationView() {
  const statusButton = document.getElementById('check-in-confirmation-status-button');
  statusButton.addEventListener('click', () => {
    showView(getConfirmedPatient() ? 'patient-status' : 'new-patient');
  });
}

/**
 * Shows the saved ticket for the check-in, or returns to the form if it is gone.
 * @param {string} [checkedInPatientId] - Supplied when a new check-in opens this view.
 * @returns {void}
 */
function renderCheckInConfirmationView(checkedInPatientId = confirmedPatientId) {
  confirmedPatientId = checkedInPatientId;
  const patient = getConfirmedPatient();
  const ticketNumber = document.getElementById('check-in-confirmation-ticket-number');

  ticketNumber.textContent = patient ? `#${patient.ticketNumber}` : '';
  if (!patient) {
    showView('new-patient');
    return;
  }

  // A patient can be allowed to check in without access to My Status.
  const canViewStatus = isViewAllowed('patient-status');
  document.getElementById('check-in-confirmation-status-hint').hidden = !canViewStatus;
  document.getElementById('check-in-confirmation-status-button').hidden = !canViewStatus;

  fillEmailSentNotice(patient);
}

/**
 * Shows the "Confirmation email sent" note, but only if an email was really
 * "sent" to this patient. Patients who didn't agree to email see nothing.
 *
 * @param {Object} patient - The patient who just checked in.
 * @returns {void}
 */
function fillEmailSentNotice(patient) {
  const notice = document.getElementById('check-in-confirmation-email');
  const confirmationEmail = getCheckInConfirmationEmail(patient.id); // js/email-alerts.js

  notice.hidden = !confirmationEmail;
  if (!confirmationEmail) return;

  document.getElementById('check-in-confirmation-email-address').textContent = confirmationEmail.to;
}

/**
 * Makes sure another tab has not switched the shared demo patient session.
 * @returns {Object|null} The confirmed patient if their session and record still exist.
 */
function getConfirmedPatient() {
  if (!confirmedPatientId || getCurrentPatientId() !== confirmedPatientId) return null;
  return getPatientById(confirmedPatientId);
}
