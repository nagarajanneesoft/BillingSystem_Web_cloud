import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Customer, Product } from "../../types";
import { customerAuth } from "../../services/auth";
import { storefrontDb } from "../../services/database";
import { isWebApp } from "../../services/api";
import {
  calculateBillTotals,
  calculateDeliveryOrderTotal,
  DELIVERY_CHARGE,
  formatCurrency,
} from "../../utils/helpers";
import {
  isValidPhone,
  validateCustomerOtpSend,
  validateCustomerOtpVerify,
  validateCustomerRegistration,
} from "../../utils/validators";
import { CustomerOrders } from "./CustomerOrders";

const categoryIcons: Record<string, string> = {
  Bread: "🍞",
  Pastry: "🥐",
  Snacks: "🥟",
  Cakes: "🎂",
  Cookies: "🍪",
};

export function Storefront({ onStaffLogin }: { onStaffLogin: () => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [orderNo, setOrderNo] = useState("");
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [showOrders, setShowOrders] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  async function loadProducts() {
    setLoading(true);
    setLoadError("");
    try {
      setProducts(await storefrontDb.products());
    } catch (err) {
      setLoadError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProducts();
    customerAuth
      .currentCustomer()
      .then(setCustomer)
      .catch((err: Error) => setLoadError(err.message));
  }, []);

  const categories = useMemo(
    () => ["All", ...new Set(products.map((product) => product.category))],
    [products],
  );
  const visibleProducts = products.filter(
    (product) =>
      (category === "All" || product.category === category) &&
      `${product.name} ${product.category}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const cartItems = products
    .filter((product) => quantities[product.id])
    .map((product) => ({
      product,
      quantity: quantities[product.id],
    }));
  const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = calculateBillTotals(
    cartItems.map(({ product, quantity }) => ({
      unitPrice: product.price,
      quantity,
    })),
    0,
    0,
  ).total;
  const deliveryCharge = itemCount > 0 && isWebApp() ? DELIVERY_CHARGE : 0;
  const total =
    itemCount > 0 ? calculateDeliveryOrderTotal(subtotal, deliveryCharge) : 0;

  function changeQuantity(product: Product, change: number) {
    setQuantities((current) => {
      const next = Math.max(
        0,
        Math.min(product.stock, (current[product.id] ?? 0) + change),
      );
      const updated = { ...current };
      if (next === 0) delete updated[product.id];
      else updated[product.id] = next;
      return updated;
    });
    setError("");
    setOrderNo("");
  }

  async function placeOrder(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!customer) {
      setAuthMode("register");
      setAuthOpen(true);
      return;
    }
    if (!cartItems.length)
      return setError("Add something delicious to your basket first.");
    if (!deliveryAddress.trim())
      return setError("Please enter your delivery address.");

    setBusy(true);
    try {
      const order = await storefrontDb.createOrder({
        deliveryAddress,
        items: cartItems.map(({ product, quantity }) => ({
          productId: product.id,
          quantity,
        })),
      });
      setOrderNo(order.orderNo);
      setQuantities({});
      setDeliveryAddress("");
      await loadProducts();
      setShowOrders(true);
    } catch (err) {
      setError((err as Error).message);
      await loadProducts();
    } finally {
      setBusy(false);
    }
  }

  async function signOutCustomer() {
    await customerAuth.logout();
    setCustomer(null);
    setShowOrders(false);
    setError("");
  }

  return (
    <div className="storefront" id="top">
      <header className="store-nav">
        <a className="store-brand" href="#top">
          <span className="store-brand-mark">🥐</span>
          <span>
            {import.meta.env.VITE_SHOP_NAME ?? "The Daily Crumb"}
            <small>BAKED WITH LOVE</small>
          </span>
        </a>
        <nav className="store-links">
          <a href="#menu" onClick={() => setShowOrders(false)}>
            Our menu
          </a>
          <a href="#story">Our bakery</a>
        </nav>
        <button
          className="store-menu-toggle"
          type="button"
          aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((open) => !open)}
        >
          <span aria-hidden="true">{mobileMenuOpen ? "\u00d7" : "\u2630"}</span>
        </button>
        <div
          className={`store-nav-actions ${mobileMenuOpen ? "mobile-open" : ""}`}
        >
          {!customer && (
            <button
              className="store-basket-link"
              onClick={() => {
                setMobileMenuOpen(false);
                document
                  .getElementById("cart")
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              Basket <span>{itemCount}</span>
            </button>
          )}
          {customer ? (
            <div className="store-profile">
              <button
                className="store-profile-trigger"
                type="button"
                aria-expanded={profileOpen}
                aria-haspopup="true"
                onClick={() => setProfileOpen((open) => !open)}
              >
                <span className="store-profile-avatar" aria-hidden="true">
                  {customer.fullName.charAt(0).toUpperCase()}
                </span>
                <span className="store-profile-name">{customer.fullName}</span>
                <span className="store-profile-chevron" aria-hidden="true" />
              </button>
              {profileOpen && (
                <div className="store-profile-dropdown">
                  <div className="store-profile-details">
                    <strong>{customer.fullName}</strong>
                    <span>{customer.phone}</span>
                  </div>
                  <button
                    className="store-profile-link"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setProfileOpen(false);
                      document
                        .getElementById("cart")
                        ?.scrollIntoView({ behavior: "smooth" });
                    }}
                  >
                    Basket <span>{itemCount} items</span>
                  </button>
                  <button
                    className="store-profile-link"
                    onClick={() => {
                      setShowOrders(true);
                      setMobileMenuOpen(false);
                      setProfileOpen(false);
                    }}
                  >
                    My orders
                  </button>
                  <button
                    className="store-profile-link"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setProfileOpen(false);
                      void signOutCustomer();
                    }}
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              className="store-staff-link store-customer-login"
              onClick={() => {
                setAuthMode("register");
                setAuthOpen(true);
                setMobileMenuOpen(false);
              }}
            >
              Login / Sign up
            </button>
          )}
          <button
            className="store-staff-link store-admin-login"
            onClick={() => {
              setMobileMenuOpen(false);
              onStaffLogin();
            }}
          >
            Admin login
          </button>
        </div>
      </header>

      <main className="store-main">
        <section className="store-hero" id="story">
          <div className="store-hero-copy">
            <span className="store-eyebrow">FRESH FROM OUR OVEN</span>
            <h1>
              A little joy,
              <br />
              baked fresh every day.
            </h1>
            <p>
              Small-batch bakes, honest ingredients, and the kind of comfort
              that makes any day better.
            </p>
            <a
              className="store-primary-link"
              href="#menu"
              onClick={() => setShowOrders(false)}
            >
              Explore today's menu <span>→</span>
            </a>
            <div className="store-promises">
              <span>✦ Baked fresh daily</span>
              <span>✦ Delivered with care</span>
            </div>
          </div>
          <div
            className="store-hero-art"
            aria-label="Freshly baked bread and pastries"
          >
            <div className="store-art-sun" />
            <span className="store-art-bread">🥖</span>
            <span className="store-art-croissant">🥐</span>
            <span className="store-art-cake">🍰</span>
            <span className="store-art-note">
              Made fresh
              <br />
              every morning
            </span>
          </div>
        </section>

        {showOrders && customer ? (
          <CustomerOrders
            orderPlaced={orderNo}
            onBack={() => setShowOrders(false)}
          />
        ) : (
          <section className="store-menu-layout" id="menu">
            <div className="store-menu">
              <div className="store-section-heading">
                <div>
                  <span className="store-eyebrow">
                    A FRESH BATCH, JUST FOR YOU
                  </span>
                  <h2>Today's favourites</h2>
                </div>
                <span className="store-product-count">
                  {products.length} bakes
                </span>
              </div>
              <div className="store-menu-tools">
                <div
                  className="store-categories"
                  aria-label="Filter by category"
                >
                  {categories.map((item) => (
                    <button
                      key={item}
                      className={category === item ? "selected" : ""}
                      onClick={() => setCategory(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <input
                  className="store-search"
                  aria-label="Search menu"
                  placeholder="Search the menu…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              {loadError && (
                <div className="alert">
                  {loadError}{" "}
                  <button className="link" onClick={() => void loadProducts()}>
                    Try again
                  </button>
                </div>
              )}
              {loading ? (
                <div className="store-empty">Warming up the oven…</div>
              ) : visibleProducts.length === 0 ? (
                <div className="store-empty">
                  No bakes found. Try another category or search.
                </div>
              ) : (
                <div className="store-product-grid">
                  {visibleProducts.map((product) => (
                    <article
                      className={`store-product ${product.stock === 0 ? "sold-out" : ""}`}
                      key={product.id}
                    >
                      <div
                        className={`store-product-art art-${product.category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                      >
                        <span>{categoryIcons[product.category] ?? "🧁"}</span>
                        <small>{product.category}</small>
                      </div>
                      <div className="store-product-info">
                        <div>
                          <h3>{product.name}</h3>
                          <span className="store-unit">Per {product.unit}</span>
                        </div>
                        <strong>{formatCurrency(product.price)}</strong>
                      </div>
                      <div className="store-product-action">
                        {quantities[product.id] ? (
                          <div className="store-qty">
                            <button
                              aria-label={`Remove one ${product.name}`}
                              onClick={() => changeQuantity(product, -1)}
                            >
                              −
                            </button>
                            <span>{quantities[product.id]}</span>
                            <button
                              aria-label={`Add one ${product.name}`}
                              onClick={() => changeQuantity(product, 1)}
                              disabled={quantities[product.id] >= product.stock}
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <button
                            className="store-add"
                            onClick={() => changeQuantity(product, 1)}
                            disabled={product.stock === 0}
                          >
                            {product.stock === 0
                              ? "Sold out"
                              : "Add to basket +"}
                          </button>
                        )}
                        {product.stock > 0 && product.stock < 5 && (
                          <small className="store-low-stock">
                            Only {product.stock} left
                          </small>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>

            <aside className="store-cart" id="cart">
              <div className="store-cart-heading">
                <div>
                  <span className="store-eyebrow">YOUR ORDER</span>
                  <h2>
                    Your basket <span>{itemCount}</span>
                  </h2>
                </div>
                <span className="store-cart-icon">🛍️</span>
              </div>
              {orderNo && (
                <div className="store-success">
                  <span>✓</span>
                  <div>
                    <strong>Order placed!</strong>
                    <p>
                      Your order <b>{orderNo}</b> is now in your order history.
                    </p>
                  </div>
                </div>
              )}
              {cartItems.length === 0 ? (
                <div className="store-cart-empty">
                  <span>🥯</span>
                  <p>Your basket is waiting for something lovely.</p>
                </div>
              ) : (
                <div className="store-cart-items">
                  {cartItems.map(({ product, quantity }) => (
                    <div className="store-cart-item" key={product.id}>
                      <div>
                        <strong>{product.name}</strong>
                        <small>
                          {formatCurrency(product.price)} × {quantity}
                        </small>
                      </div>
                      <div className="store-cart-item-end">
                        <strong>
                          {formatCurrency(product.price * quantity)}
                        </strong>
                        <button
                          className="link danger"
                          onClick={() => changeQuantity(product, -quantity)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {deliveryCharge > 0 && (
                <div className="store-cart-fee">
                  <span>Items</span>
                  <strong>{formatCurrency(subtotal)}</strong>
                  <span>Delivery charge</span>
                  <strong>{formatCurrency(deliveryCharge)}</strong>
                </div>
              )}
              <div className="store-cart-total">
                <span>Total</span>
                <strong>{formatCurrency(total)}</strong>
              </div>
              <p className="store-checkout-note">
                Delivery only · Cash on delivery
              </p>
              {customer ? (
                <form className="store-checkout" onSubmit={placeOrder}>
                  <div className="store-customer-greeting">
                    <strong>{customer.fullName}</strong>
                    <span>{customer.phone}</span>
                  </div>
                  <label>
                    Delivery address
                    <textarea
                      maxLength={500}
                      rows={3}
                      value={deliveryAddress}
                      onChange={(event) =>
                        setDeliveryAddress(event.target.value)
                      }
                      placeholder="House / street / area"
                      required
                    />
                  </label>
                  {error && <div className="alert">{error}</div>}
                  <button
                    className="store-place-order"
                    disabled={busy || loading || itemCount === 0}
                  >
                    {busy
                      ? "Placing your order…"
                      : `Place delivery order · ${formatCurrency(total)}`}
                  </button>
                  <p className="store-secure-note">
                    Pay cash when your order is delivered.
                  </p>
                </form>
              ) : (
                <div className="store-signin-prompt">
                  <p>
                    Create an account or sign in to place a delivery order and
                    track it here.
                  </p>
                  <button
                    className="store-place-order"
                    onClick={() => {
                      setAuthMode("register");
                      setAuthOpen(true);
                    }}
                  >
                    Sign in / Create account
                  </button>
                </div>
              )}
            </aside>
          </section>
        )}
      </main>
      <footer className="store-footer">
        <span>🥐 {import.meta.env.VITE_SHOP_NAME ?? "The Daily Crumb"}</span>
        <span>Delivery only · Cash on delivery</span>
        <button onClick={onStaffLogin}>Staff sign in</button>
      </footer>
      {authOpen && (
        <CustomerAuthModal
          mode={authMode}
          onModeChange={setAuthMode}
          onClose={() => setAuthOpen(false)}
          onAuthenticated={(value) => {
            setCustomer(value);
            setAuthOpen(false);
          }}
        />
      )}
    </div>
  );
}

function CustomerAuthModal({
  mode,
  onModeChange,
  onClose,
  onAuthenticated,
}: {
  mode: "login" | "register";
  onModeChange: (mode: "login" | "register") => void;
  onClose: () => void;
  onAuthenticated: (customer: Customer) => void;
}) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loginMethod, setLoginMethod] = useState<"password" | "otp">("password");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (mode === "login" && loginMethod === "otp") {
      const validation = validateCustomerOtpVerify({ phone, otp: otpCode });
      if (!validation.valid) return setError(validation.errors.join(". "));
      setBusy(true);
      try {
        const customer = await customerAuth.loginWithOtp(phone, otpCode);
        onAuthenticated(customer);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not verify OTP");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (mode === "register") {
      const validation = validateCustomerRegistration({
        fullName,
        phone,
        password,
      });
      if (!validation.valid) return setError(validation.errors.join(". "));
      if (password !== confirmPassword)
        return setError("Passwords do not match");
    } else {
      if (!isValidPhone(phone))
        return setError("Enter a valid 10-digit mobile number");
      if (!password) return setError("Password is required");
    }

    setBusy(true);
    try {
      const customer =
        mode === "register"
          ? await customerAuth.register({ fullName, phone, password })
          : await customerAuth.login(phone, password);
      onAuthenticated(customer);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendOtp() {
    const validation = validateCustomerOtpSend({ phone });
    if (!validation.valid) return setError(validation.errors.join(". "));
    setError("");
    setOtpSent(false);
    setBusy(true);
    try {
      await customerAuth.requestOtp(phone);
      setOtpSent(true);
      setOtpCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send OTP");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form className="card customer-auth-modal" onSubmit={submit}>
        <button
          type="button"
          className="customer-auth-close"
          aria-label="Close"
          onClick={onClose}
        >
          ×
        </button>
        <span className="store-eyebrow">YOUR BAKERY ACCOUNT</span>
        <h2>{mode === "register" ? "Create your profile" : "Welcome back"}</h2>
        <p className="muted">
          Sign in to order delivery and follow your orders.
        </p>
        {mode === "login" && (
          <div className="customer-auth-methods" role="group" aria-label="Sign-in method">
            <button type="button" aria-pressed={loginMethod === "password"} className={loginMethod === "password" ? "selected" : ""} onClick={() => { setLoginMethod("password"); setError(""); setOtpSent(false); setOtpCode(""); }}>Password</button>
            <button type="button" aria-pressed={loginMethod === "otp"} className={loginMethod === "otp" ? "selected" : ""} onClick={() => { setLoginMethod("otp"); setError(""); setOtpSent(false); setOtpCode(""); }}>Mobile OTP</button>
          </div>
        )}
        {mode === "register" && (
          <label>
            Your name
            <input
              autoComplete="name"
              maxLength={100}
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
            />
          </label>
        )}
        <label>
          Mobile number
          <input
            autoComplete="tel"
            inputMode="numeric"
            maxLength={10}
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value.replace(/\D/g, "").slice(0, 10));
              setOtpSent(false);
              setOtpCode("");
            }}
            required
          />
        </label>
        {(mode === "register" || loginMethod === "password") && (
          <label>
            Password
            <input
              type="password"
              autoComplete={
                mode === "register" ? "new-password" : "current-password"
              }
              minLength={mode === "register" ? 8 : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
        )}
        {mode === "login" && loginMethod === "otp" && (
          <div className="customer-otp-panel">
            <label>
              Verification code
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="6-digit code"
                value={otpCode}
                onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                disabled={!otpSent || busy}
                required
              />
            </label>
            <button type="button" className="store-place-order" onClick={sendOtp} disabled={busy || !isValidPhone(phone)}>
              {busy ? "Please wait…" : otpSent ? "Resend OTP" : "Send OTP"}
            </button>
            <p role="status" aria-live="polite">
              {otpSent
                ? "If an account exists for this number, an OTP was sent. Check your SMS."
                : "We will send a 6-digit OTP to your registered mobile number."}
            </p>
            <button type="submit" className="store-place-order" disabled={busy || !otpSent || otpCode.length !== 6}>
              {busy ? "Please wait…" : "Verify OTP & sign in"}
            </button>
          </div>
        )}
        {mode === "register" && (
          <label>
            Confirm password
            <input
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
            />
          </label>
        )}
        {error && <div className="alert">{error}</div>}
        {!(mode === "login" && loginMethod === "otp") && (
          <button className="store-place-order" disabled={busy}>
            {busy
              ? "Please wait…"
              : mode === "register"
                ? "Create account"
                : "Sign in"}
          </button>
        )}
        <p className="customer-auth-switch">
          {mode === "register"
            ? "Already have an account?"
            : "New to our bakery?"}{" "}
          <button
            type="button"
            className="link"
            onClick={() => {
              onModeChange(mode === "register" ? "login" : "register");
              setError("");
            }}
          >
            {mode === "register" ? "Sign in" : "Create account"}
          </button>
        </p>
      </form>
    </div>
  );
}
