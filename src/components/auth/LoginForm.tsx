import { useState, type FormEvent } from 'react'
import type { User } from '../../types'
import { auth } from '../../services/auth'
import { validateLogin } from '../../utils/validators'

export function LoginForm({ onLogin, onBack }: { onLogin: (user: User) => void; onBack: () => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const check = validateLogin(username, password)
    if (!check.valid) return setError(check.errors.join('. '))
    setBusy(true)
    setError('')
    try {
      onLogin(await auth.login(username, password))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <form className="card login-card" onSubmit={submit}>
        <div className="login-brand-mark" aria-hidden="true">{String.fromCodePoint(0x1f950)}</div>
        <span className="store-eyebrow">BAKERY TEAM</span>
        <h1>{import.meta.env.VITE_SHOP_NAME ?? 'The Daily Crumb'}</h1>
        <p className="login-intro">Welcome back. Sign in to manage your bakery.</p>
        <label>
          Username
          <input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label>
          Password
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <div className="alert">{error}</div>}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <button type="button" className="link login-back" onClick={onBack}>Back to bakery</button>
      </form>
    </div>
  )
}