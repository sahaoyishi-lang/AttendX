# Project Specification: Multi-Tenant College Attendance Management Web App

## 1. Project Overview & Core Architecture Principles

Build a full-stack, multi-tenant web application for recording, verifying, and organizing college student attendance across three hierarchical roles: **Head of Department (HoD)**, **Teacher**, and **Student**.

### Non-Negotiable Engineering Principles
1. **Zero-Log Privacy & Minimal Database Footprint:**
   - The backend must **never** store GPS coordinates, IP addresses, hardware hashes, or device verification logs in PostgreSQL or persistent server logs.
   - All anti-proxy verification checks (geofencing, rotating code validation, and single-device/cross-browser locks) execute strictly in **ephemeral in-memory storage (Upstash Redis)** with automatic TTL expiration during an active attendance window.
   - Once a student's submission is verified as genuine, the database writes **only** a binary integer: `1` (Present) or `0` (Absent).
2. **Excel-Style UI with Relational Backend Storage:**
   - On the frontend, attendance records render in an interactive, Excel-like spreadsheet matrix.
   - On the backend, records are stored in normalized PostgreSQL tables (avoiding `.csv` file-lock corruption during concurrent classroom submissions) and exported to downloadable `.csv` files on demand.
3. **Persistent Browser Sessions:**
   - Users must remain logged in via persistent auth session caching so returning students and faculty land directly on their role dashboard without re-authenticating before every class.

---

## 2. Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router, TypeScript) + Tailwind CSS | Full-stack UI and API routes |
| **Spreadsheet Grid** | TanStack Table (`@tanstack/react-table`) | Excel-like attendance tables & client-side `.csv` export |
| **QR Generation & Scanning** | `qrcode.react` & `html5-qrcode` | Teacher QR display & mobile camera scanner |
| **Authentication** | Supabase Auth (or Firebase Auth) | Email/Password, Google OAuth, Microsoft Entra ID OAuth, persistent sessions |
| **Primary Database** | PostgreSQL (Supabase or Neon) | Normalized academic records & binary attendance bits (`1` / `0`) |
| **Ephemeral Security Cache** | Upstash Redis | In-memory 15s code seeds, live teacher coordinates, active device locks |
| **Hardware Device Binding** | WebAuthn (`@simplewebauthn/server`, `@simplewebauthn/browser`) + WebGL Hardware Hash | Ties student accounts to a physical device & blocks multi-browser proxies |
| **Validation** | Zod | Strict API and form input validation |
| **Deployment** | Vercel | Serverless hosting with mandatory HTTPS (required for GPS, Camera, and WebAuthn) |

---

## 3. Authentication & Multi-Role Onboarding

### 3.1 Login / Signup Screen (`/login`)
Provide three authentication options:
1. **Email ID & Password** (Sign Up / Sign In)
2. **Continue with Google** (Google OAuth)
3. **Continue with Microsoft** (Microsoft / Azure Entra ID OAuth)

**Post-Login Routing (`/auth/callback`):**
- Query the `users` table for the authenticated user ID.
- If no profile exists, redirect to `/onboarding`.
- If a profile exists, redirect immediately to `/dashboard/hod`, `/dashboard/teacher`, or `/dashboard/student`.

### 3.2 Profile Creation Screen (`/onboarding`)

#### Common Fields (All Roles)
- **Role:** Selector (`Student`, `Teacher`, `HoD`)
- **Full Name:** Text input (required)
- **Gender:** Dropdown (`Male`, `Female`, `Other`, `Prefer not to say`)
- **Email ID:** Auto-populated from the authenticated account and locked as **read-only**
- **Phone Number:** Numeric input with country code selector (default `+91`), used for direct WhatsApp chat links

#### Conditional Fields by Role

1. **Role = HoD:**
   - College Name (text input)
   - Affiliated University Name (text input)
   - Department Name (text input — the department they head)
   - **On Submit:** Create `users` and `departments` records, compute a normalized department slug, and generate a unique **8-digit uppercase alphanumeric Department ID code** (e.g., `CSE84K2P`).

