/**
 * Règles voisines et fausses : une condition ou une exception perdue, une borne incluse au lieu d'exclue. Tant que les essais
 * indépendants ne rejettent pas chacune, ils n'établissent pas que l'élément retiré est bien dans la loi.
 */
import type { Fait, Formule, Regle, Terme } from './contrat.ts'
import { Incompatible, typer } from './logique.ts'

const dire = (f: Formule, faits: Fait[]): string => {
  const ids = [...JSON.stringify(f).matchAll(/"(?:vrai|fait)":"([a-z0-9_]+)"/g)].map((m) => m[1])
  return [...new Set(ids)].map((id) => `« ${faits.find((x) => x.id === id)?.cite.t ?? id} »`).join(', ')
}

const VOISINES = { '<': ['<='], '<=': ['<'], '>': ['>='], '>=': ['>'], '=': ['<=', '>='] } as const

function voisines(f: Formule, faits: Fait[]): { quoi: string; formule: Formule }[] {
  if ('vrai' in f) return []
  if ('non' in f) return voisines(f.non, faits).map((v) => ({ ...v, formule: { non: v.formule } }))
  if ('cmp' in f) {
    return VOISINES[f.cmp].map((cmp) => ({
      quoi: `la borne exacte de ${dire(f, faits)}`,
      formule: { ...f, cmp },
    }))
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

/** Calculs voisins : opération échangée, terme perdu, date décalée dans l'autre sens. */
function calculs(t: Terme): Terme[] {
  if ('fait' in t || 'mesure' in t) return []
  if ('decale' in t)
    return [
      { ...t, sens: t.sens === 1 ? -1 : 1 },
      t.decale,
      ...calculs(t.decale).map((decale): Terme => ({ ...t, decale })),
    ]
  const [op, [a, b]] = Object.entries(t)[0] as [string, [Terme, Terme]]
  const refaire = (o: string, x: Terme, y: Terme) => ({ [o]: [x, y] }) as unknown as Terme
  const autre = { plus: 'moins', moins: 'plus', min: 'max', max: 'min' }[op]
  return [
    ...(autre ? [refaire(autre, a, b)] : []),
    // Un terme ou un facteur perdu. Celui qui change l'unité est écarté par `typer` avant d'être essayé.
    a,
    b,
    ...calculs(a).map((x) => refaire(op, x, b)),
    ...calculs(b).map((x) => refaire(op, a, x)),
  ]
}

function memeUnite(a: Terme, b: Terme, faits: Fait[]): boolean {
  const l = new Map(faits.map((f) => [f.id, f]))
  try {
    return typer(a, l) === typer(b, l)
  } catch (e) {
    if (e instanceof Incompatible) return false
    throw e
  }
}

export function mutants(r: Regle, faits: Fait[]): { quoi: string; regle: Regle }[] {
  return [
    ...(r.calcul
      ? calculs(r.calcul)
          .filter((t) => memeUnite(t, r.calcul as Terme, faits))
          .map((calcul) => ({
            quoi: 'chaque opération de son calcul',
            regle: { ...r, calcul },
          }))
      : []),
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
