// Sends crashes that happen in the browser to the API, which logs them as one
// redacted line (backend routes/clientErrors.ts). Nothing about the user's
// data is sent: the error message, file:line frames, the page and the build.

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001'
const MAX_PER_LOAD = 5

export type ClientErrorKind = 'error' | 'unhandledrejection' | 'render'

export interface ClientErrorReport {
  kind: ClientErrorKind
  message: string
  stack?: string
  page?: string
  build?: string
}

const sent = new Set<string>()

/** Page name from the hash route, without query (`#savings?id=1` → `savings`). */
export function currentPage(hash: string): string {
  return hash.replace(/^#\/?/, '').split('?')[0].slice(0, 60) || 'dashboard'
}

export function toReport(kind: ClientErrorKind, reason: unknown, hash: string, build?: string): ClientErrorReport | null {
  let message: string
  let stack: string | undefined
  if (reason instanceof Error) {
    message = `${reason.name}: ${reason.message}`
    stack = reason.stack
  } else if (typeof reason === 'string') {
    message = reason
  } else {
    return null
  }
  // Network failures and aborted requests are expected offline; they are not crashes.
  if (/^(AxiosError|CanceledError)\b|Network Error|Failed to fetch|Load failed|ResizeObserver loop/.test(message)) return null
  return {
    kind,
    message: message.slice(0, 2000),
    stack: stack?.slice(0, 8000),
    page: currentPage(hash),
    build,
  }
}

/** Dedupes by message and caps the number of reports per page load. */
export function shouldSend(report: ClientErrorReport): boolean {
  const key = `${report.kind}|${report.message}`
  if (sent.has(key) || sent.size >= MAX_PER_LOAD) return false
  sent.add(key)
  return true
}

export function reportClientError(kind: ClientErrorKind, reason: unknown): void {
  const report = toReport(kind, reason, location.hash, import.meta.env.VITE_BUILD_DATE)
  if (!report || !shouldSend(report)) return
  if (!import.meta.env.PROD) return
  try {
    void fetch(`${API_URL}/api/client-errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      keepalive: true,
    }).catch(() => {})
  } catch { /* reporting must never throw */ }
}

export function installErrorReporting(): void {
  window.addEventListener('error', e => reportClientError('error', e.error ?? e.message))
  window.addEventListener('unhandledrejection', e => reportClientError('unhandledrejection', e.reason))
}

/** For tests only. */
export function resetErrorReporting(): void {
  sent.clear()
}