2. **Role = Teacher:**
   - **No extra institution fields.** Teachers frequently work as guest or visiting faculty across multiple colleges and universities; institution association happens per classroom rather than per teacher account.

3. **Role = Student:**
   - College Name (text input)
   - Affiliated University Name (text input)
   - Department Name (text input)
   - **Stream Name:** Dropdown with options `Same as department` and `Other`.
     - If `Other` is selected, display a mandatory text box to enter the custom stream name.
     - If `Same as department` is selected, automatically store the entered Department Name as `stream_name`.
   - **Academic Year & Semester:** Strict dropdown menus (never manual text entry). Store `academic_year` (`1` to `4`) and `semester_term` (`1` or `2`) as integers and render strictly in the format:
     - `1st Year 1st Sem`, `1st Year 2nd Sem`
     - `2nd Year 1st Sem`, `2nd Year 2nd Sem`
     - `3rd Year 1st Sem`, `3rd Year 2nd Sem`
     - `4th Year 1st Sem`, `4th Year 2nd Sem`
     - *Never display cumulative labels like `3rd Year 5th Sem` or `2nd Year 4th Sem`.*
   - Class Roll Number (text/alphanumeric input)
   - College Registration Number (text/alphanumeric input)
   - Student ID / Admit Card Roll Number (text/alphanumeric input)
   - **On Submit (Device Binding):** Immediately prompt the student to register a **WebAuthn Passkey** using their smartphone's fingerprint sensor, face unlock, or screen lock PIN. Store only `webauthn_credential_id` and `webauthn_public_key` in the `users` table.

---

## 4. PostgreSQL Database Schema

Create `supabase/migrations/001_initial_schema.sql` with these 10 normalized tables and appropriate Row Level Security (RLS) policies:

```sql
-- 1. Core Users
CREATE TABLE users (
    id UUID PRIMARY KEY,
    role VARCHAR(10) CHECK (role IN ('HOD', 'TEACHER', 'STUDENT')) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    gender VARCHAR(25),
    email VARCHAR(150) UNIQUE NOT NULL,
    phone VARCHAR(20) NOT NULL,
    webauthn_credential_id TEXT,
    webauthn_public_key TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Departments (Created on HoD Registration)
CREATE TABLE departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dept_code CHAR(8) UNIQUE NOT NULL,
    hod_id UUID REFERENCES users(id) ON DELETE RESTRICT NOT NULL,
    college_name VARCHAR(150) NOT NULL,
    university_name VARCHAR(150) NOT NULL,
    department_name VARCHAR(120) NOT NULL,
    normalized_slug VARCHAR(450) UNIQUE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Student Academic Profiles
CREATE TABLE student_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    college_name VARCHAR(150) NOT NULL,
    university_name VARCHAR(150) NOT NULL,
    department_name VARCHAR(120) NOT NULL,
    stream_name VARCHAR(120) NOT NULL,
    academic_year SMALLINT CHECK (academic_year BETWEEN 1 AND 4) NOT NULL,
    semester_term SMALLINT CHECK (semester_term IN (1, 2)) NOT NULL,
    class_roll_no VARCHAR(50) NOT NULL,
    registration_no VARCHAR(80) NOT NULL,
    admit_card_no VARCHAR(80) NOT NULL
);

-- 4. Teacher-Department Authorization Bridge
CREATE TABLE department_teachers (
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(15) CHECK (status IN ('PENDING', 'APPROVED', 'REVOKED')) DEFAULT 'PENDING' NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (department_id, teacher_id)
);

-- 5. Classrooms
CREATE TABLE classrooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    classroom_code CHAR(8) UNIQUE NOT NULL,
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE NOT NULL,
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    stream_name VARCHAR(120) NOT NULL,
    academic_year SMALLINT CHECK (academic_year BETWEEN 1 AND 4) NOT NULL,
    semester_term SMALLINT CHECK (semester_term IN (1, 2)) NOT NULL,
    subject_code VARCHAR(30) NOT NULL,
    subject_name VARCHAR(120) NOT NULL,
    min_attendance_pct NUMERIC(5,2) DEFAULT 75.00 NOT NULL,
    is_active BOOLEAN DEFAULT FALSE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Classroom Enrollments
CREATE TABLE classroom_enrollments (
    classroom_id UUID REFERENCES classrooms(id) ON DELETE CASCADE,
    student_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(15) CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')) DEFAULT 'PENDING' NOT NULL,
    requested_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (classroom_id, student_id)
);

-- 7. Class Sessions (One row per lecture held)
CREATE TABLE class_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    classroom_id UUID REFERENCES classrooms(id) ON DELETE CASCADE NOT NULL,
    session_date DATE NOT NULL DEFAULT CURRENT_DATE,
    start_time TIME NOT NULL DEFAULT CURRENT_TIME,
    status VARCHAR(15) CHECK (status IN ('LIVE', 'COMPLETED')) DEFAULT 'LIVE' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Attendance Records (Zero-log binary storage: ~40 bytes per row)
CREATE TABLE attendance_records (
    session_id UUID REFERENCES class_sessions(id) ON DELETE CASCADE,
    student_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status SMALLINT CHECK (status IN (0, 1)) NOT NULL,
    PRIMARY KEY (session_id, student_id)
);

-- 9. Upcoming Class Schedules
CREATE TABLE class_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    classroom_id UUID REFERENCES classrooms(id) ON DELETE CASCADE NOT NULL,
    scheduled_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME,
    topic VARCHAR(200),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. Hierarchical Notifications
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    target_scope VARCHAR(15) CHECK (target_scope IN ('DEPARTMENT', 'STREAM', 'CLASSROOM')) NOT NULL,
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    stream_name VARCHAR(120),
    classroom_id UUID REFERENCES classrooms(id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## 5. Hierarchical Access Control & Approval Workflows

### 5.1 Teacher Classroom Creation & Two-Tier HoD Gate
1. Teacher clicks **Create a Classroom** on `/dashboard/teacher`.
2. **Department Linking:**
   - **Fast Path:** Teacher enters the HoD's **8-digit Department ID code**, which auto-fills and locks College Name, Affiliated University Name, and Department Name.
   - **Manual Path:** Teacher enters College Name, Affiliated University Name, and Department Name manually; backend generates `normalized_slug` (lowercase, trimmed, single-spaced) to match the registered HoD's department.
3. **Course Metadata:**
   - Stream Name dropdown (`Same as department`, `Other` with conditional text field)
   - Year & Semester dropdowns (`1st Year 1st Sem` through `4th Year 2nd Sem`)
   - Subject Code & Subject/Course Name
4. **Code Generation & Approval Rules:**
   - Generate a unique **8-digit uppercase alphanumeric Classroom ID code** (e.g., `CS301X9A`).
   - Check `department_teachers` for `(department_id, teacher_id)`:
     - **First time in this department:** Insert `status = 'PENDING'`, set `classrooms.is_active = false`, and push an approval notification to the HoD.
     - **Previously approved (`status = 'APPROVED'`):** Set `classrooms.is_active = true` immediately—no further HoD approval is needed for subsequent classrooms in that department.
     - **Revoked (`status = 'REVOKED'`):** Reject classroom creation with an authorization error.

### 5.2 HoD Governance Controls
- **First-Time Teacher Approval:** Approve or reject pending faculty requests. Approving updates `department_teachers.status = 'APPROVED'` and sets their pending classroom `is_active = true`.
- **Teacher Revocation:** At any time, the HoD can revoke a teacher's permission (`status = 'REVOKED'`), blocking them from creating new classrooms in the department.
- **Classroom Deletion:** HoD can permanently delete any classroom within their department (with a confirmation dialog).

### 5.3 Student Classroom Enrollment
1. Student clicks **Join a Classroom** and enters the **8-digit Classroom ID code**.
2. Verify the classroom exists and `is_active = true`, then insert into `classroom_enrollments` with `status = 'PENDING'`.
3. Teacher sees a **Pending Requests** queue showing the student's Full Name, Class Roll Number, College Registration Number, Student ID / Admit Card Roll Number, Year/Semester, and Stream.
4. Teacher individually approves or rejects each student. Only `APPROVED` students appear in the attendance grid and can submit live attendance.

---

## 6. Role-Based Dashboards

### 6.1 HoD Dashboard (`/dashboard/hod`)
- **Department Header Card:** Displays College, University, Department Name, and the **8-digit Department ID code** with a copy button.
- **Hierarchical Record Explorer:** Cascading filter drill-down strictly ordered as:
  `Stream` -> `Student Name (or All Students)` -> `Year` -> `Semester` -> `Subject`
  Renders the corresponding Excel-style attendance sheet (read-only) with attendance counts, percentages, and red/green eligibility colors.
- **Faculty & Classroom Management:**
  - Pending Teacher Approval queue (Approve / Reject)
  - Active Faculty directory with Revoke / Restore access toggle
  - Department Classrooms table with Delete action
- **Targeted Notification Broadcaster:** Push announcements scoped to:
  1. Entire Department
  2. Specific Stream
  3. Specific Classroom

### 6.2 Teacher Dashboard (`/dashboard/teacher`)
- **My Classrooms Grid:** Cards showing Subject Name, Subject Code, Institution/Department, Year/Semester, Approved Student Count, Pending Requests count badge, and copyable **8-digit Classroom ID**.
- **Classroom Detail View:**
  - **Take Attendance Button:** Opens the live QR + 6-digit rotating code modal.
  - **Excel-Style Attendance Sheet (TanStack Table):**
    - Columns: `Class Roll No` | `Student Name` | `[Date 1]` | `[Date 2]` | `...` | `Total Present` | `Attendance %`
    - Cells display `1` (present) or `0` (absent), with click-to-toggle manual override for teachers.
    - **Minimum Attendance Threshold Input:** Editable percentage (default `75%`). Any student strictly below this percentage has their percentage highlighted **Red**; at or above is highlighted **Green**.
    - **Export `.csv` Button:** Generates and downloads a formatted `.csv` file client-side from the active table state.
  - **Direct WhatsApp Contact:** Every student row includes a WhatsApp button opening `https://wa.me/<sanitized_phone>?text=<encoded_message>` in a new tab/app so the teacher lands directly in that student's WhatsApp chat.
  - **Pending Student Approvals Tab:** Individual Approve / Reject actions with full student credentials.
  - **Class Schedule Creator:** Form (Date, Start Time, End Time, Topic) that creates a schedule entry and notifies every approved student in the classroom.
  - **Classroom Announcement Form:** Push custom notifications to all students in that classroom.

