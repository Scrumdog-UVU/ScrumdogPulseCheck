/*
 * =============================================================================
 * js/app.js - starts the app and switches between views.
 * =============================================================================
 * Loaded LAST (see index.html), because it uses functions from every other
 * file.
 *
 * TO ADD A NEW VIEW:
 *   1. Add a <section id="view-YOUR-NAME" class="view" hidden> to index.html.
 *   2. Add a <button class="view-tab" data-view="YOUR-NAME"> if it belongs
 *      in the top bar. A view can also be opened by showView() from another view.
 *   3. Create js/views/YOUR-NAME.js with initYourNameView() and
 *      renderYourNameView(), and add its <script> tag to index.html
 *      (above js/app.js).
 *   4. Add an entry to VIEWS below.
 */

/**
 * Every view in the app. The key (e.g. 'new-patient') must match:
 *   - the view's section id in index.html:  id="view-new-patient"
 *   - its top-bar button, if it has one:    data-view="new-patient"
 */
const VIEWS = {
  'new-patient':        { init: initNewPatientView,        render: renderNewPatientView },
  'patient-status':     { init: initPatientStatusView,     render: renderPatientStatusView },
  'admin':              { init: initAdminView,             render: renderAdminView },
  'staff-kanban':       { init: initStaffKanbanView,       render: renderStaffKanbanView },
  'survey':             { init: initSurveyView,            render: renderSurveyView },
  'dashboard':          { init: initDashboardView,         render: renderDashboardView },
  'accepted-insurance': { init: initAcceptedInsuranceView, render: renderAcceptedInsuranceView },
  'check-in-confirmation': { init: initCheckInConfirmationView, render: renderCheckInConfirmationView }
};

/** The view shown the very first time someone opens the app. */
const DEFAULT_VIEW = 'new-patient';

/** Views and URL fragment used to enter the staff area. */
const STAFF_VIEWS = ['admin', 'staff-kanban', 'dashboard'];
const STAFF_VIEW_HASH = '#view-admin';

/** The name of the view currently on screen. */
let currentViewName;

/** Whether this tab has seen an active simulated patient session. */
let patientSessionWasActive = false;

/* ---------------------------------------------------------------------------
 * START-UP - runs once, as soon as the page has loaded.
 * ------------------------------------------------------------------------- */
document.addEventListener('DOMContentLoaded', () => {
  // On a browser's very first visit, fill the app with made-up sample data
  // so every feature can be shown right away (see js/sample-data.js).
  // This must run before anything below reads saved data.
  loadSampleDataOnFirstVisit();

  // 0. Initialize the display preferences and the staff role selector.
  initTheme();
  initLowVisionMode();
  initRoleSelector();
  initSampleDataResetLink();

  // 1. Let every view connect its buttons and forms.
  Object.values(VIEWS).forEach((view) => view.init());
  initPatientSessionTimeout();

  // 2. Make the top-bar buttons (and any other data-go-to-view buttons)
  //    switch views when clicked.
  document.querySelectorAll('[data-view], [data-go-to-view]').forEach((button) => {
    button.addEventListener('click', () => {
      showView(button.dataset.view || button.dataset.goToView);
    });
  });

  // 3. If the app is open in two browser tabs (e.g. one as the patient, one
  //    as staff), a change in one tab fires a "storage" event in the other.
  //    Redraw so both tabs stay in sync and show live queue position updates.
  window.addEventListener('storage', () => {
    applyLowVisionMode(getSavedLowVisionMode());
    updateNavigationForRole();
    if (checkPatientSessionExpiry()) return;
    refreshCurrentView();
  });

  // 4. Automatically refresh the current view every 30 seconds so wait-time
  //    estimates and queue positions stay up to date as time passes, and
  //    expired patient sessions are logged out even when the page is idle.
  setInterval(() => {
    if (checkPatientSessionExpiry()) return;
    VIEWS[currentViewName]?.render();
  }, 30000);

  // 5. Start in the patient area unless the Staff View link was followed.
  window.addEventListener('hashchange', openAreaFromUrl);
  openAreaFromUrl();
});

/* ---------------------------------------------------------------------------
 * ROLE MANAGEMENT - Role Selector and Navigation Restrictions
 * ------------------------------------------------------------------------- */

/**
 * Mapping between view keys and required permissions.
 */
const VIEW_PERMISSIONS = {
  'new-patient': 'canViewNewPatient',
  'patient-status': 'canViewPatientStatus',
  'admin': 'canViewAdmin',
  'staff-kanban': 'canViewAdmin',
  'survey': 'canViewSurvey',
  'dashboard': 'canViewDashboard',
  'accepted-insurance': 'canViewNewPatient',
  'check-in-confirmation': 'canViewNewPatient'
};

