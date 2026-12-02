# AGENTS.md

Instructions for AI coding agents (Claude, Copilot, Jules, Cursor, etc.) and
humans working in this repository. Follow these rules on every task. If a
request conflicts with them, say so in the pull request description instead
of silently changing the architecture.

**Who works on this project:** a student team, most of whom are not
programmers. Code must be easy to read, heavily commented in plain English,
and easy to merge when several people are working at the same time.

---

## 1. Project overview

PulseCheck is a **clinic check-in and patient queue** demo.

- Plain HTML, CSS, and JavaScript. **No frameworks, no npm, no build step.**
- The app must work by **double-clicking `index.html`** (opened as a
  `file://` page). Do not add anything that requires a web server.
- There is no real database. Data is saved in the browser's `localStorage`
  (see `js/storage.js`).
- It is a **single-user demo**: one person switches between patient and staff
  views. These are the main flows touched by check-in:

| View | Who it's for | What it does |
|---|---|---|
| **New Patient** (`new-patient`) | A patient | Check-in form. After checking in, the patient is "logged in" and shown their confirmation. |
| **Check-In Confirmation** (`check-in-confirmation`) | A checked-in patient | Shows the saved ticket number and lets the patient continue to My Status. Opens after a successful check-in. |
| **My Status** (`patient-status`) | A checked-in patient | Shows the patient's ticket, place in line, and estimated wait. A drop-down picks which patient you're "logged in" as. |
| **Staff View** (`admin`) | Clinic staff | Shows both queues. Staff call patients in, mark visits done, or remove patients. |
| **Survey** (`survey`) | A patient | Simple post-visit satisfaction survey to rate clinic experience and leave comments. |

**Scope:** only patient-care features belong in this app. Do not add
unrelated demo content (greetings, guestbooks, marketing pages, etc.).

---

## 2. File layout: where things go

```
index.html                  The only page. Contains all of the views.
css/
  base.css                  Shared look: colors, buttons, cards, form fields, top bar.
  new-patient.css           Styles for the New Patient view only.
  patient-status.css        Styles for the My Status view only.
  admin.css                 Styles for the Staff View only.
  survey.css                Styles for the Survey view only.
  check-in-confirmation.css Styles for the check-in confirmation only.
js/
  helpers.js                General tools (escapeHTML, time formatting). No patient logic.
  storage.js                The ONLY file that touches localStorage. Data model lives here.
  queue.js                  Queue rules: ordering and wait-time math. No page changes.
  sms-alerts.js             Pretend SMS texts: decides when to "text" a patient. No page changes.
  email-alerts.js           Pretend emails: the check-in confirmation email. No page changes.
  views/
    new-patient.js          New Patient view logic.
    patient-status.js       My Status view logic.
    admin.js                Staff View logic.
    survey.js               Survey view logic.
    check-in-confirmation.js  Check-in confirmation view logic.
  sample-data.js            Made-up demo data loaded on a browser's first visit. No page changes.
  app.js                    Starts the app and switches views. Loaded last.
```

**Rule of thumb:** change the fewest files possible, and prefer the file that
belongs to the view you're working on. Working on the Staff View? You should
mostly be touching `js/views/admin.js`, `css/admin.css`, and the
`<section id="view-admin">` block in `index.html`.

### Script load order matters

The `<script>` tags at the bottom of `index.html` load in this order:
`helpers.js` → `storage.js` → `queue.js` → `sms-alerts.js` → `email-alerts.js` → `views/*.js` → `app.js`.
Files can only use functions from files loaded before them (or at click-time,
after everything has loaded). Keep `app.js` last. Do **not** switch to
ES modules (`import`/`export`, `type="module"`); they don't work from `file://`.
`sample-data.js` loads just before `app.js`, which runs it on page load.

---

## 3. Conventions

### Comments (required)

Readers are non-programmers, so explain *what* and *why* in plain English.

- Every file starts with a header block explaining what the file is for and
  where related HTML/CSS lives. Keep it up to date.
- Every function has a `/** ... */` comment describing what it does, its
  `@param`s, and what it `@returns`.
- Add a short comment above any line that isn't obvious to a beginner.
- Group related code under divider comments like
  `/* ---- SECTION NAME ---- */`.
- In HTML, each view `<section>` has a comment block saying which JS and CSS
  files go with it.

### JavaScript

- Plain functions and `const`/`let`. No classes, no libraries.
- Use full, descriptive names: `patientName`, not `pn`; `renderAdminView`,
  not `render3`.
- Use the constants in `js/storage.js` (`PATIENT_STATUS.WAITING`,
  `VISIT_TYPE.WALK_IN`, `STORAGE_KEYS.PATIENTS`) instead of typing raw
  strings like `'waiting'`.
- **Only `js/storage.js` may call `localStorage`.** Everywhere else, use its
  functions (`getAllPatients`, `addPatient`, `updatePatient`, `removePatient`,
  `findPotentialDuplicates`, `mergePatients`, …). If you need a new kind of saved data,
  add a key to `STORAGE_KEYS` and getter/setter functions in `storage.js`.
- **Always wrap patient-entered text in `escapeHTML(...)`** when building
  HTML strings. For plain text, prefer `element.textContent = ...`.
- Show and hide things with the `hidden` attribute (`element.hidden = true`),
  not by adding inline styles.
- Use `data-*` attributes and event delegation for buttons inside lists
  (see `ADMIN_ACTIONS` in `js/views/admin.js`), not `onclick="..."` in HTML.

### Every view follows the same pattern

Each file in `js/views/` has exactly two public functions:

- `initXxxView()` runs **once** on page load. It connects event listeners.
- `renderXxxView()` runs **every time** the view is shown or data changes.
  It redraws the view from saved data. It must be safe to call many times.

