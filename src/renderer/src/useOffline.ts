import { useCallback, useEffect, useState } from 'react'
import type { OfflineModule } from '../../shared/types'

const POLL_MS = 1500

/**
 * Os módulos offline. Enquanto algum baixa, pergunta de novo a cada 1,5 s: o download
 * corre no main e não avisa a tela. Só o banco local, então funciona sem conexão.
 */
export function useOffline(): { modules: OfflineModule[]; refresh: () => Promise<void> } {
  const [modules, setModules] = useState<OfflineModule[]>([])

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setModules(await window.api.offline.list())
    } catch {
      // a lista fica como estava; o próximo ciclo tenta de novo
    }
  }, [])

  useEffect(() => {
    let current = true
    window.api.offline.list().then(
      (loaded) => current && setModules(loaded),
      () => undefined
    )
    return () => {
      current = false
    }
  }, [])

  const downloading = modules.some((m) => m.state === 'downloading')
  useEffect(() => {
    if (!downloading) return
    const timer = setInterval(() => void refresh(), POLL_MS)
    return () => clearInterval(timer)
  }, [downloading, refresh])

  return { modules, refresh }
}