/**
 * Connects the role selector in the staff header.
 * @returns {void}
 */
function initRoleSelector() {
  const roleSelect = document.getElementById('app-role-select');
  roleSelect.addEventListener('change', () => {
    setCurrentRole(roleSelect.value);
    updateNavigationForRole();
    refreshCurrentView();
  });
}

/**
 * Opens the area named by the link. The URL lets each tab choose its own area.
 * @returns {void}
 */
function openAreaFromUrl() {
  const opensStaff = window.location.hash === STAFF_VIEW_HASH;
  const staffRole = document.getElementById('app-role-select').value;
  setCurrentRole(opensStaff ? staffRole : USER_ROLES.PATIENT);
  updateNavigationForRole();
  showView(opensStaff ? 'admin' : DEFAULT_VIEW);
}

/**
 * Redraws the active view or switches if this role can no longer open it.
 * @returns {void}
 */
function refreshCurrentView() {
  if (currentViewName && isViewAllowed(currentViewName)) {
    VIEWS[currentViewName].render();
    return;
  }
  showView(currentViewName || DEFAULT_VIEW);
}

/**
 * Checks whether a view belongs to this area and is allowed for the role.
 *
 * @param {string} viewName - The key of the view, e.g. "admin".
 * @returns {boolean} True if allowed.
 */
function isViewAllowed(viewName) {
  const isStaff = getCurrentRole() !== USER_ROLES.PATIENT;
  return STAFF_VIEWS.includes(viewName) === isStaff && hasPermission(VIEW_PERMISSIONS[viewName]);
}

/**
 * Updates the header and corner links for the current patient or staff area.
 * @returns {void}
 */
function updateNavigationForRole() {
  const isStaff = getCurrentRole() !== USER_ROLES.PATIENT;
  document.getElementById('staff-role-selector').hidden = !isStaff;
  document.getElementById('staff-view-link').hidden = isStaff;
  document.getElementById('patient-view-link').hidden = !isStaff;

  document.querySelectorAll('.view-tab').forEach((tab) => {
    tab.hidden = !isViewAllowed(tab.dataset.view);
  });
}

/**
 * Refreshes the patient session when the user interacts with the page.
 * The session itself expires after 60 minutes without these interactions.
 *
 * @returns {void}
 */
function initPatientSessionTimeout() {
  patientSessionWasActive = Boolean(getCurrentPatientId());

  ['pointerdown', 'keydown', 'wheel'].forEach((eventName) => {
    document.addEventListener(eventName, handlePatientSessionActivity, { passive: true });
  });
}

/**
 * Extends an active patient session or logs out if the session has expired.
 *
 * @returns {void}
 */
function handlePatientSessionActivity() {
  if (getCurrentRole() !== USER_ROLES.PATIENT) return;
  if (checkPatientSessionExpiry()) return;

  if (refreshCurrentPatientSession()) {
    patientSessionWasActive = true;
  }
}

/**
 * Detects an expired patient session and returns the patient to check-in.
 *
 * @returns {boolean} True if the expired session caused a logout.
 */
function checkPatientSessionExpiry() {
  if (getCurrentRole() !== USER_ROLES.PATIENT) return false;

  if (getCurrentPatientId()) {
    patientSessionWasActive = true;
    return false;
  }
  if (!patientSessionWasActive) return false;

  setCurrentPatientId(null);
  patientSessionWasActive = false;
  if (currentViewName && currentViewName !== DEFAULT_VIEW) {
    showView(DEFAULT_VIEW);
  }
  return true;
}

/* ---------------------------------------------------------------------------
 * THEME MANAGEMENT - Light mode / Dark mode switch
 * ------------------------------------------------------------------------- */

/**
 * Initializes the theme state on page load and hooks up the toggle button.
 */
function initTheme() {
  const toggleBtn = document.getElementById('theme-toggle');
  if (!toggleBtn) return;

  // Load saved theme or default to dark
  const savedTheme = getSavedTheme() || 'dark';
  applyTheme(savedTheme);

  toggleBtn.addEventListener('click', () => {
    const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
    const newTheme = currentTheme === 'light' ? 'dark' : 'light';
    applyTheme(newTheme);
    saveTheme(newTheme);
  });
}

/**
 * Applies the requested theme to the page and updates toggle button UI.
 *
 * @param {string} theme - "light" or "dark"
 */
function applyTheme(theme) {
  if (theme === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }

  const toggleText = document.getElementById('theme-toggle-text');
  const sunIcon = document.querySelector('.theme-icon-sun');
  const moonIcon = document.querySelector('.theme-icon-moon');

  if (toggleText && sunIcon && moonIcon) {
    if (theme === 'light') {
      toggleText.textContent = 'Dark Mode';
      sunIcon.hidden = true;
      moonIcon.hidden = false;
    } else {
      toggleText.textContent = 'Light Mode';
      sunIcon.hidden = false;
      moonIcon.hidden = true;
    }
  }
}

