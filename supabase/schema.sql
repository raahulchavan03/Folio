-- =============================================================================
-- Folio 3D PDF Reader — Supabase Schema, RLS & Private Storage Bucket Policies
-- Run this entire script in the Supabase SQL Editor (Dashboard → SQL Editor).
-- =============================================================================

-- 1. Books Table
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  page_count integer not null check (page_count >= 1),
  current_page integer not null default 1 check (current_page >= 1),
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  pdf_path text not null,
  cover_path text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Index for fast per-user bookshelf listing
create index if not exists books_user_id_created_at_idx
  on public.books (user_id, created_at desc);

-- Automatically keep updated_at fresh on every UPDATE
create or replace function public.set_books_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists books_set_updated_at on public.books;
create trigger books_set_updated_at
  before update on public.books
  for each row
  execute function public.set_books_updated_at();

-- Enable Row Level Security
alter table public.books enable row level security;

-- Drop existing policies safely so this script is idempotent
drop policy if exists "Users can view their own books" on public.books;
drop policy if exists "Users can insert their own books" on public.books;
drop policy if exists "Users can update their own books" on public.books;
drop policy if exists "Users can delete their own books" on public.books;

create policy "Users can view their own books"
  on public.books for select
  using (auth.uid() = user_id);

create policy "Users can insert their own books"
  on public.books for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own books"
  on public.books for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own books"
  on public.books for delete
  using (auth.uid() = user_id);

-- 2. Private Storage Bucket named "books"
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'books',
  'books',
  false,
  104857600, -- 100 MB max per object
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 104857600,
  allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

-- Storage RLS Policies: users may only access files inside their own "<auth.uid()>/" folder
drop policy if exists "Users can read their own book files" on storage.objects;
drop policy if exists "Users can upload their own book files" on storage.objects;
drop policy if exists "Users can update their own book files" on storage.objects;
drop policy if exists "Users can delete their own book files" on storage.objects;

create policy "Users can read their own book files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'books'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can upload their own book files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'books'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can update their own book files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'books'
    and auth.uid()::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'books'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can delete their own book files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'books'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
