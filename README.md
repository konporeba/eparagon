# eParagon

A small web app that keeps receipts and invoices in one place, reads them with Claude, and warns you before a return or complaint deadline passes. Polish and English.

> A private hobby project. It is not connected to the Polish Ministry of Finance or its e-Paragony app.

## Status

| Step | What it adds | Status |
| --- | --- | --- |
| 1 | Sign-in for invited people, tables and access rules, private file storage, two languages | Done |
| 2 | Add photos or a PDF, several photos per document, view and share the original | Done |
| 3 | Claude reads receipts and invoices, with "not sure" flags | Done |
| 4 | Search, filters and duplicate warnings | Done |
| 5 | Return, complaint and warranty deadlines, with phone notifications | Done |
| 6 | Archive question and nightly backup | Done |

## How access works

- Nobody can sign up. The project owner adds every account.
- You see only the documents that the access rules allow.
- Only the owner of a document can make it private, or delete it or its photos.
- The database enforces these rules, not the app. `tests/access.test.ts` runs the real migrations and checks them.

## Photos

- Photos are saved as upright JPEGs, at most 3500 pixels on the longer side. Hidden data, such as where a photo was taken, is removed.
- PDFs are saved exactly as they are, up to 20 MB.
- Either everything is saved or nothing is, so trying again never makes a second copy.

## Reading with Claude

- The photos are saved first. Then the server function `read-document` sends them to the Claude API and returns what it read. A person checks everything before it is saved.
- Fields Claude doubts are marked. The app adds its own checks: the sum of the products, the date, and the check digit of tax numbers (NIP).
- After you add a photo of a warranty card, Claude suggests how long the warranty lasts, for which product, and shows the printed words it used. Nothing is saved until you confirm.
- If reading fails, or the Claude account has no credit, you can type the details yourself.
- A household can read 40 documents in 24 hours, so a mistake can't run up costs.
- The Claude key is stored only as a secret in Supabase. The app never sees it.

## Search and duplicates

- Search finds products, shops, prices, invoice numbers and dates, with or without Polish letters: `slu`, `149,99`, `grudzień 2026`.
- Before a new document is saved, the app looks for one with the same date, total and shop. If a receipt and an invoice belong to the same purchase, it suggests keeping both.

## Deadlines and reminders

| Deadline | How the app works it out | Reminders before it |
| --- | --- | --- |
| Return, bought online | 14 days from delivery | 5 days and 1 day |
| Return, bought in a shop | The number of days you type, because shops set it themselves | 5 days and 1 day |
| Complaint to the seller | 2 years from delivery or purchase | 30 and 7 days |
| Manufacturer's warranty | The number of months, read from the warranty card or typed | 30 and 7 days |

- Dates follow the general Polish consumer rules and aren't legal advice. Any date can be changed by hand. Company purchases get no consumer deadlines.
- Products that cost 50 zł or more are followed automatically. You can switch this for each product.
- A daily job in the database collects the reminders, and the server function `send-reminders` encrypts and sends them. Private documents only remind their owner.
- On an iPhone, notifications work only when the app is opened from the home screen (iOS 16.4 or newer).

## Archive

The day after the last deadline of a receipt, the app asks if it should go to the archive. Archived documents stay in search and send no reminders. "Keep it active" ends the question, unless a later deadline passes. Nothing is archived or deleted automatically.

## Backup

Supabase's free plan has no backups, so the server function `backup` makes a copy every night in the storage of the Cloudflare Worker that hosts the app (Workers KV, free up to 1 GB).

- It copies new photos and all details, private documents included, then reads the details and one photo back to check them. Passwords and registered phones aren't copied.
- It keeps the 30 newest copies of the details. Photos deleted in the app stay for 30 more days.
- A failed or unfinished copy is tried again every hour. After three days without a complete copy, the app shows a warning.
- The job signs every request. The Worker only knows the public half of the key (`BACKUP_PUBLIC_KEY` in `wrangler.jsonc`), so there is no secret to copy.

**Set it up:** deploy the function, then run this in the SQL Editor.

```sql
update private.backup_settings set function_url = 'https://YOUR-PROJECT.supabase.co/functions/v1/backup' where only_row;
select private.wake_backup();
-- A few seconds later:
select public_key from private.backup_settings;
```

Put that key into `wrangler.jsonc` and publish. Then start the first copy:

```sql
update private.backup_settings set target_url = 'https://YOUR-WORKER.workers.dev' where only_row;
select private.wake_backup();
```

**Bring back deleted documents.** Documents that still exist aren't changed.

```sql
select private.wake_backup('{"restore": true}');
-- Or an older copy, by its name:
select private.wake_backup('{"restore": true, "copy": "2026-12-31T02-23-00.json"}');
-- The result:
select last_restore from private.backup_settings;
```

**Move to a new Supabase project.** Do the setup below without creating a household, and set the backup up with the new project's key. Restore before the first new copy is made, so start with the restore in the same step:

```sql
update private.backup_settings set target_url = 'https://YOUR-WORKER.workers.dev', last_success_at = now() where only_row;
select private.wake_backup('{"restore": true}');
```

Then add your user again with the same e-mail address. It is connected to your documents when you sign in.

## Set up Supabase

1. Create a project in a region close to you, for example Frankfurt or Ireland.
2. **SQL Editor:** run the files in `supabase/migrations`, oldest first.
3. **Authentication > Sign In / Providers:** keep e-mail on, and turn **new user sign-ups off**.
4. **Authentication > Users:** add yourself with an e-mail address and a password, and mark the address as confirmed. The password can be changed in the app's settings.
5. **SQL Editor:** create the household with the same addresses. Don't save real addresses in this repository.

   ```sql
   select private.create_household('Home', '[
     {"email": "anna@example.com", "name": "Anna", "language": "pl"}
   ]');
   ```

6. **Edge Functions > Secrets:** add `ANTHROPIC_API_KEY` with a key from the Claude Console, and set a monthly spending limit there.
7. Deploy the functions: `npx supabase functions deploy read-document send-reminders backup`.
8. **SQL Editor:** tell the database where the reminder function is, then run it once. It creates its own notification keys and stores them in the database, so there is nothing to copy.

   ```sql
   update private.push_settings
   set function_url = 'https://YOUR-PROJECT.supabase.co/functions/v1/send-reminders'
   where only_row;
   select private.wake_sender();
   ```

## Put it online

The app is only files, so it runs on the free plan of Cloudflare Workers. `wrangler.jsonc` holds the settings.

1. In the Cloudflare dashboard, open **Workers & Pages > Create application > GitHub** and choose your copy of this repository.
2. Name the Worker `eparagon`, the same as in `wrangler.jsonc`.
3. **Build command:** `npm run release`. It runs the tests first, so a version that fails them is never published. **Deploy command:** `npx wrangler deploy`.

From then on, every push to `main` is tested and published.

The address and publishable key the app uses are in `.env.production`. Both are meant to be public: they end up in the browser anyway, and the access rules protect the data. In your own copy, replace them with yours.

## Run it

You need Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local   # then fill in the address and publishable key
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Checks the access rules, translations, amounts and PDFs |
| `npm run build` | Checks types and builds the app into `dist` |

Only the publishable key belongs in `.env.local`. Never put a secret or `service_role` key in this project.
