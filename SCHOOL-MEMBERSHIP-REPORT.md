# Teacher–School Membership Implementation Report

Branch: `feat/teacher-school-membership` (branched from `main` @ `831d645`)  
Feature flag default: **OFF** (`TEACHER_CLASSES` unset, `teacher_classes_enabled` unset/`"0"`).

---

## 1. Study Findings (Pre-Implementation Baseline)

### Existing Schema & Joining Flow (`src/lib/teacher-classes.ts`)
- **Tables**: `schools (id, name, coordinator_id, join_code, code_active, created_at)`, `school_teachers (school_id, teacher_id, role CHECK('coordinator'|'teacher'), joined_at, PRIMARY KEY (school_id, teacher_id))`, `classes (id, teacher_id, school_id, ...)`, plus `class_members`, `class_quizzes`, `class_events`, `class_quiz_schedules`, `class_schedule_runs`, `class_competitions`, `class_certificates`.
- **Previous joining behavior**: `joinSchool(teacherId, rawCode)` matched `schools.join_code` and immediately inserted a `school_teachers` row (`role='teacher'`). Teachers could join multiple schools without approval, create up to `MAX_SCHOOLS_PER_COORDINATOR = 5` schools, and create classes / run every teacher feature without belonging to any school (`classes.school_id` was optional).
- **Coordinator creation**: Any Abu-Hazem-approved teacher could call `createSchool(teacher, { name })` (`POST /api/teacher/school` `action: "create"`) and become its `coordinator` (school manager). No separate admin-side school creation UI existed in `AdminParentsTab.tsx`.
- **Two distinct approval layers**:
  1. **Platform/admin approval (Abu Hazem — unchanged)**: Owner manages account activation and `parent <-> teacher` conversion in `src/components/parent/AdminParentsTab.tsx` via `PATCH /api/admin/parents/[id]` (`parents.status = 'active'` and `parents.role = 'teacher'`). Enforced by `requireTeacherSession()` in `src/lib/auth.ts`, which also checks `teacherClassesEnabled()`.
  2. **School manager approval (new)**: Teacher must hold an active `status = 'approved'` membership in one school before creating classes or using any teacher work feature.
- **Teacher routes & actions audited**:
  - `GET/POST/PATCH /api/teacher/class` (dashboard, class creation, student join-code control)
  - `POST /api/teacher/members/[id]` (approve/reject student class requests)
  - `GET/POST /api/teacher/quiz`, `GET /api/teacher/quiz/[id]` (bank options, quiz creation, quiz results)
  - `GET/POST/PATCH /api/teacher/schedules` (recurring scheduled tests)
  - `GET/POST /api/teacher/competitions` (class competitions & leaderboards)
  - `GET/POST /api/teacher/certificates` (class certificates)
  - `GET /api/teacher/report`, `GET /api/teacher/report/csv` (weekly report & CSV export)
  - `GET/POST/PATCH /api/teacher/school` (school overview, create/join/code/link)
- **Existing baseline tests**: 701/701 across 75 test files, including 41 teacher-classes tests across `teacher-classes.test.ts` (15), `teacher-classes-phase2.test.ts` (15), `teacher-classes-phase3.test.ts` (8), and `teacher-classes-migration.test.ts` (3). Student privacy (`my-class/page.tsx`) and parent consent/withdraw/block (`ParentClassesCard.tsx`) remained untouched.

---

## 2. Schema & Safe Migration Design

All schema changes in `src/lib/teacher-classes.ts` are **additive, guarded, and idempotent** (no destructive drops or deletions):

1. **`school_teachers` columns** (fresh DDL + guarded `ALTER TABLE` in `migrateSchoolMemberships()`):
   - `id TEXT` — unique membership/request identifier (`sm-...`), backfilled for legacy rows.
   - `status TEXT NOT NULL` — allowed values: `'pending' | 'approved' | 'rejected' | 'withdrawn' | 'removed' | 'left'`.
     - Fresh tables default to `'pending'`; guarded `ALTER TABLE` on existing tables uses `DEFAULT 'approved'` so all pre-existing school members automatically become approved members.
   - `requested_at TEXT` (backfilled from `joined_at`), `decided_at TEXT` (backfilled from `joined_at` for approved rows), `decided_by TEXT`, `ended_at TEXT`.
