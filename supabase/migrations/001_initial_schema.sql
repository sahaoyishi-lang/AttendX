-- AttendX Initial PostgreSQL Schema & Row Level Security (RLS) Policies
-- Zero-Log Privacy: No GPS coordinates, IP addresses, or device logs are stored in PostgreSQL.

-- ============================================================================
-- 1. Core Users
-- ============================================================================
CREATE TABLE users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role VARCHAR(10) CHECK (role IN ('HOD', 'TEACHER', 'STUDENT')) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    gender VARCHAR(25),
    email VARCHAR(150) UNIQUE NOT NULL,
    phone VARCHAR(20) NOT NULL,
    webauthn_credential_id TEXT,
    webauthn_public_key TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 2. Departments (Created on HoD Registration)
-- ============================================================================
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

-- ============================================================================
-- 3. Student Academic Profiles
-- ============================================================================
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

-- ============================================================================
-- 4. Teacher-Department Authorization Bridge
-- ============================================================================
CREATE TABLE department_teachers (
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(15) CHECK (status IN ('PENDING', 'APPROVED', 'REVOKED')) DEFAULT 'PENDING' NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (department_id, teacher_id)
);

-- ============================================================================
-- 5. Classrooms
-- ============================================================================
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

-- ============================================================================
-- 6. Classroom Enrollments
-- ============================================================================
CREATE TABLE classroom_enrollments (
    classroom_id UUID REFERENCES classrooms(id) ON DELETE CASCADE,
    student_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(15) CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')) DEFAULT 'PENDING' NOT NULL,
    requested_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (classroom_id, student_id)
);

-- ============================================================================
-- 7. Class Sessions (One row per lecture held)
-- ============================================================================
CREATE TABLE class_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    classroom_id UUID REFERENCES classrooms(id) ON DELETE CASCADE NOT NULL,
    session_date DATE NOT NULL DEFAULT CURRENT_DATE,
    start_time TIME NOT NULL DEFAULT CURRENT_TIME,
    status VARCHAR(15) CHECK (status IN ('LIVE', 'COMPLETED')) DEFAULT 'LIVE' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 8. Attendance Records (Zero-log binary storage: 1 = Present, 0 = Absent)
-- ============================================================================
CREATE TABLE attendance_records (
    session_id UUID REFERENCES class_sessions(id) ON DELETE CASCADE,
    student_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status SMALLINT CHECK (status IN (0, 1)) NOT NULL,
    PRIMARY KEY (session_id, student_id)
);

-- ============================================================================
-- 9. Upcoming Class Schedules
-- ============================================================================
CREATE TABLE class_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    classroom_id UUID REFERENCES classrooms(id) ON DELETE CASCADE NOT NULL,
    scheduled_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME,
    topic VARCHAR(200),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 10. Hierarchical Notifications
-- ============================================================================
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

-- ============================================================================
-- Performance Indexes
-- ============================================================================
CREATE INDEX idx_departments_hod_id ON departments(hod_id);
CREATE INDEX idx_classrooms_department_id ON classrooms(department_id);
CREATE INDEX idx_classrooms_teacher_id ON classrooms(teacher_id);
CREATE INDEX idx_classroom_enrollments_student_id ON classroom_enrollments(student_id);
CREATE INDEX idx_class_sessions_classroom_id ON class_sessions(classroom_id);
CREATE INDEX idx_attendance_records_student_id ON attendance_records(student_id);
CREATE INDEX idx_class_schedules_classroom_id ON class_schedules(classroom_id);
CREATE INDEX idx_notifications_department_id ON notifications(department_id);
CREATE INDEX idx_notifications_classroom_id ON notifications(classroom_id);

-- ============================================================================
-- Enable Row Level Security (RLS)
-- ============================================================================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE department_teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE classroom_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- RLS Policies: users
-- ============================================================================
CREATE POLICY "Users can view own profile"
    ON users FOR SELECT
    USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
    ON users FOR INSERT
    WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile"
    ON users FOR UPDATE
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

