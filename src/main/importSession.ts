import { session } from 'electron'
import type { Session } from 'electron'

const PARTITION = 'cookbook-import'

export interface ImportSession {
  clearSession(): Promise<void>
  /** A fetch that runs in the locked-down in-memory session. */
  fetch(url: string, init: RequestInit): Promise<Response>
}

function lockDownSession(importSession: Session): void {
  importSession.on('will-download', (event) => event.preventDefault())
  importSession.setPermissionRequestHandler((_contents, _permission, decide) => decide(false))
  importSession.setPermissionCheckHandler(() => false)
}

/** One in-memory session, locked down, that is wiped after every import. */
export function createImportSession(): ImportSession {
  const importSession = session.fromPartition(PARTITION)
  lockDownSession(importSession)

  return {
    fetch: (url, init) => importSession.fetch(url, init),
    async clearSession() {
      await importSession.clearStorageData()
      await importSession.clearCache()
      await importSession.closeAllConnections()
    },
  }
}