2. **Database-level one-school-per-teacher constraint**:
   ```sql
   CREATE UNIQUE INDEX IF NOT EXISTS idx_school_teachers_one_active
     ON school_teachers(teacher_id)
     WHERE status IN ('pending', 'approved');
   ```
   Enforces at the SQLite engine level that no teacher can simultaneously have more than one active membership or pending join request across all schools. Terminal states (`rejected`, `withdrawn`, `removed`, `left`) are excluded from the partial index so the teacher may request the same or another school later.
3. **`classes` column** (fresh DDL + guarded `ALTER TABLE` in `migrateClassesTable()`):
   - `archived_at TEXT` — nullable ISO timestamp marking archived classes when a teacher's school membership ends.
4. **Legacy data migration semantics (`migrateSchoolMemberships()`):**
   - Pre-existing `school_teachers` rows become `status = 'approved'`, with `id`, `requested_at`, and `decided_at` backfilled.
   - **Legacy multi-school teachers**: Any `teacher_id` with more than one `pending`/`approved` row keeps the earliest membership (`ORDER BY status='approved' DESC, joined_at ASC, school_id ASC`); all subsequent rows are transitioned to `status = 'removed'` with `ended_at` set, classes belonging to those dropped memberships are archived (`archived_at` set, `code_active = 0`, schedules paused), and `migration_dedup_removed` is recorded in `class_events`.
   - **Legacy unlinked classes**: Any non-archived class with `school_id IS NULL` owned by an approved school member is attached to their single approved school so pre-existing classes keep working seamlessly.
   - **Idempotency**: Running `ensureTeacherClassesSchema(true)` twice produces zero row changes and deletes zero accounts, classes, memberships, or student home records.

---

## 3. Authorization Model (Defense in Depth)

Enforced at **three layers** with **zero cached session permissions**:

1. **Database constraint**: Partial unique index `idx_school_teachers_one_active` blocks any duplicate `pending`/`approved` membership at the SQLite level.
2. **Route-level live guard (`src/lib/auth.ts`)**:
   - `requireTeacherSession()` checks signed session cookie, `parents.status === 'active'`, `session_version`, `parents.role === 'teacher'`, and `teacherClassesEnabled()` (flag OFF returns `403`, `code: "flag_off"`).
   - `requireApprovedSchoolTeacherSession()` runs `requireTeacherSession()` and performs a **live SQLite query** (`getApprovedSchoolMembership(teacher.id)`). If the teacher has no `approved` row (none, pending, rejected, withdrawn, removed, left), it immediately returns HTTP `403` (`code: "no_approved_school"`).
   - **Routes gated by `requireApprovedSchoolTeacherSession()`**:
     - `GET/POST/PATCH /api/teacher/class`
     - `POST /api/teacher/members/[id]`
     - `GET/POST /api/teacher/quiz`, `GET /api/teacher/quiz/[id]`
     - `GET/POST/PATCH /api/teacher/schedules`
     - `GET/POST /api/teacher/competitions`
     - `GET/POST /api/teacher/certificates`
     - `GET /api/teacher/report`, `GET /api/teacher/report/csv`
     - `PATCH /api/teacher/school`
   - **School status & request route (`/api/teacher/school`)**:
     - `GET /api/teacher/school` (no `school_id`): `requireTeacherSession()` — allows any admin-approved teacher (even without a school, pending, rejected, removed, or left) to view their own status (`membership`) and perform read-only code lookup (`?code=`).
     - `GET /api/teacher/school?school_id=...`: requires live `approved` membership in that exact `school_id`; returns `403` otherwise.
     - `POST /api/teacher/school`:
       - `lookup`: finds `{ id, name }` by active join code; creates NO row/membership.
       - `request_join` (and legacy `join`): creates ONLY a `pending` request (never instant membership); returns `409` if teacher already has an `approved` or `pending` row.
       - `withdraw`: cancels teacher's own `pending` request (`status = 'withdrawn'`).
       - `create`: creates a school as coordinator (`status = 'approved'`) ONLY if teacher has no `approved`/`pending` row (`409` otherwise).
       - `leave`: ends teacher's own `approved` membership (`status = 'left'`). Coordinators cannot leave while other approved teachers remain (`409`).
       - `decide_request` / `remove_member`: strictly scoped to an `approved` `coordinator` of the target request/member's exact `school_id` (`403` for regular members or managers of another school).