After changing data, call the current view's `render...` function (or
`showView(...)`) so the screen updates. Don't try to patch the page by hand.

To add a new view, follow the steps in the header comment of `js/app.js`.

### HTML

- Every element the JavaScript looks up has an `id`. **Do not rename or
  remove an `id`** without searching `js/` for it and updating every use.
- Prefix ids with their view to avoid clashes: `status-...` for My Status,
  `admin-...` for Staff View. (The check-in form ids like `patient-name` are
  older and fine to keep.)
- No inline `style="..."` attributes. Put styles in the right CSS file.

### CSS

- Do not modify existing CSS unless absolutely necessary for a feature. 
- Always use the color variables from the top of `css/base.css`
  (`var(--accent-color)`), never raw color codes, except in `base.css` itself.
- Put a style in `base.css` only if more than one view uses it. Otherwise put
  it in that view's CSS file.
- Class names are lowercase-with-dashes (`patient-row`, `status-badge`).

---

## 4. Data model

All patients are stored as one list under `localStorage['pulsecheck_patients']`.
Each patient looks like this (the source of truth is the comment at the top of
`js/storage.js`; update both places together):

| Field | Example | Notes |
|---|---|---|
| `id` | `"1695400000000-ab12"` | Unique. Never shown to users. |
| `ticketNumber` | `"T-123"` | Short code shown to the patient. |
| `name` | `"Jane Doe"` | |
| `dob` | `"1990-05-15"` | Date of birth (`YYYY-MM-DD`). |
| `phone` | `"(555) 123-4567"` | |
| `email` | `"jane@example.com"` | Optional (defaults to `""`). Required on the form only if the patient agrees to email. |
| `reason` | `"Routine Checkup"` | Matches an `<option>` in the check-in form. |
| `visitType` | `"walk-in"` | `VISIT_TYPE.WALK_IN` or `VISIT_TYPE.APPOINTMENT`. |
| `appointmentTime` | `"14:30"` or `null` | 24-hour `HH:MM`. Only for appointments. |
| `smsConsent` | `false` | `true` if patient consented to receive SMS updates. Default `false`. |
| `pushConsent` | `false` | `true` if patient consented to receive push notifications. Default `false`. |
| `messagingConsent` | `false` | Legacy consent flag (`true` if SMS or push opted in). Kept for backward compatibility. |
| `emailConsent` | `false` | `true` if patient agreed to a check-in confirmation email. Older records without it count as `false`. |
| `allergies` | `"Penicillin, Latex"` | Known / flagged allergies (defaults to `""` if none). |
| `isUrgent` | `false` | `true` if nurse/staff flagged patient as urgent to skip queue. |
| `checkedInAt` | `1695400000000` | `Date.now()` at check-in. |
| `calledAt` | `1695400600000` or `null` | `Date.now()` when staff called the patient in. |
| `completedAt` | `1695401800000` or `null` | `Date.now()` when visit marked done. |
| `careStage` | `"waiting-triage"` | Staff Kanban stage; older records fall back from status. |
| `status` | `"waiting"` | `PATIENT_STATUS.WAITING` → `CALLED` → `DONE` or `NO_SHOW`. |

Queue rules (in `js/queue.js`):
- Two separate queues: **appointments** (sorted by `appointmentTime`) and
  **walk-ins** (sorted by `checkedInAt`).
- A patient is "in line" while their status is `waiting` or `called`.
- Estimated wait = people ahead × `MINUTES_PER_PATIENT`.

If you change the shape of a patient record, either keep old records working
or tell users to click **Reset All Demo Data** in the Staff View, and say so
in your PR description.

**Sample data:** on a browser's first visit, `js/sample-data.js` fills the
app with made-up patients, surveys, and messages so every feature can be
demonstrated without typing. If you add a field or a new kind of saved data,
add an example there too, so your feature shows up in the demo. The
**Reset to sample data** link in the page footer loads a fresh copy.

---

## 5. Working as a team (avoiding merge conflicts)

- **Pull the latest `main` before you start**, and again before opening a PR.
- **One feature per branch, one branch per person.** Name branches
  `yourname/short-description` (e.g. `alex/sms-reminder-button`).
- **Keep PRs small.** Several small PRs merge more easily than one big one.
- **Stay in your lane.** Only edit the files your feature needs (see
  section 2). If you must touch a shared file (`base.css`, `storage.js`,
  `index.html`), keep the change small and mention it in the PR description.
- **Don't reformat, re-indent, reorder, or rename code you aren't
  changing.** Cosmetic edits to other people's code are the #1 cause of
  merge conflicts.
- **Add new code at the end of the relevant section**, not in the middle of
  existing code, unless it logically belongs elsewhere.
- **Don't move or rename files** without agreement from the team.
- When resolving a merge conflict, keep **both** sides' features unless one
  is clearly meant to replace the other, and check that every function that
  is called still exists (e.g. search for the function name). A past merge
  deleted a feature but left its function call behind, which broke the page.

---

## 6. Before you open a pull request

1. Open `index.html` by double-clicking it.
2. Open the browser's developer console (F12 → Console) and confirm there are
   **no red errors**.
3. Try the full flow: check a patient in → see their confirmation and choose
   **View My Status Now** → Call In and Mark Done in Staff View → confirm My
   Status updates.
4. In your PR description, list which files you changed and why, and flag any
   change to a shared file or to the data model.

### Care Board stage timing

`careStageEnteredAt` is a Unix millisecond timestamp set at check-in and reset whenever a patient changes Kanban stages. Older demo records use check-in/called/completed timestamps as best-effort fallback. Stage-duration indicators are operational reminders only, not clinical triage or acuity scores. Demo thresholds are defined in `js/views/staff-kanban.js`.
