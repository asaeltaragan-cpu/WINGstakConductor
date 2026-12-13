import type { ConductorApi } from './index'

declare global {
  interface Window {
    api: ConductorApi
  }
}

export {}