### 6.3 Student Dashboard (`/dashboard/student`)
- **Top Landing CTA (First Thing Visible):**
  - Prominent **Scan QR Code** button at the top of the home screen.
  - Clicking it requests precise GPS permission *before* opening the camera viewfinder so OS popups do not interrupt scanning.
  - Directly beneath the camera viewfinder, display an inline fallback input: **Enter 6-Digit Code Manually**.
  - After scanning or typing the code, transition to a confirmation screen showing the Subject Name and a **"Mark my attendance"** button.
- **Upcoming Classes Section:** Chronological feed of scheduled classes across all joined classrooms (Subject, Date, Start/End Time, Topic).
- **Join a Classroom Input:** Enter an 8-digit Classroom ID code to submit a join request.
- **My Classrooms & Full Attendance Sheet:** List of joined (and pending) classrooms. Opening a joined classroom displays the Excel-style attendance matrix showing all classmates' attendance records (`1`/`0`), totals, percentages, and red/green eligibility colors—matching the teacher view (read-only).
- **Notifications Feed:** Chronological feed of schedule alerts, teacher announcements, and HoD broadcasts.

---

## 7. Live Attendance & Zero-Log Anti-Proxy Security Pipeline

Because mobile browsers block websites from reading hardware IMEI numbers and MAC addresses—and campus Wi-Fi / mobile carrier CGNAT assigns shared, rotating public IPv4 addresses—anti-proxy verification uses **WebAuthn hardware passkeys**, **cross-browser WebGL hardware hashing**, **15-second HMAC codes**, and **25-meter Haversine geofencing** inside ephemeral Redis memory.

