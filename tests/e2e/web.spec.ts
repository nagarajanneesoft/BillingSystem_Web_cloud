import { spawn, type ChildProcess } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, expect, test } from '@playwright/test'
import 'dotenv/config'

const database = process.env.MYSQL_TEST_DATABASE
const port = 4174
const baseUrl = `http://127.0.0.1:${port}`

test.skip(!database, 'Set MYSQL_TEST_DATABASE to run web end-to-end tests')

test('local web app supports customer delivery and admin order management', async () => {
  const server: ChildProcess = spawn(process.execPath, ['dist-server/web-server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, WEB_PORT: String(port), MYSQL_DATABASE: database },
    stdio: 'ignore',
  })

  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
  try {
    const startedAt = Date.now()
    let ready = false
    while (!ready && Date.now() - startedAt < 20000) {
      if (server.exitCode !== null) throw new Error(`Local web server exited with code ${server.exitCode}`)
      try {
        const response = await fetch(baseUrl)
        ready = response.ok
      } catch {
        await delay(250)
      }
    }
    expect(ready, 'local web server should start and serve the storefront').toBe(true)

    browser = await chromium.launch()
    const page = await browser.newPage()
    const phone = `987${String(Date.now()).slice(-7)}`
    const customerName = `Web E2E ${Date.now()}`

    await page.goto(baseUrl)
    await page.locator('.store-add:not(:disabled)').first().click()
    await expect(page.locator('#cart')).toContainText('Delivery charge')
    await expect(page.locator('#cart .store-cart-fee strong').nth(1)).toContainText(/30\.00/)
    await expect(page.locator('#cart')).toContainText('Delivery only · Cash on delivery')
    await expect(page.getByText('Pickup', { exact: true })).toHaveCount(0)
    await expect(page.getByText('UPI', { exact: true })).toHaveCount(0)
    await page.locator('.store-nav').getByRole('button', { name: 'Sign in / Create account' }).click()
    await page.getByLabel('Your name').fill(customerName)
    await page.getByLabel('Mobile number').fill(phone)
    await page.getByLabel('Password', { exact: true }).fill('testpassword123')
    await page.getByLabel('Confirm password').fill('testpassword123')
    await page.getByRole('button', { name: 'Create account', exact: true }).click()

    await page.getByLabel('Delivery address').fill('Local Web Test Street, Chennai')
    await page.getByRole('button', { name: /Place delivery order/ }).click()
    await expect(page.locator('.store-success')).toContainText('Order placed successfully')
    const orderNumber = await page.locator('.customer-order-top strong').first().innerText()

    await page.locator('.store-nav').getByRole('button', { name: 'Staff sign in' }).click()
    await page.getByLabel('Username').fill('admin')
    await page.getByLabel('Password').fill('admin123')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('button', { name: 'Online Orders' }).click()
    const order = page.locator('.order-card').filter({ hasText: orderNumber })
    await expect(order).toContainText(customerName)
    await expect(order).toContainText('Delivery charge')
    await expect(order.locator('.order-items li').filter({ hasText: 'Delivery charge' })).toContainText(/30\.00/)
    await order.getByLabel(`Order status ${orderNumber}`).selectOption('accepted')
    await order.getByLabel(`Order status ${orderNumber}`).selectOption('out_for_delivery')

    await page.locator('.sidebar-footer').getByRole('button', { name: 'Sign out' }).click()
    await page.locator('.store-nav').getByRole('button', { name: 'Sign in / Create account' }).click()
    await page.getByRole('button', { name: 'Sign in', exact: false }).last().click()
    await page.getByLabel('Mobile number').fill(phone)
    await page.getByLabel('Password').fill('testpassword123')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.locator('.store-nav').getByRole('button', { name: 'My orders' }).click()
    const customerOrder = page.locator('.customer-order-card').filter({ hasText: orderNumber })
    await expect(customerOrder).toContainText('Out for delivery')
    await expect(customerOrder.locator('.order-items li').filter({ hasText: 'Delivery charge' })).toContainText(/30\.00/)
  } finally {
    await browser?.close()
    server.kill()
  }
})
