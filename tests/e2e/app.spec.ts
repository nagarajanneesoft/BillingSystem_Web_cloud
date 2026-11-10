import { _electron as electron, expect, test } from "@playwright/test";

// Requires `vite build` output and a reachable MySQL (see .env). Run via `npm run test:e2e`.
test("customer accounts can track delivery while admin updates orders", async () => {
  const app = await electron.launch({ args: ["."] });
  const page = await app.firstWindow();
  const phone = `987${String(Date.now()).slice(-7)}`;
  const customerName = `E2E Customer ${Date.now()}`;

  await page.locator(".store-add:not(:disabled)").first().click();
  await expect(page.locator("#cart")).not.toContainText("Delivery charge");
  const desktopItemsTotal = await page
    .locator("#cart .store-cart-item-end > strong")
    .first()
    .innerText();
  await expect(page.locator("#cart .store-cart-total strong")).toHaveText(
    desktopItemsTotal,
  );
  await expect(page.locator("#cart")).toContainText(
    "Delivery only · Cash on delivery",
  );
  await expect(page.getByText("Pickup", { exact: true })).toHaveCount(0);
  await expect(page.getByText("UPI", { exact: true })).toHaveCount(0);
  await page
    .locator(".store-nav")
    .getByRole("button", { name: "Sign in / Create account" })
    .click();
  await page.getByLabel("Your name").fill(customerName);
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("Password", { exact: true }).fill("testpassword123");
  await page.getByLabel("Confirm password").fill("testpassword123");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();

  await page.getByLabel("Delivery address").fill("12 E2E Test Street, Chennai");
  await page.getByRole("button", { name: /Place delivery order/ }).click();
  await expect(page.locator(".store-success")).toContainText(
    "Order placed successfully",
  );
  const orderNumber = await page
    .locator(".customer-order-top strong")
    .first()
    .innerText();

  await page
    .locator(".store-nav")
    .getByRole("button", { name: "Staff sign in" })
    .click();
  await page.getByLabel("Username").fill("admin");
  await page.getByLabel("Password").fill("admin123");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(
    page.getByRole("heading", { name: "Current Bill" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Online Orders" }).click();
  const newOrder = page.locator(".order-card").filter({ hasText: orderNumber });
  await expect(newOrder).toContainText(customerName);
  await expect(newOrder).toContainText("Cash on delivery");
  await expect(newOrder).not.toContainText("Delivery charge");
  await newOrder
    .getByLabel(`Order status ${orderNumber}`)
    .selectOption("accepted");
  await newOrder
    .getByLabel(`Order status ${orderNumber}`)
    .selectOption("out_for_delivery");
  await page.getByRole("button", { name: "Bill History" }).click();
  await expect(
    page.getByRole("table", { name: "Counter bill history" }),
  ).toBeVisible();
  await expect(
    page.getByRole("table", { name: "Online order history" }),
  ).toContainText(orderNumber);

  await page
    .locator(".sidebar-footer")
    .getByRole("button", { name: "Sign out" })
    .click();
  await page
    .locator(".store-nav")
    .getByRole("button", { name: "Sign in / Create account" })
    .click();
  await page
    .getByRole("button", { name: "Sign in", exact: false })
    .last()
    .click();
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("Password").fill("testpassword123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .locator(".store-nav")
    .getByRole("button", { name: "My orders" })
    .click();
  const customerOrder = page
    .locator(".customer-order-card")
    .filter({ hasText: orderNumber });
  await expect(customerOrder).toContainText("Out for delivery");
  await expect(customerOrder).toContainText("Cash on delivery");
  await expect(customerOrder).not.toContainText("Delivery charge");

  await page
    .locator(".store-nav")
    .getByRole("button", { name: "Staff sign in" })
    .click();
  await page.getByLabel("Username").fill("admin");
  await page.getByLabel("Password").fill("admin123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "New Bill" }).click();
  await page.locator(".tile:not([disabled])").first().click();
  await expect(page.locator(".cart tbody tr")).toHaveCount(1);

  await page.evaluate(() => (window.print = () => {}));
  await page.getByRole("button", { name: "Save & Print" }).click();
  await expect(page.locator(".receipt")).toContainText("BK-");
  await app.close();
});
