#!/usr/bin/env bun
/**
 * Compare chaque traduction tirée au XML LEGI de la DILA et écrit `audit.csv`, une ligne par article.
 *
 *   bun replications/audit-traductions/comparer.ts --telecharger      # les 53 archives de inventaire-legi.json
 *   bun replications/audit-traductions/comparer.ts --source <dossier> # les mêmes, déjà téléchargées
 *   … --corpus                                                        # en plus, compare toute la population
 *   … --exploratoire --sortie <dossier>                               # source partielle, plus récente, ou absente
 *
 * Le bilan publié n'est écrit que si les archives de l'inventaire sont toutes là, avec leur empreinte. Une exploration
 * écrit ailleurs.
 *
 * Verdicts :
 * - « écart » : le texte, le numéro ou la date de début de la traduction diffèrent de LEGI ;
 * - « texte conforme » : texte, numéro et date de début identiques. Ce verdict ne dit rien du code Catala ;
 * - « début non établi » : texte et numéro identiques, mais aucune assertion lue sur `date_d_application` ne donne la
 *   date de début de cet article ;
 * - « abstention » : la source manque ou ne permet pas de conclure. Une copie du texte conservée dans le dépôt ne
 *   remplace jamais LEGI.
 *
 * Les traductions sont lues au commit du tirage. Sortie 0 si la source a été lue, 2 si elle est inaccessible ou refusée.
 */
import { writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { normalizeLegalText, sha256Hex } from '../../packages/core/src/legi.ts'
import { bornesDe } from './bornes.ts'
import { constantesAbsentes } from './constantes.ts'
import { csv } from './csv.ts'
import { lire } from './lecture.ts'
import {
  type DocumentsLegi,
  documentUnique,
  inventaireFige,
  lireSource,
  ordonner,
  type SourceLegi,
} from './legi.ts'
import { arbreAu, deserialiser, lirePopulation, lireTirage, titres, type Unite } from './tirer.ts'

export type Verdict = 'écart' | 'texte conforme' | 'début non établi' | 'abstention'
export const INACCESSIBLE = 'source LEGI inaccessible'

export interface LigneAudit {
  verdict: Verdict
  motif: string
  sha256_traduction: string
  sha256_legi: string
  ecart_traduction: string
  ecart_legi: string
  debut_traduction: string
  debut_legi: string
  /** Premier jour refusé par le code (fin exclue). */
  fin_traduction: string
  fin_legi: string
  etat_legi: string
  /** Candidats à lire, sans effet sur le verdict : constante absente du texte LEGI, fin de version absente ou différente. */
  a_lire: string
  provenance_legi: string
}

/** Premier passage où deux textes normalisés diffèrent, avec un peu de contexte. */
export function premierEcart(a: string, b: string): { a: string; b: string; position: number } | null {
  if (a === b) return null
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  const extrait = (s: string) =>
    i >= s.length ? `${s.slice(Math.max(0, i - 40), i)}[fin du texte]` : s.slice(Math.max(0, i - 40), i + 60)
  return { a: extrait(a), b: extrait(b), position: i }
}

const numero = (s: string) =>
  s
    .replace(/^Article\s+/i, '')
    .toLowerCase()
    .replace(/[\s.*]/g, '')

/** Fin exclue du code face à celle de LEGI (`2999-01-01` : sans fin). Les deux dates doivent être les mêmes. */
export function ecartDeFin(code: string, legi: string, reserve = ''): string[] {
  const datee = legi < '2999'
  if (code === legi || (!code && !datee)) return []
  if (!datee) return [`fin de version ${code} assertée, sans fin dans LEGI`]
  const suite = reserve ? ` (${reserve})` : ''
  return [
    code
      ? `fin de version ${legi} dans LEGI, ${code} dans le code`
      : `fin de version ${legi} non assertée${suite}`,
  ]
}

export function comparer(unite: Unite, source: string, documents: DocumentsLegi | null): LigneAudit {
  const t = lire(source)
  const cite = t.textes.find((x) => x.legiarti === unite.legiarti)
  const texte = normalizeLegalText(cite?.texte ?? '')
  const { debut, fin, reserve } = bornesDe(t, unite.legiarti)
  const base: LigneAudit = {
    verdict: 'abstention',
    motif: '',
    sha256_traduction: texte ? sha256Hex(texte) : '',
    sha256_legi: '',
    ecart_traduction: '',
    ecart_legi: '',
    debut_traduction: debut,
    debut_legi: '',
    fin_traduction: fin,
    fin_legi: '',
    etat_legi: '',
    a_lire: '',
    provenance_legi: '',
  }
  if (!documents) return { ...base, motif: INACCESSIBLE }
  if (!cite || !texte) return { ...base, motif: 'texte de l’article introuvable dans la traduction' }
  const { article: legi, divergences } = documentUnique(documents, unite.legiarti)
  if (divergences.length)
    return {
      ...base,
      motif: `LEGI donne deux documents différents pour cet identifiant (${divergences.join(', ')})`,
    }
  if (!legi) return { ...base, motif: 'article absent des archives LEGI lues' }

  const ligne: LigneAudit = {
    ...base,
    sha256_legi: sha256Hex(legi.texte),
    debut_legi: legi.debut,
    fin_legi: legi.fin,
    etat_legi: legi.etat,
    a_lire: [
      ...constantesAbsentes(t.regles, legi.texte).map((c) => `ligne ${c.ligne} : ${c.valeur}`),
      ...ecartDeFin(fin, legi.fin, reserve),
    ].join(' ; '),
    provenance_legi: legi.provenance,
  }
  if (!legi.texte) return { ...ligne, motif: 'texte LEGI vide' }
  // Une phrase « Interface … » sépare le texte cité de la prose. Elle manque aux plus anciennes traductions et aux
  // modules de plusieurs articles : le texte LEGI entier doit alors ouvrir le passage.
  const separe = t.textes.length === 1 && t.interfaces.length > 0
  const conforme = separe ? texte === legi.texte : texte.startsWith(legi.texte)
  const ecart = conforme ? null : premierEcart(texte, legi.texte)
  const motifs = [
    ecart && `texte différent au caractère ${ecart.position}`,
    numero(cite.article) !== numero(legi.num) && `numéro ${cite.article} contre ${legi.num} dans LEGI`,
    debut && debut !== legi.debut && 'date de début différente',
  ].filter((m): m is string => Boolean(m))
  const nonEtabli = debut ? '' : reserve || 'aucune assertion de début pour cet article'
  return {
    ...ligne,
    verdict: motifs.length ? 'écart' : nonEtabli ? 'début non établi' : 'texte conforme',
    motif: motifs.join(' ; ') || nonEtabli,
    ecart_traduction: ecart?.a ?? '',
    ecart_legi: ecart?.b ?? '',
  }
}

/** Télécharge les archives nommées, ou le dernier stock et ses incréments, dans le cache de l'ingestion. */
async function telecharger(voulues?: string[]): Promise<string[]> {
  const { listArchives, openArchive } = await import('../../packages/ingest/src/archive.ts')
  const catalogue = await listArchives()
  const noms = new Map(catalogue.map((a) => [a.name, a]))
  const chemins: string[] = []
  for (const nom of voulues ?? ordonner([...noms.keys()])) {
    const archive = noms.get(nom)
    if (!archive) throw new Error(`${nom} n’est plus au catalogue de la DILA`)
    console.log(`Archive ${nom}`)
    chemins.push((await openArchive(archive)).path)
  }
  if (!chemins.length) throw new Error('catalogue DILA vide')
  return chemins
}

/** Le bilan publié reste dans ce dossier ; une exploration doit nommer un autre dossier. */
export function dossierDeSortie(exploratoire: boolean, sortie?: string): string {
  const publie = resolve(import.meta.dir)
  if (!exploratoire) return sortie ? resolve(sortie) : publie
  if (!sortie || resolve(sortie) === publie)
    throw new Error('--exploratoire demande --sortie <dossier>, hors du dossier du bilan publié')
  return resolve(sortie)
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      source: { type: 'string' },
      telecharger: { type: 'boolean' },
      corpus: { type: 'boolean' },
      exploratoire: { type: 'boolean' },
      sortie: { type: 'string' },
    },
  })
  const sortie = dossierDeSortie(values.exploratoire ?? false, values.sortie)
  const inventaire = values.exploratoire ? undefined : inventaireFige()
  const tirage = lireTirage()
  const population = values.corpus ? deserialiser(lirePopulation()) : []
  let source: SourceLegi | null = null
  try {
    const chemin =
      values.source ??
      (values.telecharger
        ? dirname((await telecharger(inventaire?.archives.map((a) => a.nom)))[0] ?? '')
        : null)
    const ids = [...tirage.tires, ...population].map((u) => u.legiarti)
    if (chemin) source = await lireSource(chemin, ids, inventaire)
  } catch (erreur) {
    // Une lecture interrompue ne sert à aucune comparaison.
    console.error(`${INACCESSIBLE} (${erreur instanceof Error ? erreur.message : erreur})`)
  }
  if (!source && !values.exploratoire) {
    console.error(
      'Bilan publié inchangé : il demande les archives de inventaire-legi.json (--source, --telecharger).',
    )
    process.exit(2)
  }
  const sources = await arbreAu(tirage.commit, 'corpus/**/*.catala_fr')
  const auditer = (u: Unite) => {
    const contenu = sources.get(u.fichier) ?? ''
    const { legiarti, fichier } = u
    const article = titres(contenu).find((t) => t.legiarti === legiarti)?.article ?? ''
    return { legiarti, article, fichier, ...comparer(u, contenu, source?.documents ?? null) }
  }
  type Ligne = Record<string, string>
  const ecrire = (chemin: string, lignes: Ligne[]) =>
    writeFileSync(
      chemin,
      csv(
        Object.keys(lignes[0] ?? {}),
        lignes.map((l) => Object.values(l)),
      ),
    )
  const compter = (titre: string, lignes: { verdict: Verdict }[]) => {
    const comptes = [...Map.groupBy(lignes, (l) => l.verdict)].map(([v, l]) => `${v} : ${l.length}`)
    console.log(`${titre}, ${comptes.join(', ')}`)
  }

  const lignes = tirage.tires.map((u) => {
    if (sha256Hex(sources.get(u.fichier) ?? '') !== u.sha256)
      throw new Error(`${u.fichier} : empreinte différente du tirage`)
    return { rang: String(u.rang), ...auditer(u) }
  })
  ecrire(join(sortie, 'audit.csv'), lignes)
  for (const l of source?.lectures ?? []) console.log(l)
  compter('Tirage', lignes)
  if (source && values.corpus) {
    // Seuls les articles à regarder sont publiés : les autres sont dans le compte.
    const toutes = population.map(auditer)
    const aRegarder = toutes.filter(
      (l) => l.verdict !== 'texte conforme' || l.a_lire.includes('fin de version'),
    )
    ecrire(join(sortie, 'corpus-a-regarder.csv'), aRegarder)
    compter('Corpus entier', toutes)
  }
  process.exitCode = source ? 0 : 2
}
