# Node.js migration — foundation preview

This preview includes the foundation, registration/review, corrections, facilitator lifecycle, QR verification, ID cards, dashboards and reports migration stages for Hostinger Web App hosting. It is not a production replacement yet. The original Django application and its records remain the working system.

Implemented: Express sign-in, database-backed 30-minute sessions, CSRF protection, login throttling, live account/role checks, jurisdiction-filtered Kerala directory (14 districts, 152 blocks, 941 panchayats), original logo and Malayalam tagline. No real accounts or private records have been imported.

Registration at `/register/` now includes a six-step, session-owned 24-hour draft; Kerala hierarchy validation; personal/professional/equipment details; bounded private uploads; normalized/cropped portraits; PDF active-content rejection; review and explicit consent; and an idempotent submission reference. `/applications/` supports jurisdiction-scoped review, rejection with a reason, and approval into an initial facilitator record. Revisions prevent stale updates; approval revalidates details/consent, requires duplicate acknowledgement with a reason, and serializes primary appointments.

Uploads are currently stored privately in the database as bounded base64 content, not in deployment files or public assets. The MySQL deployment must verify packet limits above the largest encoded upload (about 7 MB), storage quota and backup/restore performance. Supporting documents are optional in this stage. Configurable document requirements remain to be ported. Exact mobile/email/name-and-panchayat duplicates are checked; Django fuzzy-name warning parity remains pending. Existing Django runtime settings have not been imported.

## Local use

From `node-app`, use Node 24 and install dependencies with `pnpm install --frozen-lockfile`. Run `node scripts/migrate.js`, then `node src/server.js`. The preview is on http://127.0.0.1:3000. Local development uses a separate SQLite database in `var/`.

Create a separate account using `node scripts/create-admin.js` with ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD supplied securely through the process environment. Passwords require at least 12 characters. Existing Django credentials are not automatically available. Never commit credentials. Set a stable random SESSION_SECRET in a private .env to retain sessions across server restarts.

Validation: `node scripts/check-build.js` and `node --test`. Tests cover location seed idempotency/counts, passwords, production configuration rejection, jurisdiction boundaries, login session rotation, CSRF, logout, disabled accounts, and throttling.

## Remaining before deployment

- Port configurable registration requirements and administration. Appointment changes are retained as before/after history snapshots in this version; verify migration of the Django appointment tables before production.
- Build and verify a repeatable private-data migration with reconciliation and rollback.
- Test all database operations against Hostinger MySQL. Only the SQLite path has been exercised locally.
- Verify database-backed uploads against Hostinger MySQL, including persistence through redeploy and restoration from backup.
- Verify Hostinger proxy topology, secure cookies, TLS, backups, restore, scheduled cleanup of expired sessions/budgets, and production feature parity.

Use a dedicated MySQL database. Production configuration requires MYSQL_URL, HTTPS APP_ORIGIN, and SESSION_SECRET of at least 50 characters. Set TRUST_PROXY_HOPS only after validating the actual proxy path. The start command is `node src/server.js`; build validation is `node scripts/check-build.js`. Run schema/seed migration separately before start. Do not point gramaswaraj.in at this incomplete preview.

Official hosting references:
- https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/
- https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/

## Registration verification and maintenance

`node --test` exercises field validation, document processing, draft revision/step checks, required consent, idempotent submission, duplicate approval acknowledgement, simultaneous primary appointment attempts, private file boundaries and reviewer permissions. `node scripts/ui-registration-check.js` is an optional Playwright/Chrome browser check; provide Playwright on NODE_PATH. It creates only in-memory synthetic records and ignored screenshots in var/.

Run `node scripts/maintenance.js` periodically to remove expired unsubmitted drafts and their uploads, expired sessions and throttle records. Submitted application documents are retained for review. No real private data was copied from Django.

## Corrections and facilitator lifecycle

Staff can request selected field/document corrections, renew or cancel the request, and share a one-use 48-hour link manually. Only a token digest is stored. The browser receives the token as a fragment, removes it from the displayed URL, and exchanges it through a CSRF-protected POST. A correction session exposes only requested fields. Resubmission revalidates the full application, renews required consent, preserves optional publication choices, records changed field names and returns the application to SUBMITTED. Old links cannot be reused after resubmission, renewal or cancellation.