3. **Library-level enforcement (`src/lib/teacher-classes.ts`)**:
   - Every teacher read/write helper (`classesByTeacher`, `resolveTeacherClass`, `createClass`, `updateJoinCode`, `decideMember`, `createClassQuiz`, `getTeacherClassQuizDetail`, `createQuizSchedule`, `updateQuizSchedule`, `createCompetition`, `issueCertificate`, `linkClassToSchool`, `updateSchoolCode`, `getSchoolOverview`, `listSchoolPendingRequests`, `listSchoolMembers`, `materializeClassSchedules`, `ensureCompetitionAssignments`) checks live `getApprovedSchoolMembership(teacherId)` and scopes classes to `c.school_id = membership.school_id AND c.archived_at IS NULL`.
   - Manager views remain **aggregate-only** plus membership/request metadata (`teacher_name`, `status`, `requested_at`, member `name`, `role`, `joined_at`, `classes_count`, `students_count`, `archived_classes_count`) — zero teacher emails and zero student home/family fields.

---

## 4. Class-Fate-on-Removal / Leaving Decision

**Decision: Soft-archive in place (`classes.archived_at`) with immediate access revocation.**

When a teacher is removed by the school manager (`removeSchoolMember`), leaves the school (`leaveSchool`), or has a duplicate legacy school ended during migration:
1. Inside a single SQLite `BEGIN IMMEDIATE` transaction:
   - `school_teachers.status` is set to `'removed'` or `'left'` with `ended_at = now`.
   - All active classes of that teacher in that school (`WHERE teacher_id = ? AND school_id = ? AND archived_at IS NULL`) receive `archived_at = now` and `code_active = 0` (preventing new student join requests).
   - All active recurring schedules (`class_quiz_schedules`) for those classes are paused (`active = 0`), and lazy materialization (`materializeClassSchedules`, `ensureCompetitionAssignments`) skips archived classes.
2. **Immediate access cutoff**: The teacher's very next request fails authorization with `403`. Even if the teacher later joins and gets approved in a different school (School B), `archived_at IS NOT NULL` **and** `cls.school_id !== activeSchoolB.id` permanently block access to School A's archived classes.
3. **Zero data deletion**:
   - The teacher's account (`parents`) stays active so they can still log in, see their status, and request a school again.
   - `classes`, `class_members`, `class_quizzes`, `parent_quizzes`, `parent_quiz_assignments`, `class_certificates`, `class_competitions`, and `class_events` remain preserved in the database for the school/audit record (`archived_classes_count` surfaced to the coordinator).
   - Student home data (`children`, `folders`, `vocab_words`, `study_cards`, `questions`, XP, home quizzes) is completely untouched, and parents/students keep existing certificates and safety-exit withdrawal controls.

---

## 5. Files Changed

### Backend & Auth
- `src/lib/teacher-classes.ts` — additive DDL/migration (`migrateClassesTable`, `migrateSchoolMemberships`), partial unique index, school state & request workflow (`getTeacherSchoolState`, `lookupSchoolByCode`, `requestJoinSchool`, `withdrawSchoolRequest`, `decideSchoolRequest`, `removeSchoolMember`, `leaveSchool`, `listSchoolPendingRequests`, `listSchoolMembers`), class archiving, and approved-school gating across all teacher functions.
- `src/lib/auth.ts` — added `requireApprovedSchoolTeacherSession()`.
- `src/app/api/teacher/school/route.ts` — full status, code lookup, join-request, withdraw, leave, coordinator decide/remove, and scoped overview endpoints.
- `src/app/api/teacher/class/route.ts` — enforced `requireApprovedSchoolTeacherSession()`.
- `src/app/api/teacher/members/[id]/route.ts` — enforced `requireApprovedSchoolTeacherSession()`.
- `src/app/api/teacher/quiz/route.ts` — enforced `requireApprovedSchoolTeacherSession()`.
- `src/app/api/teacher/quiz/[id]/route.ts` — enforced `requireApprovedSchoolTeacherSession()`.
- `src/app/api/teacher/schedules/route.ts` — enforced `requireApprovedSchoolTeacherSession()`.
- `src/app/api/teacher/competitions/route.ts` — enforced `requireApprovedSchoolTeacherSession()`.
- `src/app/api/teacher/certificates/route.ts` — enforced `requireApprovedSchoolTeacherSession()`.
- `src/app/api/teacher/report/route.ts` — enforced `requireApprovedSchoolTeacherSession()`.
- `src/app/api/teacher/report/csv/route.ts` — enforced `requireApprovedSchoolTeacherSession()`.

