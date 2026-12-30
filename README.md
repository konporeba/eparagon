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
| 5 | Deadlines, phone notifications and e-mail reminders | Next |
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

## Reading with Claude

- The photos are saved first. Then the server function `read-document` sends them to the Claude API and returns what it read. A person checks everything before it is saved.
- Fields Claude doubts are marked. The app adds its own checks: the sum of the products, the date, and the check digit of tax numbers (NIP).
- If reading fails, or the Claude account has no credit, you can type the details yourself.
- A household can read 40 documents in 24 hours, so a mistake can't run up costs.
- The Claude key is stored only as a secret in Supabase. The app never sees it.

## Search and duplicates

- Search finds products, shops, prices, invoice numbers and dates, with or without Polish letters: `slu`, `149,99`, `grudzień 2026`.
- Before a new document is saved, the app looks for one with the same date, total and shop. If a receipt and an invoice belong to the same purchase, it suggests keeping both.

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
7. Deploy the function: `npx supabase functions deploy read-document`.

## Put it online

`.github/workflows/publish.yml` tests the app and publishes it to GitHub Pages on every push to `main`. The address and publishable key it uses are in `.env.production`. Both are meant to be public: they end up in the browser anyway, and the access rules protect the data. In your own copy, replace them with yours.

To switch it on: **Settings > Pages > Source: GitHub Actions**.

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