The registry supports reference/notes, suspension, inactivity, resignation, revocation, reactivation, renewal, transfers, role changes and transactional replacement from a reviewed application in the same panchayat. All changes require a reason and revision, recheck live staff permissions and record before/after snapshots. Transfers check source and target jurisdiction. Revoked/replaced identities cannot be restored. A failed replacement approval rolls back the predecessor change. Expiry is effective immediately when reading records and materialized by maintenance, which also releases expired primary occupancy. MySQL integration remains unverified.

Fifteen automated test groups and the browser walkthrough cover registration, applicant corrections, review/approval and suspension/reactivation. Browser QA uses separate in-memory synthetic records only.

## QR verification and identity cards

Staff open a facilitator’s Verification and ID cards page to create a link or issue a card. Identity tokens and card tokens are independent random 256-bit values. Public HTML and JSON verification use an explicit allowlist and no session cookie, no-store/no-referrer/noindex headers, generic failures and per-IP throttling. Contact details, private documents, application payloads and internal notes are never published. Contact publication defaults to disabled. Administrators may enable individual contact types; publication also requires applicant consent and a currently authorized identity/card.

A card is current only when its identity and location are active, its validity has not elapsed, and the current appointment/portrait/branding/origin matches its stored source fingerprint. Reissues supersede older versions; revocation disables card authorization immediately. Token rotation invalidates earlier verification URLs. Downloads require live cards.issue permission, a reason and current revision, check content hashes, and record an audit event. Revocation additionally requires facilitators.change.

Cards contain a front/back CR80 PDF and a one-page A4 cut-out sheet (print at actual size). Latin and Malayalam fonts are embedded and unsupported characters or overflowing text fail issuance instead of silently disappearing. Development PDFs carry a preview watermark. Production settings, organization-specific signatory details, deployment URL and printer calibration must be verified before real issuance. No signatures are invented. The PDF assets live privately in the database. Existing issued Django cards have not been imported or changed.

QA: synthetic PDFs were rendered and visually checked; QR codes decoded from both the rendered card and A4 sheet. Browser QA covers PDF download and public revocation status. Test artifacts in var/ are development samples, not issued credentials. Configure production reverse-proxy logs to redact verification paths and card query tokens before deployment. MySQL integration and Hostinger deployment remain pending.

## Dashboards and reports

The dashboard shows real active location totals, active facilitators, primary coverage, vacancies, pending applications (where permitted), suspensions, expiries and identities expiring within 30 days. District summaries use the same current authorization rules. Report screens support coverage, registration progress, skills, equipment, appointment change history, vacancies, facilitators, applications and expiring identities; pages contain up to 50 rows. Filters reject invalid dates, incompatible statuses and locations outside the permitted hierarchy.

Excel, CSV and PDF downloads require live reports.export authorization, CSRF, an export reason and a per-user export budget. Export jurisdiction is checked separately from dashboard visibility. Mobile values require contacts.view for each row; application counts and skill/equipment data require application access. Export metadata (report, filters, row count, format, actor and reason) is recorded without copying contact values into the audit log. CSV values are protected against spreadsheet formula execution and Excel cells use explicit text/numeric values. The Excel report freezes headings, filters columns, wraps text and adjusts row heights. PDFs use embedded Latin/Malayalam fonts, repeat headings, wrap cells and show page numbers; PDF exports are capped at 500 rows, with Excel/CSV available for larger selections. Reports are bounded to 10,000 underlying records.

The history report describes before/after appointment changes recorded by the Node registry. It is not a migration of the original Django appointment ledger. An event is shown only when both its old and new panchayats belong to the selected permitted locations, so a restricted report cannot disclose a transfer destination outside its scope. Configurable report publication is not enabled. Existing Django records have not been imported.

Validation: fifteen automated groups passed; the browser walkthrough checked the mobile dashboard, report filters and all three export formats. Synthetic report PDFs were rendered and inspected, and Excel files were reopened to verify string/numeric types and filters. Hostinger/MySQL deployment, real-data reconciliation and remaining administration features are still pending.


## Administration and deployment preparation