/**
 * Hides every view, shows the chosen one, and redraws it with fresh data.
 * Any file can call this, e.g. showView('admin').
 *
 * @param {string} viewName - A key from VIEWS, e.g. 'patient-status'.
 * @param {string} [checkedInPatientId] - The saved patient for a new check-in confirmation.
 * @returns {void}
 */
function showView(viewName, checkedInPatientId) {
  if (!VIEWS[viewName]) {
    console.error(`showView: there is no view called "${viewName}". Check VIEWS in js/app.js.`);
    return;
  }

  // Confirmation and My Status require an active demo patient session.
  const needsPatientSession = viewName === 'check-in-confirmation' || viewName === 'patient-status';
  if (needsPatientSession && getCurrentRole() === USER_ROLES.PATIENT) {
    if (!getCurrentPatientId()) {
      viewName = DEFAULT_VIEW;
    } else {
      patientSessionWasActive = true;
    }
  }

  // If this role cannot open the requested view, try another in the same area.
  if (!isViewAllowed(viewName)) {
    viewName = Object.keys(VIEWS).find(isViewAllowed);
  }

  currentViewName = viewName;
  const noAvailableView = document.getElementById('no-available-view');
  noAvailableView.hidden = Boolean(viewName);

  // Record a view-level access when patient details are opened in this demo.
  // Patient IDs are used as references; patient health details are never copied
  // into the simulated audit event.
  if (viewName === 'admin') {
    getAllPatients().forEach((patient) => recordAuditEvent({ action: 'view', resourceId: patient.id }));
  } else if (viewName === 'patient-status') {
    const currentPatient = getPatientById(getCurrentPatientId());
    if (currentPatient) recordAuditEvent({ action: 'view', resourceId: currentPatient.id });
  }

  // Show only the matching <section>.
  document.querySelectorAll('.view').forEach((section) => {
    section.hidden = section.id !== `view-${viewName}`;
  });

  // Highlight the matching top-bar button.
  document.querySelectorAll('.view-tab').forEach((tab) => {
    const isActive = tab.dataset.view === viewName;
    tab.classList.toggle('active', isActive);
    tab.setAttribute('aria-pressed', String(isActive)); // for screen readers
  });

  // Draw the view with the latest saved data.
  VIEWS[viewName]?.render(checkedInPatientId);
  window.scrollTo(0, 0);

  // Shift focus to the active view title heading so screen reader users are announced of the view change.
  const activeTitle = viewName ? document.querySelector(`#view-${viewName} .view-title`) : noAvailableView;
  if (activeTitle) {
    activeTitle.focus();
  }
}

/* ---------------------------------------------------------------------------
 * LOW-VISION DISPLAY - kept separate from the light/dark theme preference.
 * ------------------------------------------------------------------------- */

/**
 * Restores the saved display mode and connects its keyboard-accessible button.
 * @returns {void}
 */
function initLowVisionMode() {
  const toggleButton = document.getElementById('low-vision-toggle');
  applyLowVisionMode(getSavedLowVisionMode());
  toggleButton.addEventListener('click', () => {
    const enabled = toggleButton.getAttribute('aria-pressed') !== 'true';
    applyLowVisionMode(enabled);
    saveLowVisionMode(enabled);
  });
}

/**
 * Enlarges the whole app and keeps the button's visible and spoken state in sync.
 * @param {boolean} enabled - Whether the low-vision display is enabled.
 * @returns {void}
 */
function applyLowVisionMode(enabled) {
  document.documentElement.toggleAttribute('data-low-vision', enabled);
  const toggleButton = document.getElementById('low-vision-toggle');
  toggleButton.setAttribute('aria-pressed', String(enabled));
  toggleButton.textContent = `Low Vision Mode: ${enabled ? 'On' : 'Off'}`;
}

/* ---------------------------------------------------------------------------
 * RESET TO SAMPLE DATA - the small link at the bottom of every page.
 * ------------------------------------------------------------------------- */

/**
 * Connects the footer's "Reset to sample data" link. After the person
 * confirms, it wipes everything saved in this browser, loads a fresh copy of
 * the sample data (js/sample-data.js), and reloads the page so every view
 * starts clean.
 * @returns {void}
 */
function initSampleDataResetLink() {
  document.getElementById('reset-sample-data-btn').addEventListener('click', () => {
    const confirmed = confirm(
      'Clear all data in this browser and reload the sample data? ' +
      'Anything you have entered will be lost.'
    );
    if (!confirmed) return;

    resetToSampleData();
    window.location.reload();
  });
}
