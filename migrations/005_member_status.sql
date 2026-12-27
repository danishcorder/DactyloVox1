-- Join approval: the person who opened the room must accept the second person. 'pending' members can only poll
-- (and see nothing); 'rejected' members get a clear 403 and no longer count towards the 2-person limit.
alter table members add column if not exists status text not null default 'active';
alter table members drop constraint if exists members_status_check;
alter table members add constraint members_status_check check (status in ('active','pending','rejected'));