CREATE POLICY "HoDs can view teachers and students in their department"
    ON users FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM departments d
            JOIN department_teachers dt ON dt.department_id = d.id
            WHERE d.hod_id = auth.uid() AND dt.teacher_id = users.id
        )
        OR EXISTS (
            SELECT 1 FROM departments d
            JOIN classrooms c ON c.department_id = d.id
            JOIN classroom_enrollments ce ON ce.classroom_id = c.id
            WHERE d.hod_id = auth.uid() AND ce.student_id = users.id
        )
    );

CREATE POLICY "Teachers can view students enrolled in their classrooms"
    ON users FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM classrooms c
            JOIN classroom_enrollments ce ON ce.classroom_id = c.id
            WHERE c.teacher_id = auth.uid() AND ce.student_id = users.id
        )
    );

CREATE POLICY "Approved classmates and teachers can view classroom members"
    ON users FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM classroom_enrollments my_ce
            JOIN classroom_enrollments peer_ce ON peer_ce.classroom_id = my_ce.classroom_id
            WHERE my_ce.student_id = auth.uid()
              AND my_ce.status = 'APPROVED'
              AND peer_ce.student_id = users.id
              AND peer_ce.status = 'APPROVED'
        )
        OR EXISTS (
            SELECT 1 FROM classroom_enrollments my_ce
            JOIN classrooms c ON c.id = my_ce.classroom_id
            WHERE my_ce.student_id = auth.uid()
              AND my_ce.status = 'APPROVED'
              AND c.teacher_id = users.id
        )
    );

-- ============================================================================
-- RLS Policies: departments
-- ============================================================================
CREATE POLICY "Authenticated users can view departments"
    ON departments FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "HoDs can create their department"
    ON departments FOR INSERT
    WITH CHECK (auth.uid() = hod_id);

CREATE POLICY "HoDs can update their own department"
    ON departments FOR UPDATE
    USING (auth.uid() = hod_id)
    WITH CHECK (auth.uid() = hod_id);

-- ============================================================================
-- RLS Policies: student_profiles
-- ============================================================================
CREATE POLICY "Students can manage own profile"
    ON student_profiles FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Teachers can view profiles of students in their classrooms"
    ON student_profiles FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM classrooms c
            JOIN classroom_enrollments ce ON ce.classroom_id = c.id
            WHERE c.teacher_id = auth.uid() AND ce.student_id = student_profiles.user_id
        )
    );

CREATE POLICY "Approved classmates can view peer student profiles"
    ON student_profiles FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM classroom_enrollments my_ce
            JOIN classroom_enrollments peer_ce ON peer_ce.classroom_id = my_ce.classroom_id
            WHERE my_ce.student_id = auth.uid()
              AND my_ce.status = 'APPROVED'
              AND peer_ce.student_id = student_profiles.user_id
              AND peer_ce.status = 'APPROVED'
        )
    );

CREATE POLICY "HoDs can view profiles of students in their department"
    ON student_profiles FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM departments d
            JOIN classrooms c ON c.department_id = d.id
            JOIN classroom_enrollments ce ON ce.classroom_id = c.id
            WHERE d.hod_id = auth.uid() AND ce.student_id = student_profiles.user_id
        )
    );

-- ============================================================================
-- RLS Policies: department_teachers
-- ============================================================================
CREATE POLICY "Teachers can view own department links"
    ON department_teachers FOR SELECT
    USING (auth.uid() = teacher_id);

CREATE POLICY "Teachers can request department link"
    ON department_teachers FOR INSERT
    WITH CHECK (auth.uid() = teacher_id AND status = 'PENDING');

CREATE POLICY "HoDs can view and manage teachers in their department"
    ON department_teachers FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM departments d
            WHERE d.id = department_teachers.department_id AND d.hod_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM departments d
            WHERE d.id = department_teachers.department_id AND d.hod_id = auth.uid()
        )
    );

