---
description: Summarise a day's bakery sales from MySQL (defaults to today)
argument-hint: "[YYYY-MM-DD]"
allowed-tools: mcp__mysql
---

Use the read-only `mysql` MCP server to report sales for `$ARGUMENTS` (or today if empty).

Queries (bills.created_at is local time):
1. Bill count, total sales, and totals per `payment_mode` from `bills` for that date.
2. Top 10 items by quantity from `bill_items` joined to `bills` for that date.
3. Active products with `stock <= 10`.

Present a short report for the shop owner: headline total in ₹, payment split, top sellers table,
and a "restock soon" list. No SQL in the output.
