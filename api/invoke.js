import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";
import { timingSafeEqual, createHmac, randomBytes } from "node:crypto";
const ORDER = { debug: 10, info: 20, warn: 30, error: 40 };
const minLevel = typeof process !== "undefined" && process.env?.LOG_LEVEL || "info";
function log$4(level, scope, message, meta) {
  if (ORDER[level] < ORDER[minLevel]) return;
  const line = `${(/* @__PURE__ */ new Date()).toISOString()} [${level.toUpperCase()}] ${scope}: ${message}`;
  const fn = level === "debug" ? console.log : console[level];
  meta === void 0 ? fn(line) : fn(line, meta);
}
function createLogger(scope) {
  return {
    debug: (msg, meta) => log$4("debug", scope, msg, meta),
    info: (msg, meta) => log$4("info", scope, msg, meta),
    warn: (msg, meta) => log$4("warn", scope, msg, meta),
    error: (msg, meta) => log$4("error", scope, msg, meta)
  };
}
const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    role ENUM('admin', 'cashier') NOT NULL DEFAULT 'cashier',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    category VARCHAR(50) NOT NULL,
    price DECIMAL(10, 2) NOT NULL,
    unit VARCHAR(20) NOT NULL DEFAULT 'pcs',
    stock INT NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_products_name (name)
  )`,
  `CREATE TABLE IF NOT EXISTS bills (
    id INT AUTO_INCREMENT PRIMARY KEY,
    bill_no VARCHAR(30) NULL UNIQUE,
    customer_name VARCHAR(100) NULL,
    customer_phone VARCHAR(15) NULL,
    subtotal DECIMAL(10, 2) NOT NULL,
    discount_percent DECIMAL(5, 2) NOT NULL DEFAULT 0,
    discount_amount DECIMAL(10, 2) NOT NULL DEFAULT 0,
    tax_percent DECIMAL(5, 2) NOT NULL DEFAULT 0,
    tax_amount DECIMAL(10, 2) NOT NULL DEFAULT 0,
    total DECIMAL(10, 2) NOT NULL,
    payment_mode ENUM('cash', 'card', 'upi') NOT NULL,
    cashier_id INT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_bills_created (created_at),
    FOREIGN KEY (cashier_id) REFERENCES users(id)
  )`,
  `CREATE TABLE IF NOT EXISTS bill_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    bill_id INT NOT NULL,
    product_id INT NOT NULL,
    product_name VARCHAR(100) NOT NULL,
    unit_price DECIMAL(10, 2) NOT NULL,
    quantity INT NOT NULL,
    line_total DECIMAL(10, 2) NOT NULL,
    FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
  )`,
  `CREATE TABLE IF NOT EXISTS customers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    phone VARCHAR(15) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS customer_otp_limits (
    phone VARCHAR(15) PRIMARY KEY,
    window_started_at TIMESTAMP NULL,
    last_requested_at TIMESTAMP NULL,
    request_count TINYINT UNSIGNED NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_no VARCHAR(30) NULL UNIQUE,
    customer_id INT NULL,
    customer_name VARCHAR(100) NOT NULL,
    customer_phone VARCHAR(15) NOT NULL,
    fulfillment_mode ENUM('delivery') NOT NULL DEFAULT 'delivery',
    delivery_address VARCHAR(500) NOT NULL,
    payment_mode ENUM('cash') NOT NULL DEFAULT 'cash',
    subtotal DECIMAL(10, 2) NOT NULL,
    delivery_charge DECIMAL(10, 2) NOT NULL DEFAULT 0,
    total DECIMAL(10, 2) NOT NULL,
    status ENUM('pending', 'accepted', 'out_for_delivery', 'delivered') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_orders_created (created_at),
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    product_id INT NOT NULL,
    product_name VARCHAR(100) NOT NULL,
    unit_price DECIMAL(10, 2) NOT NULL,
    quantity INT NOT NULL,
    line_total DECIMAL(10, 2) NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
  )`
];
const SEED_PRODUCTS = [
  ["White Bread", "Bread", 45, "loaf", 40],
  ["Brown Bread", "Bread", 55, "loaf", 30],
  ["Butter Croissant", "Pastry", 60, "pcs", 50],
  ["Chocolate Muffin", "Pastry", 50, "pcs", 60],
  ["Veg Puff", "Snacks", 25, "pcs", 80],
  ["Egg Puff", "Snacks", 30, "pcs", 60],
  ["Black Forest Cake", "Cakes", 650, "kg", 8],
  ["Plum Cake", "Cakes", 320, "pcs", 12],
  ["Butter Cookies", "Cookies", 120, "box", 25],
  ["Rusk", "Cookies", 80, "pack", 35]
];
const log$3 = createLogger("db");
function configFromEnv(database = process.env.MYSQL_DATABASE ?? "bakery_billing") {
  return {
    host: process.env.MYSQL_HOST ?? "localhost",
    port: Number(process.env.MYSQL_PORT ?? 3306),
    user: process.env.MYSQL_USER ?? "root",
    password: process.env.MYSQL_PASSWORD ?? "",
    database,
    // Cloud MySQL (Railway public URL, TiDB Cloud, Aiven…) usually needs SSL: set MYSQL_SSL=true
    ssl: process.env.MYSQL_SSL === "true" ? { minVersion: "TLSv1.2", rejectUnauthorized: process.env.MYSQL_SSL_REJECT_UNAUTHORIZED !== "false" } : void 0
  };
}
let pool = null;
async function initDatabase(config = configFromEnv()) {
  if (!/^[A-Za-z0-9_]+$/.test(config.database)) {
    throw new Error(`Invalid database name: ${config.database}`);
  }
  const { database, ...serverConfig } = config;
  const bootstrap = await mysql.createConnection(serverConfig);
  try {
    await bootstrap.query(`CREATE DATABASE IF NOT EXISTS \`${database}\``);
  } catch (error) {
    log$3.warn(`Could not run CREATE DATABASE (continuing with existing "${database}")`, error);
  } finally {
    await bootstrap.end();
  }
  pool = mysql.createPool({
    ...config,
    connectionLimit: Number(process.env.MYSQL_POOL_LIMIT ?? 10),
    // use 2 on Vercel
    decimalNumbers: true,
    dateStrings: true
  });
  for (const sql of SCHEMA_STATEMENTS) await pool.query(sql);
  await migrateOrders(pool);
  await seedDefaults(pool);
  log$3.info(`Connected to MySQL database "${database}"`);
  return pool;
}
async function migrateOrders(db) {
  const [deliveryChargeColumns] = await db.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'delivery_charge'`
  );
  if (deliveryChargeColumns.length === 0) {
    await db.query("ALTER TABLE orders ADD COLUMN delivery_charge DECIMAL(10, 2) NOT NULL DEFAULT 0 AFTER subtotal");
  }
  const [columns] = await db.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'customer_id'`
  );
  if (columns.length === 0) {
    await db.query("ALTER TABLE orders ADD COLUMN customer_id INT NULL AFTER order_no");
  }
  const [statusColumns] = await db.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'status'`
  );
  const statusType = String(statusColumns[0]?.COLUMN_TYPE ?? "");
  if (!statusType.includes("'out_for_delivery'")) {
    await db.query(
      "ALTER TABLE orders MODIFY status ENUM('pending', 'accepted', 'out_for_delivery', 'delivered') NOT NULL DEFAULT 'pending'"
    );
  }
  const [constraints] = await db.query(
    `SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'customer_id'
       AND REFERENCED_TABLE_NAME = 'customers'`
  );
  if (constraints.length === 0) {
    try {
      await db.query(
        "ALTER TABLE orders ADD CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL"
      );
    } catch (error) {
      log$3.warn("Skipped adding fk_orders_customer", error);
    }
  }
}
async function seedDefaults(db) {
  const [users] = await db.query("SELECT COUNT(*) AS n FROM users");
  if (users[0].n === 0) {
    const hash = await bcrypt.hash("admin123", 10);
    await db.query(
      "INSERT INTO users (username, password_hash, full_name, role) VALUES (?, ?, ?, ?), (?, ?, ?, ?)",
      ["admin", hash, "Administrator", "admin", "cashier", await bcrypt.hash("cashier123", 10), "Counter Cashier", "cashier"]
    );
    log$3.warn("Seeded default users admin/admin123 and cashier/cashier123 — change these passwords");
  }
  const [products] = await db.query("SELECT COUNT(*) AS n FROM products");
  if (products[0].n === 0) {
    await db.query("INSERT INTO products (name, category, price, unit, stock) VALUES ?", [SEED_PRODUCTS]);
    log$3.info(`Seeded ${SEED_PRODUCTS.length} sample products`);
  }
}
function getPool() {
  if (!pool) throw new Error("Database not initialised");
  return pool;
}
const CHANNELS = [
  "auth:login",
  "auth:logout",
  "auth:me",
  "customer:register",
  "customer:login",
  "customer:otp:send",
  "customer:otp:verify",
  "customer:me",
  "customer:logout",
  "products:list",
  "products:create",
  "products:update",
  "products:delete",
  "storefront:products",
  "orders:create",
  "orders:list",
  "orders:mine",
  "orders:update-status",
  "bills:create",
  "bills:update",
  "bills:list",
  "bills:get",
  "dashboard:stats"
];
const PAYMENT_MODES = ["cash", "card", "upi"];
const result = (errors) => ({ valid: errors.length === 0, errors });
const isPercent = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100;
function isValidPhone(phone) {
  return typeof phone === "string" && /^[6-9]\d{9}$/.test(phone.trim());
}
function validateLogin(username, password) {
  const errors = [];
  if (!username?.trim()) errors.push("Username is required");
  if (!password) errors.push("Password is required");
  return result(errors);
}
function validateCustomerRegistration(input) {
  if (!input || typeof input !== "object") return result(["Invalid account details"]);
  const errors = [];
  if (typeof input.fullName !== "string" || !input.fullName.trim()) errors.push("Name is required");
  else if (input.fullName.trim().length > 100) errors.push("Name must be 100 characters or fewer");
  if (typeof input.phone !== "string" || !isValidPhone(input.phone)) errors.push("Enter a valid 10-digit mobile number");
  if (typeof input.password !== "string" || input.password.length < 8) errors.push("Password must be at least 8 characters");
  else if (input.password.length > 72) errors.push("Password must be 72 characters or fewer");
  return result(errors);
}
function validateCustomerLogin(input) {
  if (!input || typeof input !== "object") return result(["Invalid sign-in details"]);
  const errors = [];
  if (typeof input.phone !== "string" || !isValidPhone(input.phone)) errors.push("Enter a valid 10-digit mobile number");
  if (typeof input.password !== "string" || !input.password) errors.push("Password is required");
  return result(errors);
}
function validateCustomerOtpSend(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return result(["Invalid sign-in details"]);
  if (typeof input.phone !== "string" || !isValidPhone(input.phone))
    return result(["Enter a valid 10-digit mobile number"]);
  return result([]);
}
function validateCustomerOtpVerify(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return result(["Invalid sign-in details"]);
  const errors = [];
  if (typeof input.phone !== "string" || !isValidPhone(input.phone))
    errors.push("Enter a valid 10-digit mobile number");
  if (typeof input.otp !== "string" || !/^\d{6}$/.test(input.otp))
    errors.push("Enter the 6-digit verification code");
  return result(errors);
}
function validateProductInput(input) {
  const errors = [];
  if (!input.name?.trim()) errors.push("Name is required");
  else if (input.name.trim().length > 100) errors.push("Name must be 100 characters or fewer");
  if (!input.category?.trim()) errors.push("Category is required");
  if (typeof input.price !== "number" || !Number.isFinite(input.price) || input.price <= 0)
    errors.push("Price must be greater than 0");
  if (!input.unit?.trim()) errors.push("Unit is required");
  if (typeof input.stock !== "number" || !Number.isInteger(input.stock) || input.stock < 0)
    errors.push("Stock must be a whole number of 0 or more");
  return result(errors);
}
function validateOrderInput(input) {
  if (!input || typeof input !== "object") return result(["Invalid order details"]);
  const errors = [];
  if (typeof input.deliveryAddress !== "string" || !input.deliveryAddress.trim()) errors.push("Delivery address is required");
  else if (input.deliveryAddress.trim().length > 500) errors.push("Delivery address must be 500 characters or fewer");
  if (!Array.isArray(input.items) || input.items.length === 0) {
    errors.push("Add at least one item to your order");
  } else if (input.items.length > 50 || input.items.some(
    (item) => !item || typeof item !== "object" || !Number.isInteger(item.productId) || item.productId <= 0 || !Number.isInteger(item.quantity) || item.quantity <= 0
  )) {
    errors.push("Every item needs a valid product and a quantity of at least 1");
  }
  return result(errors);
}
function validateOrderStatus(status) {
  return status === "pending" || status === "accepted" || status === "out_for_delivery" || status === "delivered";
}
function validateBillInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return result(["Invalid bill details"]);
  const errors = [];
  if (!Array.isArray(input.items) || input.items.length === 0) {
    errors.push("Add at least one item to the bill");
  } else if (input.items.length > 50) {
    errors.push("A bill can include at most 50 items");
  } else if (input.items.some(
    (item) => !item || typeof item !== "object" || Array.isArray(item) || !Number.isSafeInteger(item.productId) || item.productId <= 0 || !Number.isSafeInteger(item.quantity) || item.quantity <= 0
  )) {
    errors.push("Every item needs a valid product and a quantity of at least 1");
  }
  if (!isPercent(input.discountPercent)) errors.push("Discount must be between 0 and 100%");
  if (!isPercent(input.taxPercent)) errors.push("Tax must be between 0 and 100%");
  if (!input.paymentMode || !PAYMENT_MODES.includes(input.paymentMode))
    errors.push("Choose a payment mode");
  if (input.customerPhone && !isValidPhone(input.customerPhone))
    errors.push("Phone must be a 10-digit mobile number");
  if (input.customerName !== void 0 && input.customerName !== null && typeof input.customerName !== "string")
    errors.push("Customer name must be text");
  else if (typeof input.customerName === "string" && input.customerName.length > 100)
    errors.push("Customer name must be 100 characters or fewer");
  return result(errors);
}
const DELIVERY_CHARGE = 30;
function calculateDeliveryOrderTotal(subtotal, deliveryCharge = DELIVERY_CHARGE) {
  return round2(subtotal + deliveryCharge);
}
function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
function calculateBillTotals(lines, discountPercent, taxPercent) {
  const subtotal = round2(lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0));
  const discountAmount = round2(subtotal * discountPercent / 100);
  const taxAmount = round2((subtotal - discountAmount) * taxPercent / 100);
  const total = round2(subtotal - discountAmount + taxAmount);
  return { subtotal, discountAmount, taxAmount, total };
}
function toDateKey(date = /* @__PURE__ */ new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}
function formatBillNo(id, date = /* @__PURE__ */ new Date()) {
  return `BK-${toDateKey(date)}-${String(id).padStart(5, "0")}`;
}
const toCustomer = (row) => ({
  id: row.id,
  fullName: row.full_name,
  phone: row.phone
});
async function registerCustomer(db, input) {
  const passwordHash = await bcrypt.hash(input.password, 10);
  try {
    const [result2] = await db.query(
      "INSERT INTO customers (full_name, phone, password_hash) VALUES (?, ?, ?)",
      [input.fullName.trim(), input.phone.trim(), passwordHash]
    );
    return { id: result2.insertId, fullName: input.fullName.trim(), phone: input.phone.trim() };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ER_DUP_ENTRY")
      throw new Error("An account already exists for this mobile number");
    throw error;
  }
}
async function verifyCustomerLogin(db, phone, password) {
  const [rows] = await db.query(
    "SELECT id, full_name, phone, password_hash FROM customers WHERE phone = ?",
    [phone.trim()]
  );
  const customer = rows[0];
  if (!customer || !await bcrypt.compare(password, customer.password_hash)) return null;
  return toCustomer(customer);
}
async function findCustomerByPhone(db, phone) {
  const [rows] = await db.query(
    "SELECT id, full_name, phone FROM customers WHERE phone = ?",
    [phone.trim()]
  );
  return rows[0] ? toCustomer(rows[0]) : null;
}
class Msg91ConfigurationError extends Error {
}
class Msg91RequestError extends Error {
}
function getConfig() {
  const authKey = process.env.MSG91_AUTH_KEY?.trim();
  const templateId = process.env.MSG91_OTP_TEMPLATE_ID?.trim();
  if (!authKey || !templateId) {
    throw new Msg91ConfigurationError(
      "OTP SMS is not configured. Set MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID on the server."
    );
  }
  return { authKey, templateId };
}
async function request(path, params, method, fetcher) {
  const { authKey } = getConfig();
  const endpoint = path ? `https://control.msg91.com/api/v5/otp/${path}` : "https://control.msg91.com/api/v5/otp";
  let response;
  try {
    response = await fetcher(`${endpoint}?${params.toString()}`, {
      method,
      headers: { authkey: authKey, accept: "application/json" },
      signal: AbortSignal.timeout(1e4)
    });
  } catch {
    throw new Msg91RequestError("MSG91 request failed");
  }
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Msg91RequestError("MSG91 returned an invalid response");
  }
  if (!response.ok || !body || typeof body !== "object" || Array.isArray(body)) {
    throw new Msg91RequestError(`MSG91 request failed with status ${response.status}`);
  }
  return body;
}
async function sendOtp(phone, fetcher = fetch) {
  const { templateId } = getConfig();
  const params = new URLSearchParams({
    template_id: templateId,
    mobile: `91${phone}`,
    otp_length: "6",
    otp_expiry: "5"
  });
  const response = await request("", params, "POST", fetcher);
  if (response.type !== "success") throw new Msg91RequestError("MSG91 rejected the OTP request");
}
async function verifyOtp(phone, otp, fetcher = fetch) {
  const params = new URLSearchParams({ mobile: `91${phone}`, otp });
  const response = await request("verify", params, "GET", fetcher);
  return response.type === "success";
}
const log$2 = createLogger("customer-otp");
class CustomerOtpError extends Error {
}
async function reserveOtpRequest(db, phone) {
  await db.query("INSERT IGNORE INTO customer_otp_limits (phone) VALUES (?)", [phone]);
  const [result2] = await db.query(
    `UPDATE customer_otp_limits
     SET request_count = IF(
           window_started_at IS NULL OR window_started_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 HOUR),
           1,
           request_count + 1
         ),
         window_started_at = IF(
           window_started_at IS NULL OR window_started_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 HOUR),
           CURRENT_TIMESTAMP,
           window_started_at
         ),
         last_requested_at = CURRENT_TIMESTAMP
     WHERE phone = ?
       AND (last_requested_at IS NULL OR last_requested_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 60 SECOND))
       AND (
         window_started_at IS NULL
         OR window_started_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 HOUR)
         OR request_count < 5
       )`,
    [phone]
  );
  if (result2.affectedRows !== 1) {
    throw new CustomerOtpError("Please wait before requesting another OTP.");
  }
}
async function requestCustomerOtp(db, phone) {
  const customer = await findCustomerByPhone(db, phone);
  if (!customer) return;
  await reserveOtpRequest(db, phone);
  try {
    await sendOtp(phone);
  } catch (error) {
    if (error instanceof Msg91ConfigurationError) throw new CustomerOtpError(error.message);
    log$2.error("MSG91 could not send a customer OTP", error);
    throw new CustomerOtpError("Could not send OTP. Check the SMS provider settings and try again.");
  }
}
async function loginCustomerWithOtp(db, phone, otp) {
  const customer = await findCustomerByPhone(db, phone);
  if (!customer) return null;
  try {
    return await verifyOtp(phone, otp) ? customer : null;
  } catch (error) {
    if (error instanceof Msg91ConfigurationError) throw new CustomerOtpError(error.message);
    log$2.error("MSG91 could not verify a customer OTP", error);
    throw new CustomerOtpError("Could not verify OTP. Check the SMS provider settings and try again.");
  }
}
async function verifyLogin(db, username, password) {
  const [rows] = await db.query("SELECT * FROM users WHERE username = ?", [username.trim()]);
  const row = rows[0];
  if (!row || !await bcrypt.compare(password, row.password_hash)) return null;
  return { id: row.id, username: row.username, fullName: row.full_name, role: row.role };
}
const toProduct = (r) => ({
  id: r.id,
  name: r.name,
  category: r.category,
  price: r.price,
  unit: r.unit,
  stock: r.stock,
  isActive: r.is_active === 1
});
async function listProducts(db, opts = {}) {
  const where = [];
  const params = [];
  if (!opts.includeInactive) where.push("is_active = 1");
  if (opts.search?.trim()) {
    where.push("(name LIKE ? OR category LIKE ?)");
    const like = `%${opts.search.trim()}%`;
    params.push(like, like);
  }
  const sql = `SELECT * FROM products ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY category, name`;
  const [rows] = await db.query(sql, params);
  return rows.map(toProduct);
}
async function getProduct(db, id) {
  const [rows] = await db.query("SELECT * FROM products WHERE id = ?", [id]);
  if (!rows[0]) throw new Error("Product not found");
  return toProduct(rows[0]);
}
async function createProduct(db, p) {
  const [res] = await db.query(
    "INSERT INTO products (name, category, price, unit, stock) VALUES (?, ?, ?, ?, ?)",
    [p.name.trim(), p.category.trim(), p.price, p.unit.trim(), p.stock]
  );
  return getProduct(db, res.insertId);
}
async function updateProduct(db, id, p) {
  const [res] = await db.query(
    "UPDATE products SET name = ?, category = ?, price = ?, unit = ?, stock = ?, is_active = 1 WHERE id = ?",
    [p.name.trim(), p.category.trim(), p.price, p.unit.trim(), p.stock, id]
  );
  if (res.affectedRows === 0) throw new Error("Product not found");
  return getProduct(db, id);
}
async function deactivateProduct(db, id) {
  await db.query("UPDATE products SET is_active = 0 WHERE id = ?", [id]);
}
const BILL_SELECT = `
  SELECT b.*, u.full_name AS cashier_name
  FROM bills b JOIN users u ON u.id = b.cashier_id`;
