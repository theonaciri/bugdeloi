/** Fractions exactes et dates civiles. Aucun flottant n'entre dans un calcul. */

export interface Q {
  n: bigint
  d: bigint
}
const pgcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : pgcd(b, a % b))
export function q(n: bigint, d = 1n): Q {
  if (d === 0n) throw new RangeError('dénominateur nul')
  const s = d < 0n ? -1n : 1n
  const g = pgcd(n, d)
  return { n: (s * n) / g, d: (s * d) / g }
}
/** « 11600 », « -0.25 » : décimal écrit en entier, sans exposant ni séparateur. */
export function lireQ(t: string): Q | null {
  const m = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/.exec(t)
  if (!m) return null
  const dec = m[3] ?? ''
  const n = BigInt((m[2] ?? '') + dec)
  return q(m[1] ? -n : n, 10n ** BigInt(dec.length))
}
export const plus = (a: Q, b: Q): Q => q(a.n * b.d + b.n * a.d, a.d * b.d)
export const moins = (a: Q, b: Q): Q => q(a.n * b.d - b.n * a.d, a.d * b.d)
export const fois = (a: Q, b: Q): Q => q(a.n * b.n, a.d * b.d)
export const divise = (a: Q, b: Q): Q | null => (b.n === 0n ? null : q(a.n * b.d, a.d * b.n))
export const compare = (a: Q, b: Q): number => {
  const x = a.n * b.d - b.n * a.d
  return x < 0n ? -1 : x > 0n ? 1 : 0
}
/** Écriture décimale si elle est finie, fraction sinon : rien n'est arrondi à l'affichage. */
export function ecrireQ(a: Q): string {
  let [d, p] = [a.d, 0]
  while (d % 10n === 0n) [d, p] = [d / 10n, p + 1]
  while (d % 2n === 0n) [d, p] = [d / 2n, p + 1]
  while (d % 5n === 0n) [d, p] = [d / 5n, p + 1]
  if (d !== 1n) return `${a.n}/${a.d}`
  const k = 10n ** BigInt(p)
  const e = (a.n * k) / a.d
  const s = (e < 0n ? -e : e).toString().padStart(p + 1, '0')
  const dec = p ? s.slice(-p).replace(/0+$/, '') : ''
  return `${e < 0n ? '-' : ''}${p ? s.slice(0, -p) : s}${dec ? `.${dec}` : ''}`
}

const JOUR = 86_400_000
/** Numéro du jour civil, `null` si la date n'existe pas. */
export function lireJour(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const t = Date.parse(`${iso}T00:00:00Z`)
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== iso ? null : t / JOUR
}
export const ecrireJour = (j: number): string => new Date(j * JOUR).toISOString().slice(0, 10)
/** Mois civils : du 31 janvier, un mois mène au dernier jour de février. */
export function ajouterMois(jour: number, mois: number): number {
  const d = new Date(jour * JOUR)
  const dernier = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + mois + 1, 0))
  return (
    Date.UTC(
      dernier.getUTCFullYear(),
      dernier.getUTCMonth(),
      Math.min(d.getUTCDate(), dernier.getUTCDate()),
    ) / JOUR
  )
}
