-- ============================================================
-- MediLog MVP — Supabase schema + demo seed
-- Run in Supabase SQL editor (or `supabase db reset` locally).
-- The same demo data exists in lib/seed.ts as the no-Supabase fallback.
-- ============================================================

create extension if not exists "pgcrypto";

-- ---- Patients ----
create table if not exists patients (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  age int,
  blood_type text,
  created_at timestamptz not null default now()
);

-- ---- Documents (prescription / lab_report / other) ----
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid references patients(id) on delete cascade,
  document_type text not null check (document_type in ('prescription', 'lab_report', 'other')),
  title text,
  document_date date,
  doctor_or_lab_name text,
  diagnosis_or_summary text,
  image_url text,
  raw_text text,
  extracted_json jsonb,
  confidence_note text,
  source text not null default 'seed' check (source in ('seed', 'upload', 'telegram')),
  created_at timestamptz not null default now()
);

create index if not exists documents_patient_idx on documents (patient_id);
create index if not exists documents_date_idx on documents (document_date desc);

-- ---- Medications ----
create table if not exists medications (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references documents(id) on delete cascade,
  name text not null,
  dosage text,
  frequency text,
  duration text,
  created_at timestamptz not null default now()
);

create index if not exists medications_document_idx on medications (document_id);

-- ---- Lab results ----
create table if not exists lab_results (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references documents(id) on delete cascade,
  test_name text not null,
  value text,
  unit text,
  reference_range text,
  status text check (status in ('normal', 'borderline', 'high', 'low')),
  test_date date,
  created_at timestamptz not null default now()
);

create index if not exists lab_results_document_idx on lab_results (document_id);

-- ============================================================
-- Seed: demo patient "Rajan, 58" (Type 2 Diabetes + Hypertension)
-- 5 records: 2 prescriptions + 3 lab reports.
-- ============================================================

insert into patients (id, full_name, age, blood_type)
values ('00000000-0000-0000-0000-000000000001', 'Rajan', 58, 'B+')
on conflict (id) do nothing;

-- Documents
insert into documents (id, patient_id, document_type, title, document_date, doctor_or_lab_name, diagnosis_or_summary, source)
values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'prescription', 'Initial Prescription', '2025-01-10', 'Dr. Anitha Sharma, City Clinic', 'Type 2 Diabetes Mellitus', 'seed'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'lab_report', 'HbA1c & Fasting Glucose', '2025-04-15', 'Apollo Diagnostics', 'Poor glycemic control — HbA1c above target', 'seed'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'prescription', 'Follow-up Prescription', '2025-05-02', 'Dr. Anitha Sharma, City Clinic', 'Type 2 Diabetes Mellitus with Hypertension', 'seed'),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'lab_report', 'Glycemic + Lipid Panel', '2025-08-20', 'Apollo Diagnostics', 'Improved glycemic control; dyslipidemia noted', 'seed'),
  ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'lab_report', 'HbA1c & Fasting Glucose Follow-up', '2025-12-01', 'Apollo Diagnostics', 'Glycemic control improving', 'seed')
on conflict (id) do nothing;

-- Medications
insert into medications (id, document_id, name, dosage, frequency, duration)
values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Metformin', '500 mg', 'Twice daily (BD)', 'Ongoing'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Atorvastatin', '10 mg', 'Once daily at night (OD)', 'Ongoing'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'Metformin', '500 mg', 'Twice daily (BD)', 'Continue'),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000003', 'Glimepiride', '1 mg', 'Once daily (OD) morning', '30 days'),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000003', 'Amlodipine', '5 mg', 'Once daily (OD)', 'Ongoing')
on conflict (id) do nothing;

-- Lab results
insert into lab_results (id, document_id, test_name, value, unit, reference_range, status, test_date)
values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'HbA1c', '8.1', '%', '4.0 – 5.6', 'high', '2025-04-15'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'Fasting Blood Glucose', '142', 'mg/dL', '70 – 100', 'high', '2025-04-15'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000004', 'HbA1c', '7.2', '%', '4.0 – 5.6', 'high', '2025-08-20'),
  ('30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000004', 'Fasting Blood Glucose', '118', 'mg/dL', '70 – 100', 'borderline', '2025-08-20'),
  ('30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', 'Total Cholesterol', '210', 'mg/dL', '< 200', 'borderline', '2025-08-20'),
  ('30000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000004', 'LDL Cholesterol', '138', 'mg/dL', '< 100', 'high', '2025-08-20'),
  ('30000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000004', 'HDL Cholesterol', '40', 'mg/dL', '> 40', 'borderline', '2025-08-20'),
  ('30000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000005', 'HbA1c', '6.8', '%', '4.0 – 5.6', 'high', '2025-12-01'),
  ('30000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000005', 'Fasting Blood Glucose', '104', 'mg/dL', '70 – 100', 'borderline', '2025-12-01')
on conflict (id) do nothing;
