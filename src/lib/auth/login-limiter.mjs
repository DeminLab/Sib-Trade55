// Limit password verification work before it enters the scrypt queue.
// Limits are per server process and do not depend on untrusted proxy headers.
export function createLoginLimiter({ now = Date.now, maxConcurrent = 4, maxPerEmail = 10, maxTotal = 120, maxKeys = 4096, windowMs = 60_000 } = {}) {
  let active = 0
  let windowStart = now()
  let total = 0
  /** @type {Map<string, number>} */
  const attempts = new Map()
  /** @param {string} email */
  return function acquire(email) {
    const time = now()
    if (time - windowStart >= windowMs || time < windowStart) {
      windowStart = time
      total = 0
      attempts.clear()
    }
    const key = email.trim().toLowerCase()
    const count = attempts.get(key) ?? 0
    if (active >= maxConcurrent || total >= maxTotal || count >= maxPerEmail || (!attempts.has(key) && attempts.size >= maxKeys)) return null
    active++
    total++
    attempts.set(key, count + 1)
    let released = false
    return () => {
      if (!released) { released = true; active-- }
    }
  }
}

export const acquireLoginAttempt = createLoginLimiter()
