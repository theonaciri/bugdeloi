/** Contrôles de la référence de conservation, sans effet à l'import. */
import { sha256Hex } from '../../packages/core/src/legi.ts'
import type { Certificat } from '../../packages/noyau/src/certificat.ts'
import type { Formule } from '../../packages/noyau/src/formule.ts'
import { type Obligation, obligations } from '../../packages/noyau/src/preuves.ts'
import { programmer } from '../../packages/noyau/src/semantique.ts'
import { prouver } from '../../packages/noyau/src/solveur.ts'

/** Mêmes altérations que l'essai du noyau : opérateur, borne décalée, membre oublié. */
export function alterations(f: Formule): Formule[] {
  if (f.f === 'cmp') {
    const autre = { '<': '<=', '<=': '<', '>': '>=', '>=': '>', '=': '<=' } as const
    return [{ ...f, op: autre[f.op] }]
  }
  if (f.f === 'non') return alterations(f.a).map((a) => ({ f: 'non', a }))
  if (f.f === 'var') return []
  return [
    ...f.l.map((_, i): Formule => ({ f: f.f, l: f.l.filter((__, k) => k !== i) })),
    ...f.l.flatMap((x, i) =>
      alterations(x).map((y): Formule => ({ f: f.f, l: f.l.map((z, k) => (k === i ? y : z)) })),
    ),
  ]
}
/** Prouve chaque obligation. Une seule qui ne tient pas arrête tout : une référence ne décrit que des garanties réelles. */
export async function tenir(liste: readonly Obligation[]) {
  const reponses = await prouver(liste)
  return liste.map((o, i) => {
    const r = reponses[i]
    if (!r?.tenue) throw new Error(`Obligation non tenue : ${o.id}, réponse ${r?.reponse ?? 'absente'}`)
    return { id: o.id, enonce: o.enonce, attendu: o.attendu, reponse: r.reponse, question: sha256Hex(o.smt) }
  })
}
/** Empreintes recalculées depuis le contenu. Celles qu'écrit le certificat ne servent qu'à être comparées. */
export function empreintes(c: Certificat, programme: string) {
  const recalculees = {
    representation: sha256Hex(JSON.stringify(c.representation)),
    obligations: sha256Hex(JSON.stringify(obligations(programmer(c.representation.primitives)))),
    programme: sha256Hex(programme),
  }
  for (const [nom, valeur] of Object.entries(recalculees))
    if (c.empreintes[nom as keyof typeof recalculees] !== valeur)
      throw new Error(`${c.article.legiarti} : ${nom} différent de son empreinte`)
  return recalculees
}
