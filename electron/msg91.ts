export class Msg91ConfigurationError extends Error {}

export class Msg91RequestError extends Error {}

function getConfig() {
  const authKey = process.env.MSG91_AUTH_KEY?.trim()
  const templateId = process.env.MSG91_OTP_TEMPLATE_ID?.trim()
  if (!authKey || !templateId) {
    throw new Msg91ConfigurationError(
      'OTP SMS is not configured. Set MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID on the server.',
    )
  }
  return { authKey, templateId }
}

async function request(path: string, params: URLSearchParams, method: 'GET' | 'POST', fetcher: typeof fetch) {
  const { authKey } = getConfig()
  const endpoint = path
    ? `https://control.msg91.com/api/v5/otp/${path}`
    : 'https://control.msg91.com/api/v5/otp'
  let response: Response
  try {
    response = await fetcher(`${endpoint}?${params.toString()}`, {
      method,
      headers: { authkey: authKey, accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new Msg91RequestError('MSG91 request failed')
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Msg91RequestError('MSG91 returned an invalid response')
  }

  if (!response.ok || !body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Msg91RequestError(`MSG91 request failed with status ${response.status}`)
  }
  return body as { type?: unknown }
}

export async function sendOtp(phone: string, fetcher: typeof fetch = fetch): Promise<void> {
  const { templateId } = getConfig()
  const params = new URLSearchParams({
    template_id: templateId,
    mobile: `91${phone}`,
    otp_length: '6',
    otp_expiry: '5',
  })
  const response = await request('', params, 'POST', fetcher)
  if (response.type !== 'success') throw new Msg91RequestError('MSG91 rejected the OTP request')
}

export async function verifyOtp(phone: string, otp: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const params = new URLSearchParams({ mobile: `91${phone}`, otp })
  const response = await request('verify', params, 'GET', fetcher)
  return response.type === 'success'
}