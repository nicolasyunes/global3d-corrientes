// Margin and "en espera" choice, remembered on this device.
const KEY = 'g3d.projection'
export const DEFAULT_MARGIN = 10

export interface ProjectionSettings {
  margin: string
  waiting: boolean
}

export function readSettings(): ProjectionSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return {
      margin: String(saved.margin ?? DEFAULT_MARGIN),
      waiting: saved.waiting === true,
    }
  } catch {
    return { margin: String(DEFAULT_MARGIN), waiting: false }
  }
}

export function saveSettings(settings: ProjectionSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    /* preferencia opcional */
  }
}

// "12,5" → 12.5; empty, negative or garbage → null.
export function parseGrams(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'))
  return text.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null
}
