#!/usr/bin/env bun
/**
 * Meilleur résultat encore possible, calculé depuis le seul manifeste. Un effet divergent ne pourra jamais être complet (PROTOCOLE.md) : même deux
 * encodages parfaits ne dépassent pas la part des effets confirmés par les deux lectures. Un critère dont ce plafond est sous le seuil est déjà manqué.
 *
 *   bun replications/expressivite/plafond.ts            écrit plafond.json
 *   bun replications/expressivite/plafond.ts --verifier  vérifie qu'il se refait à l'identique
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ecrire, empreinte, enregistrer, ICI, type Lot, lireJson, rejeterSi } from './commun.ts'
import type { Engagements, Manifeste, Politique } from './rapprocher.ts'

export interface Critere {
  critere: string
  seuil: number
  effets: number
  confirmes: number
  /** Pourcentage arrondi vers le bas au dixième : un plafond ne se flatte pas. */
  plafond: number
  atteignable: boolean
}

export function plafonner(
  { effets }: Pick<Manifeste, 'effets'>,
  politique: Pick<Politique, 'seuils' | 'categories' | 'capacites' | 'structurants'>,
  lot: Pick<Lot, 'articles'>,
): { atteignable: boolean; criteres: Critere[] } {
  const juger = (critere: string, seuil: number, retenus: Manifeste['effets']): Critere => {
    const confirmes = retenus.filter((e) => !e.divergence).length
    const total = retenus.length
    return {
      critere,
      seuil,
      effets: total,
      confirmes,
      plafond: total ? Math.floor((1000 * confirmes) / total) / 10 : 0,
      atteignable: total > 0 && 100 * confirmes >= seuil * total,
    }
  }
  const connus = effets.filter((e) => e.volet === 'connu')
  const nom = (id: string) => {
    const a = lot.articles.find((x) => x.legiarti === id)
    return a && `${a.code}-${a.num}`
  }
  const criteres = [
    juger('articles connus', politique.seuils.ensemble, connus),
    ...politique.categories
      .map((c) => ({ c, retenus: connus.filter((e) => e.categories.includes(c)) }))
      .filter((x) => x.retenus.length)
      .map((x) => juger(`catégorie ${x.c}`, politique.seuils.categorie, x.retenus)),
    ...politique.structurants.map((s) =>
      juger(
        `structurant ${s.article}`,
        100,
        effets.filter((e) => nom(e.legiarti) === s.article),
      ),
    ),
    juger(
      'volet fiscal',
      politique.seuils.fiscal,
      effets.filter((e) => e.volet === 'fiscal'),
    ),
    // Une capacité demande un effet complet au moins : un seul effet confirmé la laisse possible.
    ...politique.capacites.map((c) => {
      const n = effets.filter((e) => e.capacites.includes(c) && !e.divergence).length
      return { critere: `capacité ${c}`, seuil: 1, effets: n, confirmes: n, plafond: n, atteignable: n > 0 }
    }),
  ]
  return { atteignable: criteres.every((c) => c.atteignable), criteres }
}

if (import.meta.main) {
  const ici = (f: string) => join(ICI, f)
  const manifeste = ici('manifeste.json')
  if (lireJson<Engagements>(ici('engagements.json')).manifeste !== empreinte(manifeste))
    rejeterSi(['manifeste.json n’est pas celui des engagements'])
  const p = {
    version: 1,
    manifeste_sha256: empreinte(manifeste),
    ...plafonner(
      lireJson<Manifeste>(manifeste),
      lireJson<Politique>(ici('politique.json')),
      lireJson<Lot>(ici('lot.json')),
    ),
  }
  if (process.argv.includes('--verifier')) {
    if (readFileSync(ici('plafond.json'), 'utf8') !== `${ecrire(p)}\n`)
      rejeterSi(['plafond.json ne se refait pas à l’identique'])
  } else enregistrer(ici('plafond.json'), p)
  console.table(p.criteres)
  console.log(
    p.atteignable ? 'Aucun critère déjà manqué.' : 'Mesure déjà manquée : arrêt avant les encodages.',
  )
}
