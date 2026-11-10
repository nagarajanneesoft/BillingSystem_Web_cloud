import type { Channel, IpcRequest, IpcResponse, IpcResult } from '../types'

export class ApiError extends Error {}

export function isWebApp(): boolean {
  return typeof window !== 'undefined' && !window.api
}

/** Uses Electron IPC in the desktop app and the same typed API over localhost on the web. */
export async function invoke<C extends Channel>(channel: C, payload?: IpcRequest<C>): Promise<IpcResponse<C>> {
  if (typeof window !== 'undefined' && window.api) {
    const result = await window.api.invoke(channel, payload)
    if (!result.ok) throw new ApiError(result.error)
    return result.data
  }

  let response: Response
  try {
    response = await fetch('/api/invoke', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, payload }),
    })
  } catch {
    throw new ApiError('Local web server unavailable — start it with `npm run web`')
  }

  const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
  if (!contentType.includes('application/json')) {
    if (response.status === 404) {
      throw new ApiError('API server not found. Locally run `npm run web`; on Vercel check the /api rewrite in vercel.json points to your backend URL.')
    }
    throw new ApiError(`Local web server returned an invalid response (${response.status})`)
  }

  let result: IpcResult<IpcResponse<C>>
  try {
    result = await response.json() as IpcResult<IpcResponse<C>>
  } catch {
    throw new ApiError(`Local web server returned an invalid response (${response.status})`)
  }
  if (!result.ok) throw new ApiError(result.error)
  return result.data
}
