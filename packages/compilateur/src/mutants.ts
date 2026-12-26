/**
 * Règles voisines et fausses : une condition ou une exception perdue, une borne incluse au lieu d'exclue. Tant que les essais
 * indépendants ne rejettent pas chacune, ils n'établissent pas que l'élément retiré est bien dans la loi.
 */
import type { Fait, Formule, Regle } from './contrat.ts'

const dire = (f: Formule, faits: Fait[]): string => {
  const ids = [...JSON.stringify(f).matchAll(/"(?:vrai|fait)":"([a-z0-9_]+)"/g)].map((m) => m[1])
  return [...new Set(ids)].map((id) => `« ${faits.find((x) => x.id === id)?.cite.t ?? id} »`).join(', ')
}

const VOISINE = { '<': '<=', '<=': '<', '>': '>=', '>=': '>', '=': null } as const

function voisines(f: Formule, faits: Fait[]): { quoi: string; formule: Formule }[] {
  if ('vrai' in f) return []
  if ('non' in f) return voisines(f.non, faits).map((v) => ({ ...v, formule: { non: v.formule } }))
  if ('cmp' in f) {
    const cmp = VOISINE[f.cmp]
    return cmp ? [{ quoi: `la borne exacte de ${dire(f, faits)}`, formule: { ...f, cmp } }] : []
  }
  const l = 'et' in f ? f.et : f.ou
  const refaire = (x: Formule[]): Formule => ('et' in f ? { et: x } : { ou: x })
  return [
    ...(l.length > 1
      ? l.map((g, i) => ({ quoi: dire(g, faits), formule: refaire(l.filter((_, j) => j !== i)) }))
      : []),
    ...l.flatMap((g, i) =>
      voisines(g, faits).map((v) => ({ ...v, formule: refaire(l.map((h, j) => (j === i ? v.formule : h))) })),
    ),
  ]
}

export function mutants(r: Regle, faits: Fait[]): { quoi: string; regle: Regle }[] {
  return [
    ...(r.si ? [{ quoi: dire(r.si, faits), regle: { ...r, si: null } }] : []),
    ...(r.si ? voisines(r.si, faits).map((v) => ({ quoi: v.quoi, regle: { ...r, si: v.formule } })) : []),
    ...r.sauf.map((e, i) => ({
      quoi: `l'exception ${dire(e.si, faits)}`,
      regle: { ...r, sauf: r.sauf.filter((_, j) => j !== i) },
    })),
    ...r.sauf.flatMap((e, i) =>
      voisines(e.si, faits).map((v) => ({
        quoi: v.quoi,
        regle: { ...r, sauf: r.sauf.map((x, j) => (j === i ? { ...x, si: v.formule } : x)) },
      })),
    ),
  ]
}
