import { getRequestHeader } from '@tanstack/react-start/server'

// Pass the visitor's address on so the API can rate limit each visitor, not the whole site at once.
function visitorHeaders(): Record<string, string> {
  try {
    const forwarded = getRequestHeader('x-forwarded-for')
    return forwarded ? { 'X-Forwarded-For': forwarded } : {}
  } catch {
    return {}
  }
}

export async function api(path: string, init: RequestInit = {}) {
  const base = process.env.API_URL || 'http://localhost:8100'
  return fetch(`${base}/api${path}`, {
    ...init,
    headers: { Accept: 'application/json', ...visitorHeaders(), ...init.headers },
    signal: AbortSignal.timeout(8000),
  })
}

export async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await api(path, init)
  if (!response.ok) throw new Error(`API responded with ${response.status} for ${path}`)
  return response.json()
}

// Returns null on a 404 so routes can show their own not-found page.
export async function jsonOrNull<T>(path: string): Promise<T | null> {
  const response = await api(path)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`API responded with ${response.status} for ${path}`)
  return response.json()
}