### UI (Arabic RTL, existing design tokens & dark mode)
- `src/app/teacher/page.tsx` — status-driven teacher screen (`none` with code lookup -> request confirm + secondary create-school option, `pending` with school name + «طلبك قيد المراجعة» + withdraw confirmation, `rejected`/`removed`/`left`/`withdrawn` banners + re-request form, `approved` full teacher UI with school pill); responsive 320px grid fix (`grid-cols-1 sm:grid-cols-3`).
- `src/components/teacher/Phase3Sections.tsx` — single-school card with «مغادرة المدرسة» confirmation, coordinator join-code card (request-only copy), coordinator pending requests list (teacher name, date, approve/reject, empty state), coordinator members list (aggregate counts, remove with confirmation, empty state), school honor board & aggregate comparisons.

### Tests & Test Config
- `vitest.config.ts` — added `@` -> `src` resolve alias so Vitest can test Next.js App Router route handlers directly.
- `src/lib/__tests__/teacher-school-membership.test.ts` (**new**, 8 tests) — end-to-end HTTP route + DB constraint + library permission tests covering flag OFF, one-school-per-teacher (route + raw SQLite `UNIQUE`), code lookup vs request-only, pending/none/rejected/removed/left blocking across all 10 teacher route files, approval unlocking work, immediate revocation & class archiving on removal/leaving without deleting accounts or student home data, cross-school manager isolation, and strict manager response-shape privacy assertions.
- `src/lib/__tests__/teacher-school-membership-migration.test.ts` (**new**, 2 tests) — legacy Phase-3 schema migration: pre-existing members become approved, unlinked classes attach, multi-school legacy teacher reduced to earliest with dropped-school classes archived, DB unique index enforced, and running migration twice is a complete no-op.
- **Intentional updates to existing teacher tests (justified by new rules)**:
  - `src/lib/__tests__/teacher-classes.test.ts` — gave `teacher-1` an approved school in setup because Rule 3 intentionally blocks class creation without an approved school membership.
  - `src/lib/__tests__/teacher-classes-phase2.test.ts` — gave `teacher-1` and `teacher-2` approved schools in setup for the same Rule 3 requirement.
  - `src/lib/__tests__/teacher-classes-phase3.test.ts` — replaced instant `joinSchool` with `requestJoinSchool` + `decideSchoolRequest` (Rule 2), gave test teachers approved schools before class creation (Rule 3), and adjusted outsider school assertions to match one-school-per-teacher (Rule 1).
  - `src/lib/__tests__/teacher-classes-migration.test.ts` — verified that a migrated Phase-1 teacher with no school has their legacy class preserved in DB while blocked from dashboard work until approved in a school (Rule 3), and works once approved.

---

## 6. Verification Results

### Tests (`npx vitest run --testTimeout=30000 --hookTimeout=30000 --maxWorkers=4`)
- **Result**: **77/77 test files passed — 711/711 tests passed** (701 baseline + 10 added; 0 failed, 0 skipped).

### Typecheck (`npx tsc --noEmit`)
- **Result**: **PASS** (exit code 0, 0 errors).

### Production Build (`npm run build`)
- **Result**: **PASS** (Next.js 16.5.1 Turbopack compiled in 7.1s, TypeScript 17.1s, 119/119 static pages generated, exit code 0).

### Responsive Horizontal Overflow Audit (Playwright + Chrome, isolated demo DB)
Scripted across **4 screens** (`teacher-no-school`, `teacher-pending`, `teacher-approved`, `manager`) × **4 viewports** (`320`, `390`, `768`, `1280`) × **2 color modes** (`light`, `dark`) = **32 checks**:
- **Result**: **32/32 checks passed — max horizontal overflow = `0px`** (`scrollWidth === clientWidth` at every viewport/mode).

### Visual Proof Screenshots (`school-shots/`, untracked — not committed)
Captured on isolated local demo DB (`TEACHER_CLASSES=1` only in demo process, invented demo data only):
1. `school-shots/teacher-no-school-390-light.png` — Teacher no-school / code-lookup request screen (390px light).
2. `school-shots/teacher-pending-390-light.png` — Pending state with school name, «طلبك قيد المراجعة», withdraw button (390px light).
3. `school-shots/teacher-pending-390-dark.png` — Pending state (390px dark).
4. `school-shots/teacher-approved-390-light.png` — Approved teacher home with school name badge (390px light).
5. `school-shots/manager-requests-390-light.png` — Manager pending requests list with a pending request + approve/reject buttons (390px light).
6. `school-shots/manager-members-390-light.png` — Manager members list with aggregate counts + remove button (390px light).
7. `school-shots/manager-requests-390-dark.png` — Manager requests & members view (390px dark).