-- ============================================================================
-- RLS Policies: classrooms
-- ============================================================================
CREATE POLICY "Teachers can manage own classrooms"
    ON classrooms FOR ALL
    USING (auth.uid() = teacher_id)
    WITH CHECK (auth.uid() = teacher_id);

CREATE POLICY "HoDs can view, update, and delete classrooms in their department"
    ON classrooms FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM departments d
            WHERE d.id = classrooms.department_id AND d.hod_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM departments d
            WHERE d.id = classrooms.department_id AND d.hod_id = auth.uid()
        )
    );

CREATE POLICY "Authenticated students can view active classrooms"
    ON classrooms FOR SELECT
    TO authenticated
    USING (
        is_active = TRUE
        OR EXISTS (
            SELECT 1 FROM classroom_enrollments ce
            WHERE ce.classroom_id = classrooms.id AND ce.student_id = auth.uid()
        )
    );

-- ============================================================================
-- RLS Policies: classroom_enrollments
-- ============================================================================
CREATE POLICY "Students can view own enrollments"
    ON classroom_enrollments FOR SELECT
    USING (auth.uid() = student_id);

CREATE POLICY "Approved students can view approved classmates in same classroom"
    ON classroom_enrollments FOR SELECT
    USING (
        status = 'APPROVED'
        AND EXISTS (
            SELECT 1 FROM classroom_enrollments my_ce
            WHERE my_ce.classroom_id = classroom_enrollments.classroom_id
              AND my_ce.student_id = auth.uid()
              AND my_ce.status = 'APPROVED'
        )
    );

CREATE POLICY "Students can request classroom enrollment"
    ON classroom_enrollments FOR INSERT
    WITH CHECK (auth.uid() = student_id AND status = 'PENDING');

CREATE POLICY "Teachers can view and manage enrollments in their classrooms"
    ON classroom_enrollments FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM classrooms c
            WHERE c.id = classroom_enrollments.classroom_id AND c.teacher_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM classrooms c
            WHERE c.id = classroom_enrollments.classroom_id AND c.teacher_id = auth.uid()
        )
    );

CREATE POLICY "HoDs can view enrollments in their department"
    ON classroom_enrollments FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM classrooms c
            JOIN departments d ON d.id = c.department_id
            WHERE c.id = classroom_enrollments.classroom_id AND d.hod_id = auth.uid()
        )
    );

-- ============================================================================
-- RLS Policies: class_sessions
-- ============================================================================
CREATE POLICY "Teachers can manage sessions for their classrooms"
    ON class_sessions FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM classrooms c
            WHERE c.id = class_sessions.classroom_id AND c.teacher_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM classrooms c
            WHERE c.id = class_sessions.classroom_id AND c.teacher_id = auth.uid()
        )
    );

CREATE POLICY "Approved students can view sessions in their classrooms"
    ON class_sessions FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM classroom_enrollments ce
            WHERE ce.classroom_id = class_sessions.classroom_id
              AND ce.student_id = auth.uid()
              AND ce.status = 'APPROVED'
        )
    );

CREATE POLICY "HoDs can view sessions in their department"
    ON class_sessions FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM classrooms c
            JOIN departments d ON d.id = c.department_id
            WHERE c.id = class_sessions.classroom_id AND d.hod_id = auth.uid()
        )
    );

-- ============================================================================
-- RLS Policies: attendance_records
-- ============================================================================
CREATE POLICY "Teachers can manage attendance records for their classrooms"
    ON attendance_records FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM class_sessions cs
            JOIN classrooms c ON c.id = cs.classroom_id
            WHERE cs.id = attendance_records.session_id AND c.teacher_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM class_sessions cs
            JOIN classrooms c ON c.id = cs.classroom_id
            WHERE cs.id = attendance_records.session_id AND c.teacher_id = auth.uid()
        )
    );

