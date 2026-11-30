-- Optional email collected at sign-up. Phone stays the login; email is for receipts and reports.
alter table users add column if not exists email text;
create unique index if not exists users_email_key on users (email) where email is not null;
