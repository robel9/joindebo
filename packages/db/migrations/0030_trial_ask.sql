-- "Ask for more time" (prototype refresh, DECISIONS 2026-11-23): an owner whose free trial is running
-- or has ended unpaid asks for 7, 14 or 30 more days. It reaches Admin as a request; an admin gives
-- the time with the usual "extend the trial" or says no with a reason.
alter table tc.request drop constraint request_type_check;
alter table tc.request add constraint request_type_check
  check (type in ('signup', 'closing', 'lost_phone', 'deletion', 'stand_order', 'flag', 'privacy', 'help', 'trial_ext'));

-- One open ask per business at a time.
create unique index request_one_open_trial_ext on tc.request (business_id) where type = 'trial_ext' and stage <> 'done';