CREATE POLICY "Approved students can view attendance matrix for their classrooms"
    ON attendance_records FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM class_sessions cs
            JOIN classroom_enrollments ce ON ce.classroom_id = cs.classroom_id
            WHERE cs.id = attendance_records.session_id
              AND ce.student_id = auth.uid()
              AND ce.status = 'APPROVED'
        )
    );

CREATE POLICY "HoDs can view attendance records in their department"
    ON attendance_records FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM class_sessions cs
            JOIN classrooms c ON c.id = cs.classroom_id
            JOIN departments d ON d.id = c.department_id
            WHERE cs.id = attendance_records.session_id AND d.hod_id = auth.uid()
        )
    );

-- ============================================================================
-- RLS Policies: class_schedules
-- ============================================================================
CREATE POLICY "Teachers can manage schedules for their classrooms"
    ON class_schedules FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM classrooms c
            WHERE c.id = class_schedules.classroom_id AND c.teacher_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM classrooms c
            WHERE c.id = class_schedules.classroom_id AND c.teacher_id = auth.uid()
        )
    );

CREATE POLICY "Approved students can view schedules for their classrooms"
    ON class_schedules FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM classroom_enrollments ce
            WHERE ce.classroom_id = class_schedules.classroom_id
              AND ce.student_id = auth.uid()
              AND ce.status = 'APPROVED'
        )
    );

CREATE POLICY "HoDs can view schedules in their department"
    ON class_schedules FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM classrooms c
            JOIN departments d ON d.id = c.department_id
            WHERE c.id = class_schedules.classroom_id AND d.hod_id = auth.uid()
        )
    );

-- ============================================================================
-- RLS Policies: notifications
-- ============================================================================
CREATE POLICY "Users can view notifications sent by them"
    ON notifications FOR SELECT
    USING (auth.uid() = sender_id);

CREATE POLICY "HoDs can broadcast notifications in their department"
    ON notifications FOR INSERT
    WITH CHECK (
        auth.uid() = sender_id
        AND EXISTS (
            SELECT 1 FROM departments d
            WHERE d.id = notifications.department_id AND d.hod_id = auth.uid()
        )
    );

CREATE POLICY "Teachers can broadcast classroom notifications"
    ON notifications FOR INSERT
    WITH CHECK (
        auth.uid() = sender_id
        AND target_scope = 'CLASSROOM'
        AND EXISTS (
            SELECT 1 FROM classrooms c
            WHERE c.id = notifications.classroom_id AND c.teacher_id = auth.uid()
        )
    );

CREATE POLICY "Students can view notifications for their classrooms, stream, or department"
    ON notifications FOR SELECT
    USING (
        (
            target_scope = 'CLASSROOM'
            AND EXISTS (
                SELECT 1 FROM classroom_enrollments ce
                WHERE ce.classroom_id = notifications.classroom_id
                  AND ce.student_id = auth.uid()
                  AND ce.status = 'APPROVED'
            )
        )
        OR (
            target_scope = 'STREAM'
            AND EXISTS (
                SELECT 1 FROM classroom_enrollments ce
                JOIN classrooms c ON c.id = ce.classroom_id
                WHERE c.department_id = notifications.department_id
                  AND c.stream_name = notifications.stream_name
                  AND ce.student_id = auth.uid()
                  AND ce.status = 'APPROVED'
            )
        )
        OR (
            target_scope = 'DEPARTMENT'
            AND EXISTS (
                SELECT 1 FROM classroom_enrollments ce
                JOIN classrooms c ON c.id = ce.classroom_id
                WHERE c.department_id = notifications.department_id
                  AND ce.student_id = auth.uid()
                  AND ce.status = 'APPROVED'
            )
        )
    );

CREATE POLICY "Teachers can view department and stream notifications"
    ON notifications FOR SELECT
    USING (
        target_scope IN ('DEPARTMENT', 'STREAM')
        AND EXISTS (
            SELECT 1 FROM department_teachers dt
            WHERE dt.department_id = notifications.department_id
              AND dt.teacher_id = auth.uid()
              AND dt.status = 'APPROVED'
        )
    );