All screenshots were visually inspected: clean RTL layout, readable contrast in light and dark mode, >=44px button targets, zero clipping or overflow.

---

## 7. Known Limits & Operational Notes
- **Coordinator creation**: Because no separate owner-side school-creation panel exists yet, an Abu-Hazem-approved teacher with no active/pending school can create a school and become its coordinator via the secondary «إنشاء مدرسة جديدة» option. If Abu Hazem later wants only the platform owner to create schools or appoint coordinators, that can be gated to `requireOwnerSession()` without changing the membership schema.
- **Coordinator departure**: A coordinator cannot leave a school while other approved teachers remain in it (prevents managerless schools); coordinator transfer/handover is not part of this scope.
- **Feature flag**: Remains **OFF** by default in code and `.env`; activation stays Abu Hazem's step in the admin tab or via `TEACHER_CLASSES=1`.
- **Playwright executable note**: Default `chromium_headless_shell-1259` was not downloaded in the local cache, so screenshots were captured using the locally installed Google Chrome (`channel="chrome"`) via `C:\Python314\python.exe`.


---

## Fix round (Muse review)

### Finding 1 — Closed school-creation / self-approval bypass (owner-only school creation & coordinator appointment)

1. **Server-side & library-level gating**:
   - `POST /api/teacher/school` (`action: "create"`) now unconditionally returns HTTP `403` (`code: "forbidden"`) and creates zero rows; `createSchool` is no longer imported or reachable from any teacher route.
   - Library-level `createSchool(owner, { name, coordinatorId })` in `src/lib/teacher-classes.ts` independently verifies against SQLite (`parents`) that the acting user has `role = 'owner'` and `status = 'active'` (returning `code: "forbidden"` otherwise), verifies that `coordinatorId` is an active Abu-Hazem-approved `teacher`, and enforces the one-school-per-teacher rule (`code: "conflict"` / HTTP `409` if the teacher already has an `approved` or `pending` school membership). Appointed coordinators receive `role = 'coordinator'`, `status = 'approved'`, `decided_by = owner.id`.
   - Feature flag stays **OFF** by default (`createSchool` and `POST /api/admin/schools` return `403` `code: "flag_off"` when disabled).
2. **Owner school management API & UI**:
   - Added `src/app/api/admin/schools/route.ts` gated by `requireOwnerSession()` (unauthenticated -> `401`, plain parent / approved teacher -> `403`):
     - `GET /api/admin/schools` returns `flag_enabled`, `schools` (school `name`, `coordinator_name`, `members_count`, `pending_requests_count`, `classes_count`, `join_code`, `code_active`), and `eligible_coordinators` (active approved teachers with no `approved` or `pending` school membership).
     - `POST /api/admin/schools` creates a school and appoints the selected eligible teacher as coordinator (`201`), returning `409` if the teacher already has an `approved` or `pending` membership.
   - Added the «إدارة المدارس والمنسقين» section to `src/components/parent/AdminParentsTab.tsx`: owner can create a school and appoint an eligible coordinator, see all schools with coordinator name, approved members count, pending requests count, and active classes count, and view/copy each school's join code to share with the coordinator/teachers. Reloads automatically when accounts are approved/converted or the feature flag toggles.
3. **Teacher no-school screen (`src/app/teacher/page.tsx`)**:
   - Removed «إنشاء مدرسة جديدة» button/form and unused state; replaced with clear Arabic guidance explaining that schools and coordinators are created only by the platform admin and instructing teachers to enter the join code from their school coordinator to request joining. Pending, rejected, removed, left, and withdrawn states remain intact.
4. **Coordinator-leave block (`src/lib/teacher-classes.ts`)**:
   - Coordinators still cannot leave while other approved teachers remain in the school (`409` `code: "conflict"`); updated the Arabic error message to instruct the coordinator to contact the platform admin («ما ينفعش تغادر المدرسة وأنت منسقها وفيه مدرسين معتمدين فيها. تواصل مع إدارة المنصة لتغيير المنسق أو إنهاء عضويتك»).

### Finding 2 — Fixed request date bidi / digit rendering

- Added `formatArabicDate()` in `src/lib/dates.ts` using `Intl.DateTimeFormat("ar-EG-u-nu-latn", { day: "numeric", month: "long", year: "numeric", timeZone: APP_TIME_ZONE })` (Western digits in Riyadh time, e.g. `16 ديسمبر 2026`, avoiding Readex Pro Eastern Arabic-Indic glyph distortion and matching every other numeric counter on the page).
- Wrapped `requested_at` dates in both `src/app/teacher/page.tsx` (pending state) and `src/components/teacher/Phase3Sections.tsx` (manager pending requests) with `<time dateTime={...}><bdi dir="rtl" className="inline-block tabular-nums">...</bdi></time>` for proper RTL bidi isolation in light and dark modes.