const toBill = (r) => ({
  id: r.id,
  billNo: r.bill_no,
  customerName: r.customer_name,
  customerPhone: r.customer_phone,
  subtotal: r.subtotal,
  discountPercent: r.discount_percent,
  discountAmount: r.discount_amount,
  taxPercent: r.tax_percent,
  taxAmount: r.tax_amount,
  total: r.total,
  paymentMode: r.payment_mode,
  cashierName: r.cashier_name,
  createdAt: r.created_at
});
async function createBill(db, input, cashierId) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const ids = [...new Set(input.items.map((i) => i.productId))];
    const [products] = await conn.query(
      "SELECT id, name, price, stock FROM products WHERE id IN (?) AND is_active = 1 FOR UPDATE",
      [ids]
    );
    const byId = new Map(products.map((p) => [p.id, p]));
    const qty = /* @__PURE__ */ new Map();
    for (const i of input.items) qty.set(i.productId, (qty.get(i.productId) ?? 0) + i.quantity);
    const lines = [...qty].map(([productId, quantity]) => {
      const p = byId.get(productId);
      if (!p) throw new Error(`Product #${productId} is not available`);
      if (p.stock < quantity) throw new Error(`Only ${p.stock} left of ${p.name}`);
      return { productId, productName: p.name, unitPrice: p.price, quantity };
    });
    const totals = calculateBillTotals(lines, input.discountPercent, input.taxPercent);
    const [res] = await conn.query(
      `INSERT INTO bills (customer_name, customer_phone, subtotal, discount_percent, discount_amount,
        tax_percent, tax_amount, total, payment_mode, cashier_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.customerName?.trim() || null,
        input.customerPhone?.trim() || null,
        totals.subtotal,
        input.discountPercent,
        totals.discountAmount,
        input.taxPercent,
        totals.taxAmount,
        totals.total,
        input.paymentMode,
        cashierId
      ]
    );
    const billId = res.insertId;
    await conn.query("UPDATE bills SET bill_no = ? WHERE id = ?", [formatBillNo(billId), billId]);
    await conn.query(
      "INSERT INTO bill_items (bill_id, product_id, product_name, unit_price, quantity, line_total) VALUES ?",
      [lines.map((l) => [billId, l.productId, l.productName, l.unitPrice, l.quantity, round2(l.unitPrice * l.quantity)])]
    );
    for (const l of lines) {
      await conn.query("UPDATE products SET stock = stock - ? WHERE id = ?", [l.quantity, l.productId]);
    }
    await conn.commit();
    return getBill(db, billId);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
async function updateBill(db, id, input) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [billRows] = await conn.query(
      "SELECT id FROM bills WHERE id = ? FOR UPDATE",
      [id]
    );
    if (!billRows[0]) throw new Error("Bill not found");
    const [oldItems] = await conn.query(
      "SELECT product_id, product_name, unit_price, quantity FROM bill_items WHERE bill_id = ? ORDER BY id",
      [id]
    );
    const oldQuantities = /* @__PURE__ */ new Map();
    const oldItemsByProduct = /* @__PURE__ */ new Map();
    for (const item of oldItems) {
      const productId = Number(item.product_id);
      oldQuantities.set(productId, (oldQuantities.get(productId) ?? 0) + Number(item.quantity));
      if (!oldItemsByProduct.has(productId)) {
        oldItemsByProduct.set(productId, {
          productName: item.product_name,
          unitPrice: Number(item.unit_price)
        });
      }
    }
    const quantities = /* @__PURE__ */ new Map();
    for (const item of input.items) {
      quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    }
    const ids = [.../* @__PURE__ */ new Set([...oldQuantities.keys(), ...quantities.keys()])].sort((a, b) => a - b);
    const [products] = await conn.query(
      "SELECT id, name, price, stock, is_active FROM products WHERE id IN (?) ORDER BY id FOR UPDATE",
      [ids]
    );
    const productsById = new Map(products.map((product) => [Number(product.id), product]));
    const lines = [...quantities].map(([productId, quantity]) => {
      const product = productsById.get(productId);
      if (!product) throw new Error(`Product #${productId} is not available`);
      const oldQuantity = oldQuantities.get(productId) ?? 0;
      if (!product.is_active && (oldQuantity === 0 || quantity > oldQuantity)) {
        throw new Error(`Product #${productId} is not available`);
      }
      if (Number(product.stock) + oldQuantity < quantity) {
        throw new Error(`Only ${Number(product.stock) + oldQuantity} left of ${product.name}`);
      }
      const oldItem = oldItemsByProduct.get(productId);
      return {
        productId,
        productName: oldItem?.productName ?? product.name,
        unitPrice: oldItem?.unitPrice ?? Number(product.price),
        quantity
      };
    });
    const totals = calculateBillTotals(lines, input.discountPercent, input.taxPercent);
    await conn.query(
      `UPDATE bills SET customer_name = ?, customer_phone = ?, subtotal = ?, discount_percent = ?,
        discount_amount = ?, tax_percent = ?, tax_amount = ?, total = ?, payment_mode = ?
       WHERE id = ?`,
      [
        input.customerName?.trim() || null,
        input.customerPhone?.trim() || null,
        totals.subtotal,
        input.discountPercent,
        totals.discountAmount,
        input.taxPercent,
        totals.taxAmount,
        totals.total,
        input.paymentMode,
        id
      ]
    );
    await conn.query("DELETE FROM bill_items WHERE bill_id = ?", [id]);
    await conn.query(
      "INSERT INTO bill_items (bill_id, product_id, product_name, unit_price, quantity, line_total) VALUES ?",
      [lines.map((line) => [id, line.productId, line.productName, line.unitPrice, line.quantity, round2(line.unitPrice * line.quantity)])]
    );
    for (const productId of ids) {
      const stockChange = (oldQuantities.get(productId) ?? 0) - (quantities.get(productId) ?? 0);
      if (stockChange !== 0) {
        await conn.query("UPDATE products SET stock = stock + ? WHERE id = ?", [stockChange, productId]);
      }
    }
    await conn.commit();
    return getBill(db, id);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