### 7.1 Step 1: Teacher Starts Session (`POST /api/attendance/start`)
1. Teacher browser fetches high-accuracy GPS (`enableHighAccuracy: true`) and sends `{ classroom_id, teacher_lat, teacher_lng }`.
2. Backend creates a row in PostgreSQL `class_sessions` (`status = 'LIVE'`).
3. Backend generates a random 32-byte `secret_seed` and writes to Upstash Redis with a **15-minute TTL**:
   - Key: `live_session:{session_id}`
   - Value: `{ classroom_id, teacher_lat, teacher_lng, secret_seed }`
4. Teacher UI polls `GET /api/attendance/code?session_id=...` (or syncs via server timestamp) to render:
   - QR code encoding `{"sid":"<session_id>","code":"<6_digit_code>"}`
   - Plain-text **6-digit uppercase alphanumeric code**
   - 15-second visual countdown bar
   - Both code and QR refresh every **15 seconds** via time-stepped HMAC-SHA256 (`step = Math.floor(Date.now() / 15000)`).

### 7.2 Step 2: Student Submits Attendance (`POST /api/attendance/mark`)
When the student taps **"Mark my attendance"**, the client gathers and sends:
1. `session_id` (or resolves active session via the typed 6-digit code) and `code`
2. Live GPS coordinates: `student_lat`, `student_lng`, `gps_accuracy`
3. **WebAuthn Assertion** (`navigator.credentials.get()`) proving the student physically holds their registered phone
4. **Cross-Browser Hardware Hash** (client-side SHA-256 of deterministic properties that stay identical across Chrome, Brave, Edge, and Safari on the same physical device):
   `SHA256(screen.width + "x" + screen.height + "|" + devicePixelRatio + "|" + hardwareConcurrency + "|" + platform + "|" + webglUnmaskedRenderer)`

### 7.3 Step 3: Ephemeral In-Memory Validation (Zero DB Writes Until All Checks Pass)
The API route validates strictly in this order:
1. **Active Session Check:** Fetch `live_session:{session_id}` from Redis. Reject if missing or expired.
2. **Exact Classroom Enrollment Check:** Confirm the authenticated `student_id` has `status = 'APPROVED'` in `classroom_enrollments` for `live_session.classroom_id`. Guarantees zero cross-department or cross-classroom attendance marking.
3. **15-Second Rotating Code Check:** Compute valid 6-digit HMAC codes for `currentStep` and `currentStep - 1` (30-second total acceptance window so students scanning at second 14 do not fail due to network latency). Reject if neither matches.
4. **25-Meter Geofence Check:** Compute great-circle distance $d$ in meters via the Haversine formula:
   $$d = 2R \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_T)\cos(\phi_S)\sin^2\left(\frac{\Delta\lambda}{2}\right)}\right)$$
   where $R = 6{,}371{,}000\text{ m}$. Reject if $d > 25\text{ m}$ (allow an indoor GPS drift buffer up to $40\text{ m}$ only when `gps_accuracy > 15`).
5. **WebAuthn Signature Check:** Verify the cryptographic assertion against `users.webauthn_public_key`. Blocks logging in on a friend's device.
6. **Single-Device / Cross-Browser Lock:** Check Redis Set `used_devices:{session_id}`. If either `hardware_hash` or `webauthn_credential_id` already exists in the set, reject immediately—blocking a student from opening a second browser or switching accounts on the same phone to proxy a classmate.

### 7.4 Step 4: Commit Binary Record & Purge Telemetry
- **On Pass:**
  1. Upsert `(session_id, student_id, 1)` into PostgreSQL `attendance_records`.
  2. Add `hardware_hash` and `webauthn_credential_id` to Redis Set `used_devices:{session_id}` (TTL 15 minutes).
  3. Discard all GPS coordinates and device metadata from memory immediately.
