# Architecture

```
┌──────────────── Renderer (React, sandboxed) ────────────────┐
│ components/*  →  services/database.ts  →  services/api.ts   │
└──────────────────────────────┬──────────────────────────────┘
                               │ window.api.invoke(channel, payload)
                     preload.ts (contextBridge, channel whitelist)
                               │ ipcRenderer.invoke
┌──────────────── Main process (Node) ─────────────┴──────────┐
│ ipc.ts: auth check → role check → validate → repository     │
│ repositories/{users,products,bills,orders,dashboard}.ts   │
│ db/connection.ts (mysql2 pool, schema, seed)                │
└──────────────────────────────┬──────────────────────────────┘
                               │ TCP 3306
                             MySQL
```

The project also provides an optional browser version for this computer. `npm run web` builds the frontend and Node server separately, then starts the server at `http://127.0.0.1:4173`. It binds only to loopback and is not accessible from other computers or phones. Electron remains available through the existing `npm run dev` and `npm run build` commands.

In the browser version, `src/services/api.ts` sends typed requests to the local Node server instead of Electron IPC. The server uses the same repositories, validation, and MySQL database, and keeps browser staff/customer sessions in HttpOnly cookies. The frontend build is written to `dist-web`; the server bundle is written to `dist-server`, leaving Electron's `dist` output unchanged.

Customer passwordless sign-in uses MSG91's OTP API in Electron, the local web server, and Vercel. Configure `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID` in the local `.env` and as Vercel environment variables (Production and Preview as needed). The MSG91 template must contain its OTP variable; Indian SMS delivery also requires an approved sender ID and DLT template. MSG91 handles OTP validity; this app limits requests to one per minute and five per hour per registered mobile number.

## Why this shape

- **The renderer never touches MySQL.** DB credentials and SQL live only in the main process; the renderer can call only the typed, preload-whitelisted channels. This is the standard Electron security model (context isolation, no Node in the renderer).
- **One contract.** `src/types/index.ts → IpcContract` defines every channel's request and response. `services/api.ts` and `electron/ipc.ts` are both typed against it, so a mismatch is a compile error.
- **Shared pure code.** `src/utils/helpers.ts` and `validators.ts` are imported by both sides. The renderer uses them for instant feedback; the main process uses the *same* functions as the source of truth.

## Saving a bill

1. Renderer sends `{ items: [{productId, quantity}], discountPercent, taxPercent, paymentMode, customer… }`. No prices or totals.
2. `ipc.ts` checks the user is signed in and validates the input.
3. `bills.createBill` opens a transaction, locks the product rows (`SELECT … FOR UPDATE`), checks stock, computes totals from DB prices, inserts `bills` + `bill_items`, decrements stock, sets `bill_no = BK-YYYYMMDD-#####`, commits.
4. Any error rolls back everything; the cashier sees a plain message ("Only 2 left of Plum Cake").

## Customer storefront orders

1. Customers create an account with their name, mobile number, and password, or sign in with mobile and password. Passwords are bcrypt-hashed in the main process.
2. The public product channel returns active products. Customer checkout accepts only product IDs, quantities, and a delivery address; account details come from the main-process customer session.
3. The order service verifies the customer session and locks product rows. The browser web server adds the fixed ?30 delivery charge to totals computed from current DB prices; the Electron desktop order path adds no delivery charge. Both save the subtotal, charge, total, and item snapshots with delivery + cash-on-delivery, and decrement stock in one transaction.
4. Customers see only their own order history and delivery status. Admins manually change status from **Pending** to **Accepted**, **Out for delivery**, or **Delivered** under **Online Orders**. There is no online payment gateway. Admins can view online orders in their own table under Bill History, separate from counter bills; status changes remain in Online Orders.

## Data model

| Table | Purpose |
| --- | --- |
| `users` | Staff logins (bcrypt hashes), role `admin` or `cashier` |
| `products` | Catalogue, price, unit, stock, `is_active` (soft delete) |
| `bills` | One row per sale with totals, payment mode, cashier |
| `bill_items` | Lines of a bill; product name and price are copied so history survives price changes |
| `customers` | Customer profiles with unique mobile numbers and bcrypt password hashes |
| `orders` | Customer-owned delivery orders, cash-on-delivery choice, address, and delivery status |
| `order_items` | Order line snapshots, preserving product name and price |

Schema is in `electron/db/schema.ts` and is applied idempotently on every start.

## Roles

| Action | cashier | admin |
| --- | :-: | :-: |
| Create bills, view history & dashboard | ✓ | ✓ |
| Add / edit / hide products | | ✓ |
| View customer storefront orders | | ✓ |

## Printing

`Receipt.tsx` renders an 80 mm receipt; `@media print` in `styles.css` hides everything else, then `window.print()` uses the default (thermal) printer.
