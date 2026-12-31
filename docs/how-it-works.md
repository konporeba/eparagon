# How it works

[← Back to the README](../README.md)

**The steps:** [Add](#1-add) · [Read](#2-read) · [Check](#3-check) · [Follow the deadlines](#4-follow-the-deadlines) · [Remind](#5-remind) · [Archive](#6-archive)

**Around them:** [Search](#search) · [Access](#access) · [Backup](#backup) · [Where things are](#where-things-are)

## 1. Add

A document is a receipt or an invoice, with one or more photos or PDFs. Photos of the product and the warranty card can be added to it.

- **Photos** are saved as upright JPEGs, at most 3500 pixels on the longer side. Hidden data, such as where a photo was taken, is removed.
- **PDFs** are saved exactly as they are, up to 20 MB.
- **All or nothing.** Either every page is saved or none is, so trying again never makes a second copy.
- **One PDF for the shop.** All pages can be sent or downloaded as a single file.

## 2. Read

The photos are saved first. Then the server function `read-document` sends them to the Claude API and returns what it read: the shop, date, products, prices and total, and for invoices the number and tax numbers.

Claude is told to copy what is printed, never to guess, and to list every field it is unsure of. Then code adds its own doubts:

| Check                                    | What gets marked |
| ---------------------------------------- | ---------------- |
| The products do not add up to the total  | The total        |
| The date is missing or in the future     | The date         |
| The check digit of a tax number is wrong | The tax number   |
| A price or quantity cannot be read       | That field       |

**If reading fails**, or the Claude account has no credit, the details can be typed by hand.

**A daily limit.** At most 40 documents are read in 24 hours, so a mistake cannot run up costs.

## 3. Check

The app shows what was read, with the doubtful fields marked. Correcting a field, or tapping "It's correct", settles the doubt.

Before a new document is saved, the app looks for one with the same date, total and shop. "Media Expert" and "MEDIA EXPERT sp. z o.o." count as the same shop. If a receipt and an invoice belong to the same purchase, it suggests keeping both.

## 4. Follow the deadlines

| Deadline                 | How the app works it out                                     | Reminders before it |
| ------------------------ | ------------------------------------------------------------ | ------------------- |
| Return, bought online    | 14 days from delivery                                        | 5 days and 1 day    |
| Return, bought in a shop | The number of days you type, because shops set it themselves | 5 days and 1 day    |
| Complaint to the seller  | 2 years from delivery or purchase                            | 30 and 7 days       |
| Manufacturer's warranty  | The number of months, read from the warranty card or typed   | 30 and 7 days       |

- **Only what matters.** Products that cost 50 zł or more are followed automatically. This can be switched for each product.
- **Any date can be changed by hand**, and set back to the calculated one.
- **Company purchases** get no consumer deadlines.

The dates follow the general Polish consumer rules and are not legal advice.

**The warranty card.** After a photo of the card is added, Claude suggests how long the warranty lasts and for which product, and shows the printed words it used. It does not confuse the manufacturer's warranty with the two years a shop is responsible by law. Nothing is saved until you confirm.

## 5. Remind

A daily job in the database collects the reminders that are due. The server function `send-reminders` encrypts them and sends them to the phone, where a tap opens the right receipt. The same reminder is never sent twice, and a changed date starts its reminders again.

On an iPhone, notifications work only when the app is opened from the home screen (iOS 16.4 or newer).

## 6. Archive

The day after the last deadline of a receipt, the app asks if it should go to the archive. Archived documents stay in search and send no reminders.

"Keep it active" ends the question, unless a later deadline passes. Nothing is archived or deleted automatically.

## Search

Search finds products, shops, prices, invoice numbers and dates, with or without Polish letters: `slu`, `149,99`, `grudzień 2026`. Filters narrow it by price and by when something was bought.

## Access

- **Nobody can sign up.** Accounts are added by hand.
- **The database enforces the rules, not the app.** A stranger who signs in sees nothing. `tests/access.test.ts` runs the real migrations and checks this for every table.
- **Files are private.** The app opens them with links that stop working after ten minutes.
- **The Claude key** is stored only as a secret in Supabase. The app never sees it.

## Backup

Supabase's free plan has no backups, so the server function `backup` makes a copy every night in the storage of the Cloudflare Worker that hosts the app (Workers KV, free up to 1 GB).

- **It checks itself.** After copying the details and new photos, it reads the details and one photo back.
- **It keeps history.** The 30 newest copies of the details stay. Photos deleted in the app stay for 30 more days.
- **It tries again.** A failed or unfinished copy is retried every hour. After three days without a complete copy, the app shows a warning.
- **No secret to copy.** The job signs every request, and the Worker only knows the public half of the key.

Passwords and registered phones are not copied. [Running it](running-it.md#backup) explains how to set it up and restore from it.

## Where things are

| Where                                | What                                                           |
| ------------------------------------ | -------------------------------------------------------------- |
| `src/screens/`, `src/components/`    | The app's screens and their parts                              |
| `src/lib/`                           | Photos, PDFs, search, duplicates, deadlines and both languages |
| `supabase/migrations/`               | Tables, access rules, deadlines and the daily jobs             |
| `supabase/functions/read-document/`  | Every call to Claude, and the checks of its answers            |
| `supabase/functions/send-reminders/` | The words of the reminders and their encryption                |
| `supabase/functions/backup/`         | Copying, checking and restoring                                |
| `worker/`                            | The part on Cloudflare that stores the backup                  |
| `tests/`                             | Access rules, reading, reminders, search, texts and backup     |