Administration provides staff accounts, jurisdiction-based roles, session-ending deactivation/password resets, mandatory initial password changes, organization branding, registration/document/privacy policy and a paginated audit viewer. Changes require reasons and revision checks. Removing the last account manager is blocked. The exact Malayalam tagline remains in the header.

Read HOSTINGER.md for the staged deployment procedure. Run `python scripts/package-hostinger.py` locally to build the allowlisted ZIP. Default startup requires the current schema; RUN_MIGRATIONS and BOOTSTRAP_ADMIN are explicit first-release switches. Remove bootstrap secrets after successful initialization. No existing Django data is bundled or migrated.

## Migration readiness

MIGRATION.md describes the private Django snapshot export and verified integrity assessment. The source and Node operational database remain unchanged. `node scripts/check-mysql.js` checks a configured staging MySQL connection, Unicode support, upload capacity and transactional rollback; Hostinger validation awaits database creation.

## Applicant cancellation

Unfinished drafts can be discarded from the wizard after confirmation; the draft and its uploads are deleted. Submitted applications awaiting a decision can be withdrawn from the confirmation page in the same browser session, with a reason, revision check and confirmation. Withdrawal retains the application/documents and audit/review history, invalidates correction tickets and removes it from pending counts. Approved/rejected applications cannot use this action. No public lookup by reference number grants cancellation access; support-assisted recovery for a lost applicant session remains future work.

## Membership limits and contact uniqueness

A panchayat may have at most three current appointments. Active, suspended and inactive appointments with unexpired validity and no recorded end count toward this limit. Approval, transfer, renewal and reactivation enforce capacity under the shared transaction lock; permanent revocation, replacement, resignation and expiry release occupancy. Pending applications may still be submitted. One primary per panchayat remains enforced.

Mobile numbers and nonblank email addresses cannot repeat across submitted applications, including historical, rejected or withdrawn records. Email matching ignores case. Registration saves, submission, correction and approval enforce this rule, and duplicate acknowledgement cannot override it. Blank email addresses are allowed. Existing records are not removed or changed by these checks.

To end membership permanently, open Facilitators, select the member, choose Revoke permanently, enter a reason and save. Revocation prevents reactivation and invalidates public authorization; records and audit history are retained. This is not personal-data erasure.

## Delete rejected applications

Super Admins can permanently delete a rejected application from its detail page after selecting a reason, typing the exact reference and confirming. The transaction checks live permissions, revision, rejected status and absence of a linked facilitator. It removes the application, private uploads, draft, correction tickets and review events, freeing mobile/email for reuse. A minimal actor/time/reference/reason audit remains without applicant personal data. Existing separately retained backups and migration snapshots are not altered.

## Corrections after approval

Open the approved application, select the fields under **Applicant corrections**, provide instructions, and create the 48-hour correction link. The applicant uses that link to submit proposed changes. Approved data, membership and the existing card remain active while changes are pending.

An administrator with application approval, facilitator change and card permissions compares current and proposed values, supplies a reason, and chooses **Approve corrections — keep numbers** or **Reject corrections — keep approved details**. No new application or facilitator record is created. Application reference, facilitator ID, full existing card number and verification tokens are preserved. Printed card changes refresh the same card PDF; its previous snapshot and PDFs are retained privately in `gmf_card_revisions`. Reprint the corrected card when printed details change. A revoked card is not automatically reinstated by this process.

Correction requests are limited to active approved facilitators and exclude transfers, appointment roles and validity changes, which retain their existing registry workflows. Revisions, jurisdiction and duplicate contacts are checked again at approval. Changed records require cancellation and a fresh correction request. Rejecting/cancelling retains approved data and removes staged file copies.

Schema 7 adds correction staging and card revision archive tables. Deployment from schema 6 upgrades these additive tables automatically on startup, preserving existing records and settings. Older schema upgrades still require the normal migration command.

## Facilitator usernames and temporary passwords

Super Admin: open **Facilitators → facilitator → Allocate login / reset temporary password**. The username defaults to the existing facilitator number in lower case. Provide an email if available and an allocation reason. Leave both temporary password boxes blank to generate a secure password, or enter matching 12–256-character values. The temporary password appears once on the result page; share it privately. It is never stored as plaintext or included in audit records.