- **On Session End (`POST /api/attendance/end`):**
  1. Set `class_sessions.status = 'COMPLETED'`.
  2. Bulk-insert `(session_id, student_id, 0)` into `attendance_records` for every approved student in that classroom who does not already have a `1` for this session.
  3. Delete `live_session:{session_id}` and `used_devices:{session_id}` from Redis.

---

## 8. Edge Cases & Production Safeguards

1. **Lost or Replaced Phone (Device Reset Flow):**
   - Provide a **Request Device Reset** button on the student profile/login screen.
   - Sends a reset request alert to their classroom teachers; when any approved teacher clicks **Approve Reset**, clear `webauthn_credential_id` and `webauthn_public_key` in `users` so the student can bind their new phone on next login.
2. **Semester Rollover Promotion:**
   - Include a **Promote to Next Semester** action for students and HoDs that advances `(academic_year, semester_term)` cleanly (`1st Year 1st Sem` -> `1st Year 2nd Sem` -> `2nd Year 1st Sem`, etc.) without re-entering registration or roll numbers.
3. **Manual 6-Digit Code Lookup:**
   - When a student types a 6-digit code manually (instead of scanning a QR containing `session_id`), look up the active `LIVE` session across the student's approved classrooms and match the 6-digit HMAC code against those active sessions so students never have to type a long session UUID.
4. **Department Name Normalization:**
   - Normalize `college_name`, `university_name`, and `department_name` via `trim().toLowerCase().replace(/\s+/g, ' ')` when generating `normalized_slug` so teachers who skip the 8-digit HoD code still connect accurately to the right department.

---

## 9. Directory & API Architecture

```text
/src
  /app
    /login/page.tsx
    /auth/callback/route.ts
    /onboarding/page.tsx
    /dashboard
      /hod/page.tsx
      /teacher/page.tsx
      /teacher/classroom/[id]/page.tsx
      /student/page.tsx
      /student/classroom/[id]/page.tsx
    /api
      /onboarding/route.ts
      /webauthn
        /register-options/route.ts
        /register-verify/route.ts
        /auth-options/route.ts
        /auth-verify/route.ts
        /reset-request/route.ts
      /classrooms
        /route.ts                     (POST create, GET list)
        /join/route.ts                (POST student join via 8-digit code)
        /[id]/route.ts                (GET details, PATCH threshold, DELETE by HoD)
      /hod
        /teachers/approve/route.ts
        /teachers/revoke/route.ts
        /explorer/route.ts            (Stream -> Name -> Year -> Sem -> Subject query)
      /teacher
        /enrollments/route.ts         (PATCH individual student approve/reject)
      /attendance
        /start/route.ts               (POST start live session in Redis)
        /code/route.ts                (GET current 15s rotating code + QR payload)
        /mark/route.ts                (POST zero-log verification -> write 1)
        /end/route.ts                 (POST write 0 for absentees & purge Redis)
        /override/route.ts            (PATCH manual teacher 1/0 toggle)
      /schedules/route.ts             (POST create schedule + trigger notification)
      /notifications/route.ts         (GET feed, POST scoped broadcast)
  /components
    /AttendanceSpreadsheet.tsx        (TanStack Table + Red/Green threshold + CSV export + WhatsApp)
    /TeacherAttendanceModal.tsx       (Live QR + 6-digit code + 15s timer)
    /StudentScannerModal.tsx          (GPS pre-check + QR camera + manual 6-digit fallback + Mark CTA)
  /lib
    /supabase/client.ts
    /supabase/server.ts
    /redis.ts
    /security
      /hmacCode.ts                    (15s rotating 6-digit alphanumeric TOTP)
      /geofence.ts                    (Haversine 25m distance verifier)
      /hardwareHash.ts                (Client-side WebGL + hardware SHA-256 hash)
    /csvExport.ts
```

---

## 10. Environment Variables (`.env.example`)

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

WEBAUTHN_RP_NAME="College Attendance Portal"
WEBAUTHN_RP_ID=localhost
WEBAUTHN_ORIGIN=http://localhost:3000
```