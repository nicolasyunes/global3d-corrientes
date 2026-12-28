// Textos de temporada: se apagan solos, para que no queden vencidos en la web.

/** Hasta el 20 de diciembre todavía se llega a entregar antes de fin de año. */
export function promisesYearEnd(now: Date = new Date()): boolean {
  const m = now.getMonth() // 0 = enero
  return m === 10 || (m === 11 && now.getDate() <= 20)
}

/** El bloque "Fin de año" se muestra en noviembre y diciembre. */
export function showYearEndBand(now: Date = new Date()): boolean {
  const m = now.getMonth()
  return m === 10 || m === 11
}
