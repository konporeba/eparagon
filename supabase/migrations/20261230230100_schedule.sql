-- eParagon, step 5: run the daily check. Kept apart because these extensions
-- only exist on a real Supabase project, not in the tests.
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- 07:07 UTC is 8:07 in Poland in winter and 9:07 in summer.
select cron.schedule('eparagon-reminders', '7 7 * * *', 'select private.queue_reminders()');
