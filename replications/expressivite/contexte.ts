/**
 * Dérive les entrées de `contexte.json` de la trace brute lue dans LEGI (`contexte-trace.json` :
 * identifiant de l'article et intitulés entiers de ses divisions). Un niveau dont le numéro ne se lit
 * pas en entier (« Section 1-1 ») est retiré et le chemin déclaré incomplet : jamais tronqué.
 *
 *   bun replications/expressivite/contexte.ts            # ajoute les entrées manquantes
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Contexte, VersionSituee } from '../../packages/noyau/norme/question.ts'

export interface Trace {
  id: string
  code: string
  num: string
  date_debut: string
  date_fin: string
  titres: string[]
}

const CODES: Record<string, string> = {
  'Code de la sécurité sociale': 'CSS',
  "Code de l'action sociale et des familles": 'CASF',
  "Code de la construction et de l'habitation": 'CCH',
  'Code monétaire et financier': 'CMF',
  'Code général des impôts': 'CGI',
}
const NIVEAUX = ['livre', 'titre', 'chapitre', 'section', 'sous-section', 'paragraphe']
const MOT = /^(livre|titre|chapitre|section|sous-section|paragraphe)\b/i
// La fin refuse « 1-1 » et « 1.1 » : un numéro composé ne se réduit pas à son début.
const DIVISION =
  /^(Livre|Titre|Chapitre|Section|Sous-section|Paragraphe)\s+(premier|première|préliminaire|Ier|1er|[IVXLC]+|\d+)(?:er)?(\s+(?:bis|ter|quater))?(?=\s*(?::|$|\.(?!\d)|-(?!\s*\d)))/i
const ROMAINS: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 }

const rang = (division: string): string => {
  const [, numero = '', ...suffixe] = division.split(' ')
  const chiffres = [...numero].map((c) => ROMAINS[c] ?? 0)
  const valeur = /^\d+$/.test(numero)
    ? Number(numero)
    : chiffres.reduce((s, v, i) => s + (v < (chiffres[i + 1] ?? 0) ? -v : v), 0)
  return `${valeur} ${suffixe.join(' ')}`
}

export function situerTitres(trace: Trace): { code: string; version: VersionSituee } {
  const code = CODES[trace.code]
  if (!code) throw new Error(`code inconnu : ${trace.code}`)
  let partie: VersionSituee['partie'] | null = null
  let complet = true
  const chemin = new Map<string, string>()
  const inconnus = new Set<string>()
  for (const brut of trace.titres) {
    const titre = brut.replace(/\s+/g, ' ').trim()
    if (/^Partie (législative|réglementaire)/i.test(titre)) {
      partie = /législative/i.test(titre) ? 'legislative' : 'reglementaire'
      continue
    }
    const m = DIVISION.exec(titre)
    const [, mot = '', numero = '', suffixe = ''] = m ?? []
    if (!m || numero.toLowerCase() === 'préliminaire') {
      complet = false
      const illisible = MOT.exec(titre)?.[1]
      if (illisible) inconnus.add(illisible.toLowerCase())
      continue
    }
    const niveau = mot.toLowerCase()
    const premier = /^(premier|première|ier|1er)$/i.test(numero)
    const n = premier ? (niveau === 'livre' || niveau === 'titre' ? 'I' : '1') : numero
    const division = `${niveau} ${n}${suffixe.trim() ? ` ${suffixe.trim().toLowerCase()}` : ''}`
    // LEGI donne les intitulés successifs d'une division : le dernier est celui en vigueur.
    const avant = chemin.get(niveau)
    // Deux numéros pour un même niveau, sans date ici : le niveau est inconnu.
    if (avant && rang(avant) !== rang(division)) inconnus.add(niveau)
    chemin.set(niveau, division)
  }
  for (const niveau of inconnus) {
    chemin.delete(niveau)
    complet = false
  }
  const niveaux = [...chemin.keys()].map((n) => NIVEAUX.indexOf(n))
  if (niveaux.some((n, i) => i > 0 && n <= (niveaux[i - 1] as number)))
    throw new Error(`divisions en désordre : ${trace.code} ${trace.num}`)
  return {
    code,
    version: {
      partie,
      chemin: [...chemin.values()],
      date_debut: trace.date_debut,
      date_fin: trace.date_fin === '2999-01-01' ? null : trace.date_fin,
      complet,
    } as VersionSituee,
  }
}

/** Entrées écrites avant la trace (commit c1645980) : les seules admises sans ligne de trace. */
export const HORS_TRACE = [
  'CSS R243-60 2023-04-14',
  'CSS L243-5 2026-07-01',
  'CSS L243-6-1 2024-01-01',
  'CSS L243-7 2023-12-28',
  'CSS L244-1 2015-01-01',
  'CSS L311-3 2025-02-28',
]

/** Les écarts entre le contexte publié et la trace, dans les deux sens. Vide : ils se correspondent. */
export function controlerContexte(contexte: Contexte, trace: Trace[]): string[] {
  const ecarts: string[] = []
  const derivees = new Map<string, string>()
  for (const ligne of trace) {
    const { code, version } = situerTitres(ligne)
    const cle = `${code} ${ligne.num} ${version.date_debut}`
    if (derivees.has(cle)) ecarts.push(`deux lignes de trace : ${cle}`)
    derivees.set(cle, JSON.stringify(version))
  }
  const publiees = new Set<string>()
  for (const [code, articles] of Object.entries(contexte.articles))
    for (const [num, versions] of Object.entries(articles))
      for (const version of versions) {
        const cle = `${code} ${num} ${version.date_debut}`
        if (publiees.has(cle)) ecarts.push(`deux entrées : ${cle}`)
        publiees.add(cle)
        const attendue = derivees.get(cle)
        if (attendue === undefined) {
          if (!HORS_TRACE.includes(cle)) ecarts.push(`entrée sans trace : ${cle}`)
        } else if (JSON.stringify(version) !== attendue) ecarts.push(`entrée différente : ${cle}`)
      }
  for (const cle of [...derivees.keys(), ...HORS_TRACE])
    if (!publiees.has(cle)) ecarts.push(`entrée absente : ${cle}`)
  return ecarts
}

export const lireTrace = (): Trace[] =>
  JSON.parse(readFileSync(join(import.meta.dir, 'contexte-trace.json'), 'utf8'))

if (import.meta.main) {
  const chemin = join(import.meta.dir, '../../packages/noyau/norme/contexte.json')
  const contexte: Contexte = JSON.parse(readFileSync(chemin, 'utf8'))
  let ajouts = 0
  for (const trace of lireTrace()) {
    const { code, version } = situerTitres(trace)
    contexte.articles[code] ??= {}
    const articles = contexte.articles[code]
    articles[trace.num] ??= []
    const liste = articles[trace.num] as VersionSituee[]
    if (liste.some((v) => v.date_debut === version.date_debut)) continue
    liste.push(version)
    liste.sort((a, b) => a.date_debut.localeCompare(b.date_debut))
    ajouts++
  }
  writeFileSync(chemin, `${JSON.stringify(contexte, null, 2)}\n`)
  console.log(`ajoutés ${ajouts}`)
}
