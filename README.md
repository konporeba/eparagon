# eParagon

A small web app that keeps receipts and invoices in one place, reads them with Claude, and warns you before a return or complaint deadline passes. Polish and English.

> A private hobby project. It is not connected to the Polish Ministry of Finance or its e-Paragony app.

## Status

| Step | What it adds | Status |
| --- | --- | --- |
| 1 | Sign-in for invited people, tables and access rules, private file storage, two languages | Done |
| 2 | Add photos or a PDF, several photos per document, view and share the original | Done |
| 3 | Claude reads receipts and invoices, with "not sure" flags | Next |
| 4 | Search, filters and duplicate warnings | Planned |
| 5 | Deadlines, phone notifications and e-mail reminders | Planned |
| 6 | Archive and weekly backup | Planned |

## How access works

- Nobody can sign up. The project owner adds every account.
- You see only the documents that the access rules allow.
- Only the owner of a document can make it private, or delete it or its photos.
- The database enforces these rules, not the app. `tests/access.test.ts` runs the real migrations and checks them.

## Photos

- Photos are saved as upright JPEGs, at most 3500 pixels on the longer side. Hidden data, such as where a photo was taken, is removed.
- PDFs are saved exactly as they are, up to 20 MB.
- Either everything is saved or nothing is, so trying again never makes a second copy.

## Set up Supabase

1. Create a project in the Frankfurt region.
2. **SQL Editor:** run the files in `supabase/migrations`, oldest first.
3. **Authentication > Sign In / Providers:** keep e-mail on, and turn **new user sign-ups off**.
4. **Authentication > Email Templates > Magic Link:** paste `supabase/templates/code.html`. Without it, the e-mail has a link instead of a code.
5. **Authentication > Users:** add yourself by e-mail address and mark the address as confirmed.
6. **SQL Editor:** create the household with the same addresses. Don't save real addresses in this repository.

   ```sql
   select private.create_household('Home', '[
     {"email": "anna@example.com", "name": "Anna", "language": "pl"}
   ]');
   ```

Supabase's built-in e-mail service is limited and meant for testing. Step 5 replaces it with a proper one.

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