async function getBill(db, id) {
  const [rows] = await db.query(`${BILL_SELECT} WHERE b.id = ?`, [id]);
  if (!rows[0]) throw new Error("Bill not found");
  const [items] = await db.query(
    "SELECT product_id, product_name, unit_price, quantity, line_total FROM bill_items WHERE bill_id = ? ORDER BY id",
    [id]
  );
  return {
    ...toBill(rows[0]),
    items: items.map(
      (i) => ({
        productId: i.product_id,
        productName: i.product_name,
        unitPrice: i.unit_price,
        quantity: i.quantity,
        lineTotal: i.line_total
      })
    )
  };
}
async function listBills(db, filter = {}) {
  const where = [];
  const params = [];
  if (filter.search?.trim()) {
    const like = `%${filter.search.trim()}%`;
    where.push("(b.bill_no LIKE ? OR b.customer_name LIKE ? OR b.customer_phone LIKE ?)");
    params.push(like, like, like);
  }
  if (filter.from) {
    where.push("b.created_at >= ?");
    params.push(`${filter.from} 00:00:00`);
  }
  if (filter.to) {
    where.push("b.created_at <= ?");
    params.push(`${filter.to} 23:59:59`);
  }
  const limit = Math.min(Math.max(Number(filter.limit) || 200, 1), 1e3);
  params.push(limit);
  const [rows] = await db.query(
    `${BILL_SELECT} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY b.id DESC LIMIT ?`,
    params
  );
  return rows.map(toBill);
}
function toOrder(row, items = []) {
  return {
    id: row.id,
    orderNo: row.order_no,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    fulfillmentMode: row.fulfillment_mode,
    deliveryAddress: row.delivery_address,
    paymentMode: row.payment_mode,
    subtotal: row.subtotal,
    deliveryCharge: row.delivery_charge,
    total: row.total,
    status: row.status,
    createdAt: row.created_at,
    items
  };
}
function toOrderItems(items) {
  return items.map((item) => ({
    productId: item.product_id,
    productName: item.product_name,
    unitPrice: item.unit_price,
    quantity: item.quantity,
    lineTotal: item.line_total
  }));
}
async function createOrder(db, input, customer, deliveryCharge = 0) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const quantities = /* @__PURE__ */ new Map();
    for (const item of input.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    const ids = [...quantities.keys()];
    const [products] = await conn.query(
      "SELECT id, name, price, stock FROM products WHERE id IN (?) AND is_active = 1 FOR UPDATE",
      [ids]
    );
    const byId = new Map(products.map((product) => [product.id, product]));
    const lines = [...quantities].map(([productId, quantity]) => {
      const product = byId.get(productId);
      if (!product) throw new Error(`Product #${productId} is not available`);
      if (product.stock < quantity) throw new Error(`Only ${product.stock} left of ${product.name}`);
      return { productId, productName: product.name, unitPrice: product.price, quantity };
    });
    const totals = calculateBillTotals(lines, 0, 0);
    const total = calculateDeliveryOrderTotal(totals.subtotal, deliveryCharge);
    const [result2] = await conn.query(
      `INSERT INTO orders (customer_id, customer_name, customer_phone, fulfillment_mode, delivery_address,
        payment_mode, subtotal, delivery_charge, total)
       VALUES (?, ?, ?, 'delivery', ?, 'cash', ?, ?, ?)`,
      [customer.id, customer.fullName, customer.phone, input.deliveryAddress.trim(), totals.subtotal, deliveryCharge, total]
    );
    const orderId = result2.insertId;
    const orderNo = `ORD-${String(orderId).padStart(6, "0")}`;
    await conn.query("UPDATE orders SET order_no = ? WHERE id = ?", [orderNo, orderId]);
    await conn.query(
      "INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, line_total) VALUES ?",
      [lines.map((line) => [orderId, line.productId, line.productName, line.unitPrice, line.quantity, round2(line.unitPrice * line.quantity)])]
    );
    for (const line of lines) {
      await conn.query("UPDATE products SET stock = stock - ? WHERE id = ?", [line.quantity, line.productId]);
    }
    const [orderRows] = await conn.query("SELECT * FROM orders WHERE id = ?", [orderId]);
    if (!orderRows[0]) throw new Error("Order could not be loaded before commit");
    const [savedItems] = await conn.query(
      "SELECT product_id, product_name, unit_price, quantity, line_total FROM order_items WHERE order_id = ? ORDER BY id",
      [orderId]
    );
    const createdOrder = toOrder(orderRows[0], toOrderItems(savedItems));
    await conn.commit();
    return createdOrder;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
async function getOrders(db, rows) {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const [items] = await db.query(
    "SELECT order_id, product_id, product_name, unit_price, quantity, line_total FROM order_items WHERE order_id IN (?) ORDER BY id",
    [ids]
  );
  const byOrderId = /* @__PURE__ */ new Map();
  for (const item of items) {
    const orderItems = byOrderId.get(item.order_id) ?? [];
    orderItems.push(...toOrderItems([item]));
    byOrderId.set(item.order_id, orderItems);
  }
  return rows.map((row) => toOrder(row, byOrderId.get(row.id) ?? []));
}
async function getOrder(db, id) {
  const [rows] = await db.query("SELECT * FROM orders WHERE id = ?", [id]);
  if (!rows[0]) throw new Error("Order not found");
  return (await getOrders(db, rows))[0];
}
async function listOrders(db) {
  const [rows] = await db.query("SELECT * FROM orders ORDER BY id DESC LIMIT 500");
  return getOrders(db, rows);
}
async function listCustomerOrders(db, customerId) {
  const [rows] = await db.query(
    "SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 500",
    [customerId]
  );
  return getOrders(db, rows);
}
async function updateOrderStatus(db, id, status) {
  const [result2] = await db.query("UPDATE orders SET status = ? WHERE id = ?", [status, id]);
  if (result2.affectedRows === 0) {
    const [rows] = await db.query("SELECT id FROM orders WHERE id = ?", [id]);
    if (!rows.length) throw new Error("Order not found");
  }
  return getOrder(db, id);
}
async function getDashboardStats(db) {
  const [[today]] = await db.query(
    "SELECT COALESCE(SUM(total), 0) AS sales, COUNT(*) AS bills FROM bills WHERE created_at >= CURDATE()"
  );
  const [[month]] = await db.query(
    `SELECT COALESCE(SUM(total), 0) AS sales FROM bills
     WHERE created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`
  );
  const [top] = await db.query(
    `SELECT bi.product_name AS name, SUM(bi.quantity) AS quantity, SUM(bi.line_total) AS revenue
     FROM bill_items bi JOIN bills b ON b.id = bi.bill_id
     WHERE b.created_at >= CURDATE() - INTERVAL 6 DAY
     GROUP BY bi.product_name ORDER BY quantity DESC LIMIT 5`
  );
  const [lowStock] = await db.query(
    "SELECT id, name, stock, unit FROM products WHERE is_active = 1 AND stock <= 10 ORDER BY stock LIMIT 10"
  );
  return {
    todaySales: Number(today.sales),
    todayBills: Number(today.bills),
    monthSales: Number(month.sales),
    topProducts: top.map((t) => ({ name: t.name, quantity: Number(t.quantity), revenue: Number(t.revenue) })),
    lowStock: lowStock.map((p) => ({ id: p.id, name: p.name, stock: p.stock, unit: p.unit })),
    recentBills: await listBills(db, { limit: 5 })
  };
}
const log$1 = createLogger("web-api");
const SESSION_COOKIE = "bakery_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1e3;
class RequestError extends Error {
}
let fallbackSecret = null;
function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set (at least 32 characters) in production");
  }
  fallbackSecret ??= randomBytes(32).toString("hex");
  return fallbackSecret;
}
function sign(value) {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url");
}
function encodeSession(session) {
  const body = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  return `${body}.${sign(body)}`;
}
function decodeSession(token) {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(body));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const session = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (typeof session.expiresAt !== "number" || session.expiresAt <= Date.now()) return null;
    return session;
  } catch {
    return null;
  }
}
function isHttps(req) {
  if (process.env.COOKIE_SECURE === "true") return true;
  const proto = String(req.headers["x-forwarded-proto"] ?? "").split(",")[0].trim();
  return proto === "https";
}
function cookieFlags(req) {
  return `HttpOnly; SameSite=Strict; Path=/${isHttps(req) ? "; Secure" : ""}`;
}
function writeSessionCookie(req, res, session) {
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${encodeSession(session)}; ${cookieFlags(req)}; Max-Age=${SESSION_TTL_MS / 1e3}`);
}
function setSession(req, res, value) {
  writeSessionCookie(req, res, { ...value, expiresAt: Date.now() + SESSION_TTL_MS });
}
function clearSessionCookie(req, res) {
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; ${cookieFlags(req)}; Max-Age=0`);
}
function sessionFromRequest(req) {
  const cookie = req.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const token = cookie?.slice(SESSION_COOKIE.length + 1);
  return token ? decodeSession(token) : null;
}
function sendJson(res, result2, status = 200) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(result2));
}
function assertValid(value) {
  if (!value.valid) throw new RequestError(value.errors.join(". "));
}
function assertId(id) {
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0)
    throw new RequestError("Invalid record ID");
}
function allowedOrigins() {
  return (process.env.ALLOWED_ORIGINS ?? "").split(",").map((value) => value.trim().replace(/\/+$/, "")).filter(Boolean);
}
function isAllowedOrigin(req, originUrl) {
  if (allowedOrigins().includes(originUrl.origin)) return true;
  const forwardedHost = String(req.headers["x-forwarded-host"] ?? "").split(",")[0].trim();
  const requestHost = forwardedHost || req.headers.host;
  return originUrl.host === requestHost;
}
async function dispatch(channel, payload, session, req, res) {
  switch (channel) {
    case "auth:login": {
      const { username, password } = payload;
      assertValid(validateLogin(username, password));
      const user = await verifyLogin(getPool(), username, password);
      if (!user) throw new RequestError("Invalid username or password");
      setSession(req, res, { user });
      return user;
    }
    case "auth:logout": {
      clearSessionCookie(req, res);
      return null;
    }
    case "auth:me":
      return session.user ?? null;
    case "customer:register": {
      const input = payload;
      assertValid(validateCustomerRegistration(input));
      const customer = await registerCustomer(getPool(), input);
      setSession(req, res, { customer });
      return customer;
    }
    case "customer:login": {
      const input = payload;
      assertValid(validateCustomerLogin(input));
      const customer = await verifyCustomerLogin(getPool(), input.phone, input.password);
      if (!customer) throw new RequestError("Mobile number or password is incorrect");
      setSession(req, res, { customer });
      return customer;
    }
    case "customer:otp:send": {
      const { phone } = payload;
      assertValid(validateCustomerOtpSend({ phone }));
      try {
        await requestCustomerOtp(getPool(), phone.trim());
      } catch (error) {
        if (error instanceof CustomerOtpError) throw new RequestError(error.message);
        throw error;
      }
      return null;
    }
    case "customer:otp:verify": {
      const { phone, otp } = payload;
      assertValid(validateCustomerOtpVerify({ phone, otp }));
      let customer;
      try {
        customer = await loginCustomerWithOtp(getPool(), phone.trim(), otp);
      } catch (error) {
        if (error instanceof CustomerOtpError) throw new RequestError(error.message);
        throw error;
      }
      if (!customer) throw new RequestError("Mobile number or verification code is incorrect");
      setSession(req, res, { customer });
      return customer;
    }
    case "customer:me":
      return session.customer ?? null;
    case "customer:logout": {
      clearSessionCookie(req, res);
      return null;
    }
    case "storefront:products":
      return listProducts(getPool());
    case "products:list": {
      if (!session.user) throw new RequestError("Please sign in again");
      return listProducts(getPool(), payload);
    }
    case "products:create": {
      if (session.user?.role !== "admin") throw new RequestError("Admins only");
      const input = payload;
      assertValid(validateProductInput(input));
      return createProduct(getPool(), input);
    }
    case "products:update": {
      if (session.user?.role !== "admin") throw new RequestError("Admins only");
      const { id: id2, data } = payload;
      assertId(id2);
      assertValid(validateProductInput(data));
      return updateProduct(getPool(), id2, data);
    }
    case "products:delete": {
      if (session.user?.role !== "admin") throw new RequestError("Admins only");
      const { id: id2 } = payload;
      assertId(id2);
      await deactivateProduct(getPool(), id2);
      return null;
    }
    case "orders:create": {
      if (!session.customer) throw new RequestError("Sign in to your customer account before placing an order");
      const input = payload;
      assertValid(validateOrderInput(input));
      return createOrder(getPool(), input, session.customer, DELIVERY_CHARGE);
    }
    case "orders:list":
      if (session.user?.role !== "admin") throw new RequestError("Admins only");
      return listOrders(getPool());
    case "orders:mine":
      if (!session.customer) throw new RequestError("Sign in to see your orders");
      return listCustomerOrders(getPool(), session.customer.id);
    case "orders:update-status": {
      if (session.user?.role !== "admin") throw new RequestError("Admins only");
      const { id: id2, status } = payload;
      assertId(id2);
      if (!validateOrderStatus(status)) throw new RequestError("Choose a valid order status");
      return updateOrderStatus(getPool(), id2, status);
    }
    case "bills:create": {
      if (!session.user) throw new RequestError("Please sign in again");
      const input = payload;
      assertValid(validateBillInput(input));
      return createBill(getPool(), input, session.user.id);
    }
    case "bills:update": {
      if (!session.user) throw new RequestError("Please sign in again");
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new RequestError("Invalid bill details");
      }
      const { id: id2, input } = payload;
      assertId(id2);
      assertValid(validateBillInput(input));
      try {
        return await updateBill(getPool(), id2, input);
      } catch (err) {
        if (err instanceof Error && /left of|not available/.test(err.message)) throw new RequestError(err.message);
        throw err;
      }
    }
    case "bills:list":
      if (!session.user) throw new RequestError("Please sign in again");
      return listBills(getPool(), payload);
    case "bills:get":
      if (!session.user) throw new RequestError("Please sign in again");
      const { id } = payload;
      assertId(id);
      return getBill(getPool(), id);
    case "dashboard:stats":
      if (!session.user) throw new RequestError("Please sign in again");
      return getDashboardStats(getPool());
  }
}
async function handleApi(req, res, readBody) {
  try {
    if (req.method !== "POST") {
      sendJson(res, { ok: false, error: "POST is required for this API endpoint" }, 405);
      return;
    }
    const origin = req.headers.origin;
    let originUrl;
    try {
      if (!origin) throw new Error("Missing Origin header");
      originUrl = new URL(origin);
    } catch {
      throw new RequestError("Cross-origin request blocked");
    }
    if (!isAllowedOrigin(req, originUrl)) throw new RequestError("Cross-origin request blocked");
    if (!req.headers["content-type"]?.toLowerCase().startsWith("application/json"))
      throw new RequestError("Content-Type must be application/json");
    const body = await readBody();
    if (!body || typeof body !== "object") throw new RequestError("Invalid API request");
    const { channel, payload } = body;
    if (typeof channel !== "string") throw new RequestError("Invalid API channel");
    if (!CHANNELS.includes(channel)) throw new RequestError("Unknown API channel");
    const existing = sessionFromRequest(req);
    if (existing && (existing.user || existing.customer)) writeSessionCookie(req, res, { ...existing, expiresAt: Date.now() + SESSION_TTL_MS });
    const session = existing ?? { expiresAt: Date.now() + SESSION_TTL_MS };
    const result2 = await dispatch(channel, payload, session, req, res);
    sendJson(res, { ok: true, data: result2 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof RequestError) sendJson(res, { ok: false, error: message }, 400);
    else {
      log$1.error("API request failed", error);
      if (!res.headersSent) sendJson(res, { ok: false, error: "The request could not be completed" }, 500);
      else res.destroy();
    }
  }
}
const log = createLogger("vercel");
let ready = null;
function ensureDatabase() {
  ready ??= initDatabase().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}
function describeDbError(error) {
  const missing = ["MYSQL_HOST", "MYSQL_USER", "MYSQL_PASSWORD"].filter((key) => !process.env[key]);
  if (missing.length) return `missing environment variable(s) ${missing.join(", ")} — add them in Vercel and Redeploy`;
  const err = error;
  const message = String(err?.message ?? error).slice(0, 200);
  switch (err?.code) {
    case "ENOTFOUND":
      return `host "${process.env.MYSQL_HOST}" not found — check MYSQL_HOST`;
    case "ETIMEDOUT":
    case "ECONNREFUSED":
      return `cannot reach ${process.env.MYSQL_HOST}:${process.env.MYSQL_PORT ?? 3306} — check MYSQL_HOST and MYSQL_PORT (TiDB uses 4000)`;
    case "ER_ACCESS_DENIED_ERROR":
      return "wrong user or password — check MYSQL_USER (with its prefix, e.g. 2abc.root) and MYSQL_PASSWORD";
    default:
      if (/insecure transport|SSL|TLS/i.test(message)) return `${message} — set MYSQL_SSL=true`;
      return `${err?.code ?? "error"}: ${message}`;
  }
}
async function handler(req, res) {
  try {
    await ensureDatabase();
  } catch (error) {
    log.error("Database connection failed", error);
    sendJson(res, { ok: false, error: `Database connection failed: ${describeDbError(error)}` }, 500);
    return;
  }
  await handleApi(req, res, async () => {
    let body;
    try {
      body = req.body;
    } catch {
      throw new RequestError("Request body must be valid JSON");
    }
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        throw new RequestError("Request body must be valid JSON");
      }
    }
    return body;
  });
}
export {
  handler as default
};
