-- Break RLS infinite recursion between classrooms and classroom_enrollments.
-- Students only need to view active classrooms; their own enrollments are covered by classroom_enrollments policies.

DROP POLICY IF EXISTS "Authenticated students can view active classrooms" ON classrooms;

CREATE POLICY "Authenticated students can view active classrooms"
    ON classrooms FOR SELECT
    TO authenticated
    USING (is_active = TRUE);
