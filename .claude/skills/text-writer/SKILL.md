---
name: text-writer
description: Write or polish user-facing text for the bakery billing app — UI labels, error messages, receipt wording, README/docs and release notes. Use when asked to write copy, docs, changelogs or to improve wording.
---

# Text writer — Bakery Billing

The readers are **bakery counter staff and the shop owner**, not developers. They're busy, often mid-sale.

## UI copy
- Short, plain, imperative: "Add product", "Save & Print", "Sign out".
- Error messages say what happened and what to do, in one sentence: "Only 3 left of Veg Puff." / "Phone must be a 10-digit mobile number."
- No jargon: never "IPC", "transaction", "null", "invalid payload" in UI text.
- Currency is ₹ via `formatCurrency`; never hard-code "Rs." strings.
- Validation messages live in `src/utils/validators.ts` — edit them there so main and renderer stay consistent, and update `tests/unit/validators.test.ts`.

## Receipts (`src/components/billing/Receipt.tsx`)
- Fit 80 mm thermal paper (~32–42 chars per line). Keep lines short.
- Order: shop name, address, bill no + date, customer, items, totals, payment, thank-you line.
- Shop name/address come from `VITE_SHOP_NAME` / `VITE_SHOP_ADDRESS`.

## Docs & release notes
- `docs/` is for developers: lead with what the reader needs to do, then why.
- Release notes are for the shop owner: "What's new", "Fixed", one line each, no ticket numbers.
