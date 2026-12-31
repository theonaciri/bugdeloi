/**
 * Campagne de mutation des programmes Catala du moteur socio-fiscal : chaque constante des règles est changée,
 * une à la fois, et l'on regarde si la comparaison avec le moteur TypeScript ou les essais Catala le voient.
 * Un mutant qui survit désigne une constante qu'aucun cas n'éprouve.
 *
 *   bun replications/sociofiscal-mutation/mutation.ts [--parallele 4]
 *
 * Demande l'image `localhost/bugdeloi-catala:1.3.2`. Écrit resultats.json à côté de ce fichier.
 */
import { chmodSync, cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { calculerAvecCatala, lancerClerkTest } from '../../packages/sociofiscal/src/catala.ts'
import { calculerSituation } from '../../packages/sociofiscal/src/engine.ts'
import { foyersRefuses, situations } from '../../packages/sociofiscal/src/foyers-essai.ts'

const SOURCES = join(import.meta.dir, '../../packages/sociofiscal/catala')

export interface Mutant {
  fichier: string
  ligne: number
  colonne: number
  avant: string
  apres: string
}

/** Montants (`61€`), taux (`30%`) et nombres ; pas les références d'articles, dates ni noms. */
const CONSTANTE = /(?<![\p{L}\p{N}_.|-])(\d+(?:[  ]\d{3})*(?:,\d+)?)([€%])?(?![\p{L}\p{N}_|-])/gu

/** Le plus petit changement visible : le dernier chiffre écrit est augmenté de 1. */
export function augmenter(nombre: string): string {
  const brut = nombre.replace(/[  ]/g, '')
  const decimales = brut.split(',')[1]?.length ?? 0
  const valeur = Number(brut.replace(',', '.'))
  return (valeur + 10 ** -decimales).toFixed(decimales).replace('.', ',')
}

/** Constantes des blocs Catala des règles ; les essais (après « ## Essais ») et les commentaires sont exclus. */
export function mutants(fichier: string, texte: string): Mutant[] {
  const trouves: Mutant[] = []
  let code = false
  for (const [i, brute] of texte.split('\n').entries()) {
    if (brute.startsWith('## Essais')) break
    if (brute.startsWith('```')) {
      code = brute.startsWith('```catala')
      continue
    }
    if (!code) continue
    const ligne = brute.split('#')[0] as string
    for (const m of ligne.matchAll(CONSTANTE)) {
      const [avant, nombre = '', unite = ''] = m
      // Zéro sert de plancher et de neutre : le changer n'éprouve pas une constante du texte.
      if (/^0(,0+)?$/.test(nombre)) continue
      trouves.push({ fichier, ligne: i + 1, colonne: m.index, avant, apres: augmenter(nombre) + unite })
    }
  }
  return trouves
}

function appliquer(texte: string, m: Mutant): string {
  const lignes = texte.split('\n')
  const l = lignes[m.ligne - 1] as string
  lignes[m.ligne - 1] = l.slice(0, m.colonne) + m.apres + l.slice(m.colonne + m.avant.length)
  return lignes.join('\n')
}

export type Sort =
  'vu par la comparaison' | 'vu par les essais seuls' | 'vu par les refus' | 'arrête Catala' | 'survivant'

if (import.meta.main) {
  const parallele = Number(process.argv[process.argv.indexOf('--parallele') + 1]) || 4
  const cas = situations()
  const attendus = cas.map((s) => calculerSituation(s))
  const fichiers = readdirSync(SOURCES).filter((f) => f.endsWith('.catala_fr'))
  const tous = fichiers.flatMap((f) => mutants(f, readFileSync(join(SOURCES, f), 'utf8')))

  const memes = async (sources: string) => {
    const catala = await calculerAvecCatala(cas, sources)
    return catala.every((r, i) =>
      (Object.keys(r) as (keyof typeof r)[]).every((cle) => attendus[i]?.[cle] === r[cle]),
    )
  }
  const copier = () => {
    const dossier = mkdtempSync(join(tmpdir(), 'mutant-'))
    cpSync(SOURCES, dossier, { recursive: true })
    // Le conteneur lit la copie sous un autre compte.
    chmodSync(dossier, 0o755)
    return dossier
  }
  // Sans ce témoin, un moteur déjà en écart, ou une copie illisible, fausserait chaque verdict.
  const temoin = copier()
  if (!(await memes(temoin))) throw new Error('Le moteur et Catala diffèrent déjà sans mutation.')
  rmSync(temoin, { recursive: true, force: true })

  async function juger(m: Mutant): Promise<Sort> {
    const dossier = copier()
    try {
      const chemin = join(dossier, m.fichier)
      writeFileSync(chemin, appliquer(readFileSync(chemin, 'utf8'), m))
      let vu: boolean
      try {
        vu = !(await memes(dossier))
      } catch {
        // Changer un nombre garde les types : Catala ne s'arrête qu'en exécutant, ce qui fait échouer l'essai.
        return 'arrête Catala'
      }
      if (vu) return 'vu par la comparaison'
      for (const invalide of foyersRefuses()) {
        const accepte = await calculerAvecCatala([invalide], dossier).then(
          () => true,
          () => false,
        )
        if (accepte) return 'vu par les refus'
      }
      const essais = await lancerClerkTest(dossier).catch(() => undefined)
      return essais && essais.echecs === 0 ? 'survivant' : 'vu par les essais seuls'
    } finally {
      rmSync(dossier, { recursive: true, force: true })
    }
  }

  const resultats: (Mutant & { sort: Sort })[] = []
  let suivant = 0
  await Promise.all(
    Array.from({ length: parallele }, async () => {
      while (suivant < tous.length) {
        const m = tous[suivant++] as Mutant
        resultats.push({ ...m, sort: await juger(m) })
        if (resultats.length % 20 === 0) console.error(`${resultats.length}/${tous.length}`)
      }
    }),
  )
  resultats.sort((a, b) => a.fichier.localeCompare(b.fichier) || a.ligne - b.ligne || a.colonne - b.colonne)
  const bilan: Record<string, number> = { mutants: resultats.length, foyers: cas.length }
  for (const r of resultats) bilan[r.sort] = (bilan[r.sort] ?? 0) + 1
  writeFileSync(join(import.meta.dir, 'resultats.json'), `${JSON.stringify({ bilan, resultats }, null, 2)}\n`)
  console.log(bilan)
}
