import { useCallback, useEffect, useState } from 'react'
import type { WorkshopConfig } from './capacity'
import { getWorkshopConfig, listWorkLoad, type WorkLoad } from './capacity.api'

export interface WorkLoadState extends WorkLoad {
  cfg: WorkshopConfig
  // When it was read.
  at: Date
}

// What is committed and what the workshop can print. `failed` never blocks
// the screen that uses it.
export function useWorkLoad() {
  const [state, setState] = useState<WorkLoadState | null>(null)
  const [failed, setFailed] = useState(false)
  const reload = useCallback(async () => {
    try {
      const [cfg, work] = await Promise.all([
        getWorkshopConfig(),
        listWorkLoad(),
      ])
      setState({ cfg, ...work, at: new Date() })
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])
  useEffect(() => {
    void reload()
  }, [reload])
  return { state, failed, reload }
}
