-- Remove self-referential RLS policy on classroom_enrollments that caused
-- PostgreSQL infinite recursion (42P17) when querying classroom_enrollments.

DROP POLICY IF EXISTS "Approved students can view approved classmates in same classroom" ON classroom_enrollments;