### Files Changed in Fix Round

- `src/lib/teacher-classes.ts` — owner-only `createSchool(owner, { name, coordinatorId })`, `listSchoolsForAdmin()`, `listEligibleCoordinatorsForAdmin()`, and updated coordinator-leave Arabic error pointing to platform admin.
- `src/lib/dates.ts` — added `formatArabicDate()` (`ar-EG-u-nu-latn`, `Asia/Riyadh`).
- `src/app/api/teacher/school/route.ts` — removed `createSchool` call; `action: "create"` now returns `403` (`code: "forbidden"`).
- `src/app/api/admin/schools/route.ts` (**new**) — owner-only `GET`/`POST` admin school management endpoints (`requireOwnerSession()`).
- `src/components/parent/AdminParentsTab.tsx` — added owner school list + create/appoint coordinator UI + join code copy.
- `src/app/teacher/page.tsx` — removed teacher create-school option, added platform-admin guidance, fixed `requested_at` bidi date rendering.
- `src/components/teacher/Phase3Sections.tsx` — fixed `requested_at` bidi date rendering.
- **Tests updated/added**:
  - `src/lib/__tests__/teacher-school-membership.test.ts` — added tests for plain teacher create-school (`403` + zero rows created), library-level non-owner rejection (`forbidden`), rejected teacher create-school bypass blocked (`403` + zero rows), non-owner blocked on `/api/admin/schools` (`401`/`403`), owner create + appoint coordinator (`201`, coordinator approved & decides requests while other teachers require approval), appointing a teacher with `approved` or `pending` membership (`409`), coordinator-leave error referencing platform admin, and `formatArabicDate()` Western-digit output.
  - **Intentional updates to existing test setups (justified by removing teacher self-create)**:
    - `src/lib/__tests__/teacher-classes.test.ts`, `src/lib/__tests__/teacher-classes-phase2.test.ts`, `src/lib/__tests__/teacher-classes-phase3.test.ts`, `src/lib/__tests__/teacher-classes-migration.test.ts` — updated test setup calls from `createSchool({ id: "teacher-*" }, ...)` to `createSchool({ id: "parent-owner" }, { name, coordinatorId })` because school creation is now intentionally restricted to the platform owner.

### Verification Results (Fix Round)

- **Tests** (`npx vitest run --testTimeout=30000 --hookTimeout=30000 --maxWorkers=4`): **PASS — 77/77 test files passed, 714/714 tests passed** (0 failed, 0 skipped).
- **Typecheck** (`npx tsc --noEmit`): **PASS** (exit code 0, 0 errors).
- **Production Build** (`npm run build`): **PASS** (Next.js 16.5.1 Turbopack compiled in 10.7s, TypeScript 20.1s, 119/119 static pages generated, exit code 0).
- **Responsive Horizontal Overflow Audit** (Playwright + local Chrome, isolated demo DB with `TEACHER_CLASSES=1` only in demo process): **5 screens** (`teacher-no-school`, `teacher-pending`, `teacher-approved`, `manager`, `admin-schools`) × **4 viewports** (`320`, `390`, `768`, `1280`) × **2 modes** (`light`, `dark`) = **40/40 checks passed, max horizontal overflow = `0px`**, zero assertion errors.
- **Visual Proof Screenshots (`school-shots/`, untracked — not committed)**:
  - Recaptured `school-shots/teacher-no-school-390-light.png` (verified «إنشاء مدرسة جديدة» removed; clear platform-admin Arabic explanation shown).
  - Recaptured `school-shots/teacher-pending-390-light.png` & `school-shots/teacher-pending-390-dark.png` (verified `تاريخ إرسال الطلب: 16 ديسمبر 2026` renders cleanly with zero digit flipping in light and dark).
  - Recaptured `school-shots/manager-requests-390-light.png` & `school-shots/manager-requests-390-dark.png` (verified `تاريخ الطلب: 16 ديسمبر 2026` renders cleanly in light and dark).
  - Added `school-shots/admin-schools-390-light.png` (verified owner «إدارة المدارس والمنسقين» section with school creation + eligible coordinator dropdown, school card with coordinator name, approved members count, pending requests count, active classes count, and join code with copy button).
