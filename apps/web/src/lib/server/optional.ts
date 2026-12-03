/**
 * Requête facultative (attribution, contributeurs) : en cas d'échec ou de lenteur, la page s'affiche
 * avec la valeur de repli au lieu d'attendre. La requête n'est pas annulée côté base, mais la page
 * ne l'attend plus au-delà de `ms`.
 */
export async function optional<T>(work: Promise<T>, fallback: T, label: string, ms = 1500): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      console.error(`[facultatif] ${label} : délai de ${ms} ms dépassé`)
      resolve(fallback)
    }, ms)
  })
  const guarded = work.catch((e: unknown) => {
    console.error(`[facultatif] ${label} indisponible`, e)
    return fallback
  })
  try {
    return await Promise.race([guarded, timeout])
  } finally {
    clearTimeout(timer)
  }
}