The login is linked one-to-one to an active approved facilitator and is not a staff role. A missing optional email is represented by an internal non-deliverable account identifier. Existing staff accounts are never automatically reused. First sign-in requires changing the temporary password using it as the current password. The owner signs in again with the new password and sees only `/my/`: their own approved details, photograph and current ID card. Pending, inactive, expired or revoked cards cannot be downloaded. The facilitator cannot access other applications, member lists, reports, administration or other members’ files.

A Super Admin can reset the temporary password from the same facilitator page, which terminates previous sessions and requires another password change. Account deactivation/reactivation remains in **Administration → Accounts**. Facilitator personal accounts cannot receive staff role assignments; create a separate staff account for administrative duties.

Schema 8 adds only `gmf_facilitator_accounts`. Existing schema 6 or 7 deployments add the required tables automatically at startup without changing existing records, passwords or role assignments.

## Training assignments and attendance

Staff use **Trainings / പരിശീലനങ്ങൾ → Create training** to record the title, trainer, date, start/end times (IST), venue/meeting information and state/district/block scope. Super Admin, State Admin and District Admin can manage sessions in their jurisdictions; Block Coordinators can manage their block. Session scope is fixed after creation. A district/block manager can assign and mark only their own facilitators even in a state-wide session, and cannot edit the state-wide session itself.

Open the session and select up to 50 active approved facilitators per batch under **Assign facilitators**. Search by name, ID or panchayat; repeat to assign the next batch. Existing assignments are not duplicated. Initial attendance is always **Not marked (PENDING)**. On or after the training date, an authorized manager records **Present, Absent, Late or Excused**, with an optional arrival time for present/late and a required verification note. Bulk marking applies only to selected unmarked assignments; corrections to recorded attendance use the individual row with revision checks and a reason. Assignment, cancellation and attendance actions are audited. Recorded attendance prevents changing the session date/time; create a new session instead. Completing a session never invents attendance for unmarked participants.

Facilitators see only their own assigned training details and attendance under **My trainings / എന്റെ പരിശീലനങ്ങൾ**. They cannot assign themselves or mark attendance. Staff open **Facilitators → member → Training and attendance history** for an individual history and totals. Cancelled assignments remain visible as history. Future attendance and marking on cancelled sessions are blocked. Participant lists and reports respect current staff jurisdiction.

The session links to **Reports → Training assignments and attendance** for Excel/PDF/CSV exports, with the date range applied to the training date. Attendance notes are visible only to authorized training managers and the individual facilitator. A personal account is optional for assignment: registered approved facilitators without logins can still be assigned and recorded by staff.

Schema 9 adds `gmf_trainings` and `gmf_training_assignments`; schema 6, 7 and 8 deployments add these tables automatically at startup. Existing application references, facilitator IDs, card numbers and attendance-independent membership statuses are unchanged.

## Facilitator news submissions

Active approved facilitators who have changed their temporary password can use **My news / എന്റെ വാർത്തകൾ → New story / പുതിയ വാർത്ത**. The responsive bilingual form provides heading, plain-text news content, language (Malayalam, English or both), Unicode hashtags and programme date. Panchayat and byline come from the approved facilitator record; posted panchayat values are ignored. Submitted stories retain their original panchayat/byline snapshot; editable drafts use the current approved profile when saved.

The form has a live story preview, word/character counts, drag-and-drop enhancement, local attachment previews and upload progress. Native file inputs and server-rendered validation also work without JavaScript. New-form retries use an idempotency key to avoid duplicate stories. Text-only submissions are supported. Up to three JPG/PNG images (5 MB each) and one MP4/H.264 video (up to 1 GB / 1024 MB) can be attached; existing attachments can be removed/replaced while editable. Images are decoded, normalized to JPEG and stripped of metadata using the bounded image worker. MP4 container/video-track/AVC configuration structure is checked; video is not transcoded. Media is private and served only after ownership/jurisdiction checks. Images and legacy direct uploads use database BLOBs; resumable videos use persistent private file storage with only references/checksums in MySQL. Authenticated byte-range streaming supports video playback.

