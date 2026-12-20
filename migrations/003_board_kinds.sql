-- Voice-loss mode: the person who cannot speak posts phrase-board taps ('board') and structured pain
-- reports ('pain') as plain text. Still TEXT ONLY, still 400 characters, still expires with the room.
-- IMPORTANT: apply this (python -m tools.setup_db) BEFORE deploying the code that sends these kinds.
alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check
  check (kind in ('sentence','word','caption','reply','sos','ack','board','pain'));
