<div align="center">

<img src="public/icon-192.png" width="88" alt="">

# eParagon

**Photograph a receipt. Claude reads it, and your phone warns you before the return, complaint or warranty runs out.**

It keeps receipts and invoices in one place, with the original photos,<br>
and turns every purchase into dates worth knowing. In Polish and English.

[How it works](docs/how-it-works.md) · [Running it](docs/running-it.md)

</div>

![Three screens: the home screen with 3 days left to return headphones, the check screen with doubtful fields marked, and an invoice with its deadlines](docs/images/app.webp)

<sub>The pictures show the real app with made-up shops and purchases.</sub>

## Why it exists

Paper receipts fade, get lost, and are needed exactly when nobody can find them. Even with the receipt in hand, it is easy to miss the last day to send something back.

Storing photos was never the hard part. **Remembering the dates was.** So the app works out each deadline itself, and speaks up while there is still time to act.

## From receipt to reminder

| Step                                                                    | Who |
| ----------------------------------------------------------------------- | :-: |
| **Take a photo**, or several for a long receipt, or add a PDF           | 🧑  |
| The shop, date, products and prices are read, and doubts are marked     | 🤖  |
| **Check the details and save**                                          | 🧑  |
| Deadlines are worked out for every product worth following              | 🤖  |
| A notification arrives on the phone before each one ends                | 🤖  |
| When the last one has passed, **decide if the receipt can be archived** | 🧑  |

## What makes it different

### 🤔 It says when it is not sure

Claude marks the fields it could not read clearly. Then plain code checks the rest: whether the products add up to the total, whether the date is possible, and whether a tax number is valid. Nothing counts until you confirm it. [More](docs/how-it-works.md#2-read)

### 📅 It knows which deadline applies

Bought online or in a shop, as a consumer or for a company: each has its own dates. Photograph the warranty card, and Claude suggests how long the warranty lasts, quoting the words it relied on. [More](docs/how-it-works.md#4-follow-the-deadlines)

![Three screens: a suggested warranty length with the quote from the card, search results, and the question whether to archive a receipt](docs/images/details.webp)

### 📎 The original is always there

Photos are saved before anything is read, so a failed reading never loses a receipt. When a shop asks for proof, all the pages go out as one PDF. [More](docs/how-it-works.md#1-add)

### 🛟 It looks after itself

Every night, the details and photos are copied to a second provider, and a part is read back to check it. If that stops working, the app says so. A daily limit on readings keeps the cost of AI under control. [More](docs/how-it-works.md#backup)

## Under the hood

```mermaid
flowchart LR
  photo{{You take a photo}} --> store[Store the<br>original] --> read[Claude<br>reads it] --> check{{You check it}}
  check --> dates[Work out<br>deadlines] --> remind[Remind<br>your phone]
  store -.-> backup[Nightly<br>backup]
  check -.-> backup
```

| Part                       | Built with                                                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| App, on the home screen    | [React](https://react.dev/), TypeScript and [Vite](https://vite.dev/), with no UI library                                     |
| Hosting and backup storage | [Cloudflare Workers](https://workers.cloudflare.com/) and Workers KV                                                          |
| Data, sign-in and photos   | [Supabase](https://supabase.com/), with the access rules in the database                                                      |
| Reading documents          | [Claude](https://www.anthropic.com/) by Anthropic, called only from the server                                                |
| Reminders                  | Web Push, encrypted by the project's own code and started by a daily job in the database                                      |
| Tests                      | [Vitest](https://vitest.dev/), with the real migrations running in [PGlite](https://pglite.dev/), a Postgres inside the tests |

## Try it

Needs Node.js 22 or newer and a Supabase project.

```bash
npm install
cp .env.example .env.local
npm run dev
```

[Running it](docs/running-it.md) covers the database, the Claude key, notifications, hosting and the backup.

> [!NOTE]
> The dates follow the general Polish consumer rules and are not legal advice. This is a private hobby project, not connected to the Polish Ministry of Finance or its e-Paragony app.

## Status

Every step above is built, from the photo to the nightly backup.
