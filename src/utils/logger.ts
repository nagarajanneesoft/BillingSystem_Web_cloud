type Level = 'debug' | 'info' | 'warn' | 'error'

const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }

const minLevel: Level =
  (typeof process !== 'undefined' && (process.env?.LOG_LEVEL as Level)) || 'info'

function log(level: Level, scope: string, message: string, meta?: unknown) {
  if (ORDER[level] < ORDER[minLevel]) return
  const line = `${new Date().toISOString()} [${level.toUpperCase()}] ${scope}: ${message}`
  const fn = level === 'debug' ? console.log : console[level]
  meta === undefined ? fn(line) : fn(line, meta)
}

/** Small scoped logger usable from both the Electron main process and the renderer. */
export function createLogger(scope: string) {
  return {
    debug: (msg: string, meta?: unknown) => log('debug', scope, msg, meta),
    info: (msg: string, meta?: unknown) => log('info', scope, msg, meta),
    warn: (msg: string, meta?: unknown) => log('warn', scope, msg, meta),
    error: (msg: string, meta?: unknown) => log('error', scope, msg, meta),
  }
}

export const logger = createLogger('app')
