/// <reference types="vite/client" />

import type { Api } from '../ipc/contract'

declare global {
  interface Window {
    readonly api: Api
  }
}
