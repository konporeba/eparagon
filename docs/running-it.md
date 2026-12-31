# Running it

[← Back to the README](../README.md)

**In order:** [Supabase](#supabase) · [On your computer](#on-your-computer) · [Online](#online) · [Backup](#backup)

## Supabase

1. Create a project in a region close to you, for example Frankfurt or Ireland.
2. **SQL Editor:** run the files in `supabase/migrations/`, oldest first.
3. **Authentication > Sign In / Providers:** keep e-mail on, and turn **new user sign-ups off**.
4. **Authentication > Users:** add yourself with an e-mail address and a password, and mark the address as confirmed. The password can be changed in the app's settings.
5. **SQL Editor:** connect that address to the app. Do not save your real address in the repository.

   ```sql
   select private.create_household('Home', '[
     {"email": "anna@example.com", "name": "Anna", "language": "en"}
   ]');
   ```

6. **Edge Functions > Secrets:** add `ANTHROPIC_API_KEY` with a key from the Claude Console, and set a monthly spending limit there.
7. Deploy the functions:

   ```bash
   npx supabase functions deploy read-document send-reminders backup
   ```

8. **SQL Editor:** tell the database where the reminder function is, then run it once. It creates its own notification keys and stores them in the database, so there is nothing to copy.

   ```sql
   update private.push_settings
   set function_url = 'https://YOUR-PROJECT.supabase.co/functions/v1/send-reminders'
   where only_row;
   select private.wake_sender();
   ```

## On your computer

You need Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Fill in `.env.local` with the project's address and publishable key.

> [!IMPORTANT]
> Only the publishable key belongs there. Everything that starts with `VITE_` is visible in the browser, so never use a secret or `service_role` key.

| Command           | What it does                                              |
| ----------------- | --------------------------------------------------------- |
| `npm run dev`     | Starts the app                                            |
| `npm test`        | Runs the tests; they need no Supabase project and no keys |
| `npm run build`   | Checks types and builds the app into `dist`               |
| `npm run release` | Both of the above; this is what Cloudflare runs           |

## Online

The app is mostly files, so it runs on the free plan of Cloudflare Workers. `wrangler.jsonc` holds the settings.

1. Put your own project's address and publishable key in `.env.production`. Both are meant to be public: they end up in the browser anyway, and the access rules protect the data.
2. In the Cloudflare dashboard, open **Workers & Pages > Create application > GitHub** and choose your copy of this repository.
3. Name the Worker `eparagon`, the same as in `wrangler.jsonc`.
4. **Build command:** `npm run release`. **Deploy command:** `npx wrangler deploy`.

From then on, every push to `main` is tested and published. A version that fails the tests is never published.

**On the phone:** open the address in Safari, tap **Share > Add to Home Screen**, open the app from there, and turn on reminders in its settings.

## Backup

**Set it up.** Deploy the `backup` function, then run this in the SQL Editor:

```sql
update private.backup_settings set function_url = 'https://YOUR-PROJECT.supabase.co/functions/v1/backup' where only_row;
select private.wake_backup();
-- A few seconds later:
select public_key from private.backup_settings;
```

Put that key into `wrangler.jsonc` as `BACKUP_PUBLIC_KEY` and publish. Then start the first copy:

```sql
update private.backup_settings set target_url = 'https://YOUR-WORKER.workers.dev' where only_row;
select private.wake_backup();
```

**Bring back deleted documents.** Documents that still exist are not changed.

```sql
select private.wake_backup('{"restore": true}');
-- Or an older copy, by its name:
select private.wake_backup('{"restore": true, "copy": "2026-12-31T02-23-00.json"}');
-- The result:
select last_restore from private.backup_settings;
```

**Move to a new Supabase project.** Follow the [Supabase](#supabase) steps without step 5, and set the backup up with the new project's key. The restore has to come before the first new copy, so start both in one go:

```sql
update private.backup_settings set target_url = 'https://YOUR-WORKER.workers.dev', last_success_at = now() where only_row;
select private.wake_backup('{"restore": true}');
```

Then add your user again with the same e-mail address. It is connected to your documents when you sign in.
