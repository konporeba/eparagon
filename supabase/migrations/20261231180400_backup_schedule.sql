-- eParagon, step 6: the daily messages now include the archive question, and the
-- copy is checked every hour. Kept apart for the same reason as the first schedule.
select cron.schedule('eparagon-reminders', '7 7 * * *', 'select private.daily_messages()');
select cron.schedule('eparagon-backup', '23 * * * *', 'select private.backup_if_due()');
