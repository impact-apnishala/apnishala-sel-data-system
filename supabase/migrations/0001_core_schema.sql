-- Initial application schema. Apply through the Apni Shala-owned Supabase project.
create extension if not exists pgcrypto;

create type public.user_role as enum ('facilitator', 'associate_programme_lead', 'programme_lead', 'admin', 'director', 'co_director');
create type public.student_status as enum ('active', 'dropout', 'pass_out');
create type public.record_status as enum ('active', 'inactive');
create type public.attendance_status as enum ('P', 'A', 'H');
create type public.delivery_status as enum ('completed', 'cancelled', 'rescheduled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  staff_id uuid,
  role public.user_role not null,
  status public.record_status not null default 'active',
  must_change_password boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.academic_years (
  id uuid primary key default gen_random_uuid(),
  label text not null unique check (label ~ '^[0-9]{4}-[0-9]{2}$'),
  start_date date not null,
  term_1_start date not null,
  term_2_start date,
  end_date date,
  status public.record_status not null default 'active',
  created_at timestamptz not null default now()
);

create table public.schools_partners (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  assigned_code varchar(3) not null unique check (assigned_code ~ '^[A-Z0-9]{3}$'),
  address text,
  map_location text,
  programme_start_date date,
  sel_transformation_phase text,
  coordinator_name text,
  coordinator_email text,
  coordinator_phone text,
  status public.record_status not null default 'active',
  created_at timestamptz not null default now()
);

create table public.school_grade_divisions (
  id uuid primary key default gen_random_uuid(),
  school_partner_id uuid not null references public.schools_partners(id),
  academic_year_id uuid not null references public.academic_years(id),
  grade smallint not null check (grade between 1 and 10),
  division text not null,
  status public.record_status not null default 'active',
  unique (school_partner_id, academic_year_id, grade, division)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  school_grade_division_id uuid not null unique references public.school_grade_divisions(id),
  group_name text not null,
  session_schedule text,
  status public.record_status not null default 'active'
);

create table public.user_school_partner_access (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  school_partner_id uuid not null references public.schools_partners(id),
  primary key (profile_id, school_partner_id)
);

create table public.user_group_access (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  group_id uuid not null references public.groups(id),
  primary key (profile_id, group_id)
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  student_uid text not null unique check (student_uid ~ '^[A-Z0-9]{3}-[0-9]{2}-[0-9]{4}-[0-9]{3}$'),
  name text not null,
  gender text not null check (gender in ('female', 'male', 'other')),
  enrollment_year smallint not null,
  status public.student_status not null default 'active',
  joining_date date,
  leaving_date date,
  created_at timestamptz not null default now()
);

-- Keeps historic grade/group membership intact during the 1 June annual rollover.
create table public.student_enrolments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id),
  group_id uuid not null references public.groups(id),
  academic_year_id uuid not null references public.academic_years(id),
  status public.student_status not null default 'active',
  unique (student_id, academic_year_id)
);

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  staff_uid text not null unique,
  name text not null,
  role public.user_role not null,
  work_email text not null unique,
  status public.record_status not null default 'active'
);

create table public.educators (
  id uuid primary key default gen_random_uuid(),
  educator_uid text not null unique,
  name text not null,
  phone text,
  email text,
  designation text,
  school_partner_id uuid not null references public.schools_partners(id),
  status public.record_status not null default 'active'
);

create table public.educator_groups (
  educator_id uuid not null references public.educators(id),
  group_id uuid not null references public.groups(id),
  primary key (educator_id, group_id)
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  session_uid text not null unique,
  group_id uuid not null references public.groups(id),
  session_date date not null,
  topic text,
  delivery_status public.delivery_status not null,
  reason text,
  created_at timestamptz not null default now()
);

create table public.session_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  student_enrolment_id uuid not null references public.student_enrolments(id),
  status public.attendance_status not null,
  unique (session_id, student_enrolment_id)
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);
