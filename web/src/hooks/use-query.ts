import { useCallback, useEffect, useRef, useState } from 'react'

export function useQuery<T>(
  fetcher: () => Promise<T>,
  deps: unknown[] = [],
  intervalMs?: number
): { data: T | null; error: string | null; loading: boolean; refresh: () => void } {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const seq = useRef(0)
  const depsKey = deps.join(',')

  const run = useCallback(() => {
    const current = ++seq.current
    setLoading(true)
    fetcher()
      .then(result => {
        if (current !== seq.current) return
        setData(result)
        setError(null)
      })
      .catch(err => {
        if (current !== seq.current) return
        setError(err.message)
      })
      .finally(() => {
        if (current !== seq.current) return
        setLoading(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depsKey])

  useEffect(() => {
    run()
    if (intervalMs) {
      const timer = setInterval(run, intervalMs)
      return () => clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depsKey])

  return { data, error, loading, refresh: run }
}
