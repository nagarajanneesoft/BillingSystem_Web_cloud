-- Bakery Billing — first-run data (same as the app seeds automatically).
-- Safe to re-run: rows are only inserted when the table is empty.
--   mysql -u root -p < db/seed.sql
-- Default logins: admin / admin123, cashier / cashier123 — CHANGE THESE for real use.

USE bakery_billing;

INSERT INTO users (username, password_hash, full_name, role)
SELECT * FROM (
  SELECT 'admin' AS username, '$2a$10$KOQL0ZgPXWcd2aMLcDFZa.e5kaGBe6bZr1be.akteqB2aaHS3zIKO' AS password_hash,
         'Administrator' AS full_name, 'admin' AS role
  UNION ALL
  SELECT 'cashier', '$2a$10$oFVhtAqU1jtxsPRN./hErOJQRw1rlFyeHDM7diAzbHlBWCVIfTmLG', 'Counter Cashier', 'cashier'
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM users);

INSERT INTO products (name, category, price, unit, stock)
SELECT * FROM (
  SELECT 'White Bread' AS name, 'Bread' AS category, 45 AS price, 'loaf' AS unit, 40 AS stock
  UNION ALL SELECT 'Brown Bread', 'Bread', 55, 'loaf', 30
  UNION ALL SELECT 'Butter Croissant', 'Pastry', 60, 'pcs', 50
  UNION ALL SELECT 'Chocolate Muffin', 'Pastry', 50, 'pcs', 60
  UNION ALL SELECT 'Veg Puff', 'Snacks', 25, 'pcs', 80
  UNION ALL SELECT 'Egg Puff', 'Snacks', 30, 'pcs', 60
  UNION ALL SELECT 'Black Forest Cake', 'Cakes', 650, 'kg', 8
  UNION ALL SELECT 'Plum Cake', 'Cakes', 320, 'pcs', 12
  UNION ALL SELECT 'Butter Cookies', 'Cookies', 120, 'box', 25
  UNION ALL SELECT 'Rusk', 'Cookies', 80, 'pack', 35
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM products);