**Save draft** keeps a private draft; **Submit news** sends it to the scoped **News desk / വാർത്താ ഡെസ്ക്**. Staff with existing review roles can approve, request changes with feedback, or reject. Drafts are private to their author. Facilitators may edit drafts and change-requested stories, then resubmit. Submitted/approved stories cannot be silently overwritten. Review and save actions are revision checked, audited and shown in the story timeline. Approval is editorial acceptance inside this app; no external publishing or WhatsApp sending occurs.

Schema 10 adds `gmf_news`, `gmf_news_media` and `gmf_news_events`. Existing schema 6–9 deployments add these tables automatically without modifying facilitator identities, accounts, card numbers or training records.

## Resumable video uploads up to 1 GB

The news form uploads MP4/H.264 videos in sequential **8 MB chunks**, with progress and up to three automatic chunk retries. Saved offsets allow retrying without resending completed chunks. The selected file fingerprint and private upload ID are kept in tab session storage; reselecting the same file after a refresh can resume an unexpired upload. Unattached uploads expire after 24 hours of inactivity. There are at most two pending uploads per facilitator. Start requests check available disk space, including reservations for other pending videos.

Uploaded chunks stream to disk and are appended durably outside database transactions; leases prevent simultaneous chunks for the same upload. MP4 metadata is checked with bounded reads (up to 8 MB of metadata), and the final SHA-256 is calculated as a stream. MySQL stores a small metadata row and an empty legacy blob placeholder, never a 1 GB packet. Completed videos are attached to a story atomically and remain private to its owner and scoped news reviewers. Removing a video from an editable story schedules its private file for cleanup. Expired, invalid and removed staging files are cleaned during subsequent uploads/story saves; attached files are retained.

Production storage defaults to **`~/.gramaswaraj/news-media`**, outside Hostinger's versioned deployment directory and public web root. `NEWS_MEDIA_DIR` can override this with an **absolute, private, persistent directory writable by the Node app**. For this Hostinger account an example is `/home/u678299504/.gramaswaraj/news-media`. Development defaults to `var/news-media`. Back up this directory together with the MySQL database; a database-only backup does not contain these videos. No public static route exposes the directory.

The browser sends one small request per chunk, so deployment request-size limits do not need to allow a single 1 GB body. JavaScript is required for large-video uploading; native form fallback still supports videos up to 10 MB. Image limits remain three JPG/PNG files, 5 MB each. Schema 11 adds private-upload and media-mapping tables and upgrades existing schema 6–10 deployments automatically.

## Portal UI/UX redesign & public status lookup

The entire registration portal, staff workspace, facilitator self-service portal, ID card screens, administration pages, training screens, and correction pages share the Gramaswaraj **Deep Navy (`#0C1B33`) + Electric Lime (`#E4FF3A`)** design system (`public/css/portal.css`, `public/js/portal.js`) aligned with `gramaswaraj.in`:

- **CSP-safe Light/Dark theme toggle** persisted in `localStorage` with zero inline scripts.
- **Self-hosted Malayalam font** (`public/fonts/NotoSansMalayalam-Regular.ttf`, OFL) served locally for consistent rendering under strict Content Security Policy.
- **Bilingual display switcher** (`Both | EN | മലയാളം`) in the registration utility bar, preserving full bilingual server HTML.
- **Enhanced 6-step registration wizard** with progress bar, clickable completed steps, live District → Block → Grama Panchayat match counts, drag-and-drop file uploads, 3:4 portrait crop sliders + direct drag-to-pan preview, inline validation with error scrolling, and unsaved-changes (`beforeunload`) guard.
- **Privacy-safe public status lookup** at `/register/status/` (linked from `/register/` and `/register/complete/`):
  - Requires an exact match on both normalized application reference (`GS-APP-...`) and registered 10-digit mobile number (`+91` / spaces stripped).
  - Rate-limited via `budget` (`20` attempts per 15 minutes per IP) with CSRF protection.
  - Returns only a minimal allowlist (reference number, status, submitted date, Grama Panchayat, district, and facilitator ID/validity if approved). Never exposes name, mobile, email, address, or documents.
  - Generic `404` on any mismatch to prevent enumeration. Covered by automated HTTP tests in `test/registration.test.js`.
