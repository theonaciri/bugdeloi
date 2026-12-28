#!/usr/bin/env bun
/**
 * Écrit `audit.csv` : pour chaque article tiré, le texte et les dates de la traduction face à LEGI, puis le verdict.
 *
 *   bun replications/audit-traductions-2/comparer.ts --base <legi.db>
 *
 * `<legi.db>` est une base SQLite construite depuis les archives LEGI de la DILA (stock du 08/11/2026 et incréments
 * jusqu'au 26/12/2026), table `a(id, num, etat, debut, fin, texte, src)`, ouverte en lecture seule. Elle n'est pas publiée.
 *
 * Verdicts : « défaut » et « abstention » viennent de la lecture (`lecture.json`) ; les autres articles sont « conforme »,
 * c'est-à-dire sans défaut relevé, si leur texte et leur date de début sont ceux de LEGI.
 *
 * Les essais rejoués viennent de `rejeu.json`, écrit par `rejouer.sh`. Sans relevé du même fichier, le programme s'arrête : compter
 * les essais d'une source ne dit pas qu'ils ont été exécutés.
 */
import { Database } from 'bun:sqlite'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { normalizeLegalText, sha256Hex } from '../../packages/core/src/legi.ts'
import { bornesDe } from '../audit-traductions/bornes.ts'
import { constantesAbsentes } from '../audit-traductions/constantes.ts'
import { csv } from '../audit-traductions/csv.ts'
import { lire } from '../audit-traductions/lecture.ts'
import { arbreAu } from '../audit-traductions/tirer.ts'
import { essaisAttestes, lireRejeu } from './relever.ts'
import { lireTirage } from './tirer.ts'

export interface Lecture {
  rang: number
  verdict: 'défaut' | 'abstention'
  correction: string
  motif: string
}
export const lectures = (): Record<string, Lecture> =>
  JSON.parse(readFileSync(join(import.meta.dir, 'lecture.json'), 'utf8'))

interface Article {
  num: string
  etat: string
  debut: string
  fin: string
  texte: string
  src: string
}

const { values } = parseArgs({ options: { base: { type: 'string' } } })
if (import.meta.main) {
  if (!values.base) throw new Error('--base <legi.db> est nécessaire')
  const base = new Database(values.base, { readonly: true })
  const requete = base.query<Article, [string]>(
    'select num, etat, debut, fin, texte, src from a where id = ?',
  )
  const tirage = lireTirage()
  const sources = await arbreAu(tirage.lu, 'corpus/**/*.catala_fr')
  const lecture = lectures()
  const rejeu = lireRejeu()
  const lignes = tirage.tires.map((u) => {
    const source = sources.get(u.fichier) ?? ''
    if (sha256Hex(source) !== u.sha256) throw new Error(`${u.fichier} : empreinte différente du tirage`)
    const legi = requete.get(u.legiarti)
    if (!legi) throw new Error(`${u.legiarti} absent de la base`)
    const t = lire(source)
    const texteLegi = normalizeLegalText(legi.texte)
    const texte = normalizeLegalText(t.textes.find((x) => x.legiarti === u.legiarti)?.texte ?? '')
    const identique = texte === texteLegi || (!t.interfaces.length && texte.startsWith(texteLegi))
    const { debut, fin } = bornesDe(t, u.legiarti)
    const essais = essaisAttestes(rejeu, tirage.lu, u.fichier, source)
    const absentes = constantesAbsentes(t.regles, texteLegi).map((c) => `${c.valeur} (ligne ${c.ligne})`)
    const lu = lecture[u.legiarti]
    if (lu && lu.rang !== u.rang) throw new Error(`${u.legiarti} : rang différent dans lecture.json`)
    if (!lu && !identique) throw new Error(`${u.legiarti} : preuve incomplète`)
    const regles = t.regles.filter((l) => l.code.trim())
    const reserve = debut === legi.debut ? '' : ' ; début établi à la lecture, sur une autre variable'
    const preuve = `texte et dates comparés à LEGI ; ${essais} essai(s) exécuté(s) et réussi(s), selon rejeu.json ; aucun défaut relevé à la lecture des lignes ${regles[0]?.n}-${regles.at(-1)?.n}, déclaration du lecteur${reserve}`
    return [
      String(u.rang),
      u.legiarti,
      u.article,
      u.fichier,
      lu?.verdict ?? 'conforme',
      lu?.motif ?? preuve,
      lu?.correction ?? '',
      sha256Hex(texteLegi),
      identique ? 'oui' : 'non',
      debut,
      legi.debut,
      fin,
      legi.fin,
      legi.etat,
      String(essais),
      absentes.join(' ; '),
      legi.src,
    ]
  })
  writeFileSync(
    join(import.meta.dir, 'audit.csv'),
    csv(
      'rang,legiarti,article,fichier,verdict,preuve_ou_motif,correction,sha256_legi,texte_identique,debut_traduction,debut_legi,fin_traduction,fin_legi,etat_legi,essais_rejoues,constantes_hors_texte,archive_legi'.split(
        ',',
      ),
      lignes,
    ),
  )
  for (const [v, l] of Map.groupBy(lignes, (l) => l[4])) console.log(`${v} : ${l.length}`)
  console.log(`essais : ${lignes.reduce((n, l) => n + Number(l[14]), 0)}`)
}
