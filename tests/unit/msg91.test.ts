import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Msg91ConfigurationError, Msg91RequestError, sendOtp, verifyOtp } from '../../electron/msg91'

const originalAuthKey = process.env.MSG91_AUTH_KEY
const originalTemplateId = process.env.MSG91_OTP_TEMPLATE_ID

beforeEach(() => {
  process.env.MSG91_AUTH_KEY = 'test-auth-key'
  process.env.MSG91_OTP_TEMPLATE_ID = 'test-template'
})

afterEach(() => {
  if (originalAuthKey === undefined) delete process.env.MSG91_AUTH_KEY
  else process.env.MSG91_AUTH_KEY = originalAuthKey
  if (originalTemplateId === undefined) delete process.env.MSG91_OTP_TEMPLATE_ID
  else process.env.MSG91_OTP_TEMPLATE_ID = originalTemplateId
})

describe('MSG91 OTP API', () => {
  it('sends a six-digit OTP using the configured template and private auth header', async () => {
    let requestUrl = ''
    let requestInit: RequestInit | undefined
    const fetcher: typeof fetch = async (input, init) => {
      requestUrl = input.toString()
      requestInit = init
      return new Response(JSON.stringify({ type: 'success' }), { status: 200 })
    }

    await sendOtp('9876543210', fetcher)

    const url = new URL(requestUrl)
    expect(url.pathname).toBe('/api/v5/otp')
    expect(url.searchParams.get('template_id')).toBe('test-template')
    expect(url.searchParams.get('mobile')).toBe('919876543210')
    expect(url.searchParams.get('otp_length')).toBe('6')
    expect(url.searchParams.get('otp_expiry')).toBe('5')
    expect(new Headers(requestInit?.headers).get('authkey')).toBe('test-auth-key')
  })

  it('requires MSG91 credentials and treats provider rejection as an error', async () => {
    delete process.env.MSG91_AUTH_KEY
    await expect(sendOtp('9876543210', fetch)).rejects.toBeInstanceOf(Msg91ConfigurationError)
    process.env.MSG91_AUTH_KEY = 'test-auth-key'

    const fetcher: typeof fetch = async () => new Response(JSON.stringify({ type: 'error' }), { status: 200 })
    await expect(sendOtp('9876543210', fetcher)).rejects.toBeInstanceOf(Msg91RequestError)
  })

  it('only accepts MSG91 success as verified', async () => {
    const success: typeof fetch = async () => new Response(JSON.stringify({ type: 'success' }), { status: 200 })
    const rejected: typeof fetch = async () => new Response(JSON.stringify({ type: 'error' }), { status: 200 })

    await expect(verifyOtp('9876543210', '012345', success)).resolves.toBe(true)
    await expect(verifyOtp('9876543210', '012345', rejected)).resolves.toBe(false)
  })
})