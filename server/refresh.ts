/** One refresh per process. A stale entry or a cold cache must not let every
 * visitor restart a failed build immediately. Keep serving the existing
 * handler's stale response (or its 502 on a cold start) during the cooldown. */
export function shareRefresh<T>(build: () => Promise<T>, now = Date.now) {
  let pending: Promise<T> | undefined
  let failure: { until: number; error: unknown } | undefined
  return (): Promise<T> => {
    if (pending) return pending
    if (failure && now() < failure.until) return Promise.reject(failure.error)
    failure = undefined
    pending = Promise.resolve()
      .then(build)
      .catch((error: unknown) => {
        failure = { until: now() + 60_000, error }
        throw error
      })
      .finally(() => {
        pending = undefined
      })
    return pending
  }
}
