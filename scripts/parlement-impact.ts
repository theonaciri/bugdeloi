#!/usr/bin/env bun
/**
 * Prototype d'impact d'une modification de loi sur le graphe des renvois (veille parlementaire, lot 1).
 *
 * Entrées : une cible (`--code CGI --article 197` ou `--legiarti LEGIARTI…`) et une opération
 * (`--action modifier|abroger`, ou `--supprimer-subdivision "I"`).
 *
 * Sorties :
 * - les articles **en vigueur** qui citent la cible (lien `CITATION` de sens `source` dans `legal_link`),
 *   à un saut, et à deux sauts avec `--profondeur 2` (liens seuls, sans lecture de texte) ;
 * - pour les citants directs, les renvois qui casseraient si l'opération était appliquée, lus dans le
 *   texte du citant par un parseur propre (`renvoisVers`).
 *
 * Périmètre : aucun calcul Catala, et le texte de l'amendement n'est pas lu. L'opération et la cible
 * sont les seules entrées. Chaque renvoi cassé est un **candidat mécanique**, pas une qualification.
 *
 * Usage :
 *   bun scripts/parlement-impact.ts --code CGI --article 197 --action abroger
 *   bun scripts/parlement-impact.ts --code CGI --article 197 --supprimer-subdivision "I" --json
 *
 * Lecture seule : la requête s'exécute dans une transaction `READ ONLY`.
 */
import { parseArgs } from 'node:util'
import { type SQL, sql } from '../packages/db/node_modules/drizzle-orm'
import { articleInForce, createDb, type Db, databaseUrl } from '../packages/db/src/index.ts'
import { normalizeNum } from '../packages/sweep/src/citations.ts'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Operation =
  | { type: 'modifier' }
  | { type: 'abroger' }
  | { type: 'supprimer_subdivision'; subdivision: string }

export type Renvoi = {
  /** Chemin de la subdivision citée, de la plus externe à la plus interne (« I », « 4 », « a »). Vide si l'article entier. */
  chemin: string[]
  extrait: string
  /** Renvoi à une rédaction antérieure ou à une disposition transitoire : indice temporel, pas un renvoi vivant. */
  historique: boolean
}

export type Verdict = 'casse' | 'historique' | 'lien_sans_renvoi_lisible' | 'non_touche' | 'a_relire'

export type Citant = {
  id: string
  code: string
  num: string
  article_key: string
  date_debut: string | null
  /** Nombre de liens `CITATION` (sens `source`) de ce citant vers la cible. */
  liens: number
  verdict: Verdict
  renvois: Renvoi[]
}

export type Resultat = {
  /** Date de projection du code (`legi_state.as_of`) à laquelle « en vigueur » est évalué. */
  projection: string | null
  cible: { legiarti: string; code: string; num: string; article_key: string; en_vigueur: boolean }
  operation: Operation
  profondeur: 1 | 2
  directs: { total: number; par_verdict: Record<Verdict, number>; citants: Citant[] }
  /** Citants des citants directs, hors cible et hors citants directs. Liens seuls : aucun verdict. */
  indirects: { total: number; citants: Array<{ id: string; code: string; num: string }> } | null
  limites: string[]
}

export type Demande = { type: 'legiarti'; id: string } | { type: 'article'; code: string; num: string }

export class UsageError extends Error {}
export class CibleIntrouvable extends Error {}

// ---------------------------------------------------------------------------
// Lecture des subdivisions et des renvois (fonctions pures)
// ---------------------------------------------------------------------------

const SUFFIXES = 'bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies'
const SUF = `(?:\\s+(?:${SUFFIXES}))?`
const ORDINAUX = [
  'premier',
  'deuxième',
  'troisième',
  'quatrième',
  'cinquième',
  'sixième',
  'septième',
  'huitième',
  'neuvième',
  'dixième',
  'avant-dernier',
  'dernier',
  'second',
  '\\d+(?:er|e|ème)',
].join('|')
const LABEL = `(?:(?:${ORDINAUX})\\s+alinéa|alinéa\\s+\\d+|[IVXLCDM]+${SUF}|\\d+°${SUF}|\\d+${SUF}|[a-z]${SUF})`
/** Chaîne de subdivisions immédiatement suivie de « de l' » ou « du », en fin de phrase. */
const CHAINE_AVANT_ARTICLE = new RegExp(
  `(?<![\\p{L}\\d'’])(${LABEL}(?:\\s+(?:du|de)\\s+${LABEL})*)\\s+(?:du|de\\s+la|de\\s+l['’]|de)\\s*$`,
  'u',
)
const BORNES_DE_PHRASE = ['.', ';', ':', '«', '»', '"', '(', ')']
const HISTORIQUE =
  /rédaction (?:antérieure|précédente|initiale)|dans sa version (?:antérieure|précédente|initiale|applicable avant|en vigueur avant)|en vigueur avant|dispositions? transitoires?/iu
const DEBUT_DESIGNATION = /^,?\s*(?:du\s+|des\s+|de\s+la\s+|de\s+l['’]\s*|de\s+)/u
const PRESENT_CODE = /^,?\s*(?:du\s+|de\s+la\s+|de\s+l['’]\s*|de\s+)présent\s+code\b/iu
const NOMS_DE_CODE: Record<string, RegExp> = {
  CGI: /^(?:code général des impôts|CGI)\b/iu,
  CSS: /^(?:code de la sécurité sociale|CSS)\b/iu,
  CCH: /^(?:code de la construction et de l['’]habitation|CCH)\b/iu,
}
const RANG_ORDINAL: Record<string, number> = {
  premier: 1,
  deuxième: 2,
  second: 2,
  troisième: 3,
  quatrième: 4,
  cinquième: 5,
  sixième: 6,
  septième: 7,
  huitième: 8,
  neuvième: 9,
  dixième: 10,
}

/** Forme canonique d'une subdivision : « alinéa N » pour tous les alinéas, espaces et point finals retirés. */
export function normaliserSubdivision(brut: string): string {
  const s = brut
    .trim()
    .replace(/\s+/gu, ' ')
    .replace(/\s+°/u, '°')
    .replace(/[.)]+$/u, '')
    .replace(
      /\s+(bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies)$/iu,
      (_correspondance, suffixe: string) => ` ${suffixe.toLowerCase()}`,
    )
  const ordinal = /^(\d+)(?:er|e|ème)\s+alinéa$/iu.exec(s)
  if (ordinal?.[1]) return `alinéa ${Number(ordinal[1])}`
  const mot = /^([\p{L}-]+)\s+alinéa$/iu.exec(s)?.[1]?.toLowerCase()
  const rang = mot ? RANG_ORDINAL[mot] : undefined
  if (rang) return `alinéa ${rang}`
  const numerote = /^alinéa\s+(\d+)$/iu.exec(s)
  if (numerote?.[1]) return `alinéa ${Number(numerote[1])}`
  return s
}

function echapper(texte: string): string {
  return texte.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

/** Vrai si la désignation qui suit le renvoi vise le code de la cible (et non une autre norme). */
function viseCodeCible(suite: string, codeCitant: string, codeCible: string): boolean {
  if (PRESENT_CODE.test(suite)) return codeCitant === codeCible
  if (DEBUT_DESIGNATION.test(suite)) {
    const reste = suite.replace(DEBUT_DESIGNATION, '')
    return NOMS_DE_CODE[codeCible]?.test(reste) ?? false
  }
  // Sans désignation, l'article renvoie au code du citant.
  return codeCitant === codeCible
}

/**
 * Renvois écrits vers l'article cible dans un texte, avec la subdivision citée quand elle existe.
 *
 * Reconnus : « article N » et « art. N », éventuellement précédé d'une chaîne de subdivisions
 * (« le 4 du I de l'article N », « au premier alinéa de l'article N »). Écartés : « N bis » ou « N A » (autre
 * article), les autres normes (« du code de la sécurité sociale », « de la loi »), et les listes
 * (« articles N et M ») dont seule la forme directe est lue.
 */
export function renvoisVers(
  texte: string,
  cible: { num: string; code: string },
  codeCitant: string,
): Renvoi[] {
  const forme = echapper(cible.num.trim()).replace(/\s+/gu, '\\s*')
  const motif = new RegExp(
    `(?<![\\p{L}\\d])(?:[Aa]rticles?|art\\.)\\s+${forme}(?![\\p{L}\\d]|-\\d)(?!\\s*(?:${SUFFIXES}|[A-Z](?!\\p{L})))`,
    'gu',
  )
  const renvois: Renvoi[] = []
  for (const occurrence of texte.matchAll(motif)) {
    const debut = occurrence.index
    const fin = debut + occurrence[0].length
    const avant = texte.slice(Math.max(0, debut - 240), debut)
    const coupure = Math.max(...BORNES_DE_PHRASE.map((borne) => avant.lastIndexOf(borne)))
    const phrase = avant.slice(coupure + 1)
    const apres = texte.slice(fin, fin + 200)
    const suite = apres.split(/[.;:«»"()]/u)[0] ?? ''
    if (!viseCodeCible(suite, codeCitant, cible.code)) continue
    const chaine = CHAINE_AVANT_ARTICLE.exec(phrase)?.[1]
    const chemin = chaine
      ? chaine
          .split(/\s+(?:du|de)\s+/u)
          .reverse()
          .map(normaliserSubdivision)
      : []
    renvois.push({
      chemin,
      extrait: texte
        .slice(Math.max(0, debut - 100), Math.min(texte.length, fin + 80))
        .replace(/\s+/gu, ' ')
        .trim(),
      historique: HISTORIQUE.test(`${phrase} ${suite}`),
    })
  }
  return renvois
}

/**
 * Verdict d'un citant direct selon l'opération. Un renvoi « historique » n'est jamais compté comme cassé.
 * Sans renvoi lisible dans le texte, le lien seul ne suffit pas (convention de `ref-morte-liens`).
 */
export function evaluerCitant(
  operation: Operation,
  renvois: Renvoi[],
): { verdict: Verdict; renvois: Renvoi[] } {
  if (operation.type === 'modifier') return { verdict: 'a_relire', renvois }
  if (renvois.length === 0) return { verdict: 'lien_sans_renvoi_lisible', renvois }
  const vivants = renvois.filter((renvoi) => !renvoi.historique)
  if (operation.type === 'abroger') {
    return { verdict: vivants.length > 0 ? 'casse' : 'historique', renvois }
  }
  const cible = normaliserSubdivision(operation.subdivision)
  const touches = vivants.filter((renvoi) => renvoi.chemin.includes(cible))
  if (touches.length > 0) return { verdict: 'casse', renvois: touches }
  return { verdict: vivants.length === 0 ? 'historique' : 'non_touche', renvois }
}

/** Clé de comparaison d'un numéro d'article : minuscules, espaces retirés (« 4 B » et « 4b » concordent). */
export function cleNumero(num: string): string {
  return normalizeNum(num).replace(/\s+/gu, '')
}

// ---------------------------------------------------------------------------
// Lecture du graphe (Postgres, lecture seule)
// ---------------------------------------------------------------------------

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

type LigneCitant = {
  id: string
  num: string | null
  article_key: string | null
  text_id: string
  code: string | null
  date_debut: string | null
  liens: number
  texte?: string | null
}

type Cible = { key: string; textId: string; cle: string }

const LIMITES = [
  'Lecture du seul graphe LEGI : seuls les liens `CITATION` de sens `source` sont lus. Une citation absente des liens n’apparaît pas.',
  'Un lien sans numéro lisible dans le texte du citant n’est pas compté comme renvoi cassé (convention de `ref-morte-liens`).',
  'Seule la forme « article N » est lue : dans « articles N et M », seul le numéro qui suit « article » est retenu.',
  'Toutes les versions d’un même `article_key` valent pour un seul article : une réutilisation de numéro n’est pas démêlée.',
  'L’existence de la subdivision supprimée dans la version en vigueur n’est pas vérifiée.',
  'L’amendement n’est pas lu : rien ne dit s’il abroge, réécrit ou complète. Les verdicts sont des candidats mécaniques.',
  'À deux sauts, seuls les liens sont suivis : aucun renvoi n’est lu dans les citants indirects.',
]

async function lignes<T>(tx: Tx, requete: SQL): Promise<T[]> {
  return Array.from((await tx.execute(requete)) as unknown as T[])
}

function liste(valeurs: string[]): SQL {
  return sql.join(
    valeurs.map((valeur) => sql`${valeur}`),
    sql`, `,
  )
}

/** Clé SQL identique à `cleNumero()` : minuscules sans accents, `1er` → `1`, préfixe L/D/R/A compacté, espaces retirés. */
function sqlCleNumero(colonne: SQL): SQL {
  return sql`regexp_replace(
    regexp_replace(
      regexp_replace(
        lower(unaccent(coalesce(${colonne}, ''))),
        '(^|[[:space:]])1er\\y', '\\11', 'g'
      ),
      '^([ldra])\\*?\\.?[[:space:]]*([0-9])', '\\1\\2'
    ),
    '[[:space:]]+', '', 'g'
  )`
}

async function resoudreCible(
  tx: Tx,
  demande: Demande,
): Promise<Cible & { id: string; num: string; code: string; enVigueur: boolean }> {
  type Ligne = {
    id: string
    text_id: string
    num: string | null
    article_key: string | null
    code: string | null
    en_vigueur: boolean
  }
  const colonnes = sql`select legal_article.id, legal_article.text_id, legal_article.num, legal_article.article_key,
    legal_text.short_title as code, (${articleInForce()}) as en_vigueur
    from legal_article join legal_text on legal_text.id = legal_article.text_id`
  const trouvees =
    demande.type === 'legiarti'
      ? await lignes<Ligne>(tx, sql`${colonnes} where legal_article.id = ${demande.id}`)
      : await lignes<Ligne>(
          tx,
          sql`${colonnes} where legal_text.short_title = ${demande.code}
            and ${sqlCleNumero(sql`legal_article.num`)} = ${cleNumero(demande.num)}
            and ${articleInForce()}`,
        )
  const [ligne] = trouvees
  if (!ligne?.article_key || !ligne.num) {
    const cible = demande.type === 'legiarti' ? demande.id : `${demande.code} ${demande.num}`
    throw new CibleIntrouvable(`Aucune version trouvée pour ${cible}.`)
  }
  if (new Set(trouvees.map((t) => t.id)).size > 1) {
    throw new CibleIntrouvable(
      `Plusieurs versions en vigueur pour ${demande.type === 'article' ? demande.num : ''}.`,
    )
  }
  return {
    key: ligne.article_key,
    textId: ligne.text_id,
    cle: cleNumero(ligne.num),
    id: ligne.id,
    num: ligne.num,
    code: ligne.code ?? ligne.text_id,
    enVigueur: ligne.en_vigueur,
  }
}

/**
 * Liens `CITATION` de sens `source` dont la cible est une version de l'un des articles visés, émis par un
 * article en vigueur. Repli : un lien vers une version absente du stock est rattaché par code et numéro.
 */
async function citantsDe(tx: Tx, cibles: Cible[], avecTexte: boolean): Promise<LigneCitant[]> {
  if (cibles.length === 0) return []
  const paires = cibles.map((cible) => `${cible.textId}|${cible.cle}`)
  const texte = avecTexte ? sql`, legal_article.content_text as texte` : sql``
  return lignes<LigneCitant>(
    tx,
    sql`select legal_article.id as id, legal_article.num as num, legal_article.article_key as article_key,
      legal_article.text_id as text_id, coalesce(legal_text.short_title, legal_text.title) as code,
      legal_article.date_debut::text as date_debut, count(*)::int as liens ${texte}
    from legal_link l
    join legal_article on legal_article.id = l.article_id
    join legal_text on legal_text.id = legal_article.text_id
    where l.type_lien = 'CITATION' and l.sens = 'source'
      and ${articleInForce()}
      and (
        l.target_id in (
          select x.id from legal_article x where x.article_key in (${liste(cibles.map((c) => c.key))})
        )
        or (
          not exists (select 1 from legal_article y where y.id = l.target_id)
          and concat(l.target_cid, '|', ${sqlCleNumero(sql`l.target_num`)}) in (${liste(paires)})
        )
      )
    group by legal_article.id, legal_text.id`,
  )
}

async function projectionDe(tx: Tx, textId: string): Promise<string | null> {
  const [ligne] = await lignes<{ as_of: string }>(
    tx,
    sql`select as_of::text as as_of from legi_state where text_id = ${textId}`,
  )
  return ligne?.as_of ?? null
}

/** Analyse la cible en lecture seule. Une seule transaction, en `READ ONLY`. */
export async function analyserCible(
  db: Db,
  demande: Demande,
  operation: Operation,
  profondeur: 1 | 2 = 1,
): Promise<Resultat> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set transaction read only`)
    const cible = await resoudreCible(tx, demande)
    const projection = await projectionDe(tx, cible.textId)
    const cles = new Set([cible.key])
    const bruts = (await citantsDe(tx, [cible], operation.type !== 'modifier')).filter(
      (ligne) => ligne.article_key !== null && !cles.has(ligne.article_key),
    )
    const directs: Citant[] = bruts
      .map((ligne) => {
        const renvoisLus =
          operation.type === 'modifier' || !ligne.texte
            ? []
            : renvoisVers(ligne.texte, { num: cible.num, code: cible.code }, ligne.code ?? ligne.text_id)
        const { verdict, renvois } = evaluerCitant(operation, renvoisLus)
        return {
          id: ligne.id,
          code: ligne.code ?? ligne.text_id,
          num: ligne.num ?? '',
          article_key: ligne.article_key ?? '',
          date_debut: ligne.date_debut,
          liens: ligne.liens,
          verdict,
          renvois,
        }
      })
      .sort(
        (a, b) => Number(b.verdict === 'casse') - Number(a.verdict === 'casse') || a.id.localeCompare(b.id),
      )

    const parVerdict: Record<Verdict, number> = {
      casse: 0,
      historique: 0,
      lien_sans_renvoi_lisible: 0,
      non_touche: 0,
      a_relire: 0,
    }
    for (const citant of directs) parVerdict[citant.verdict]++

    let indirects: Resultat['indirects'] = null
    if (profondeur === 2) {
      for (const citant of directs) cles.add(citant.article_key)
      const suivants = await citantsDe(
        tx,
        bruts.map((ligne) => ({
          key: ligne.article_key ?? '',
          textId: ligne.text_id,
          cle: cleNumero(ligne.num ?? ''),
        })),
        false,
      )
      const hors = suivants.filter((ligne) => ligne.article_key !== null && !cles.has(ligne.article_key))
      indirects = {
        total: hors.length,
        citants: hors.map((ligne) => ({
          id: ligne.id,
          code: ligne.code ?? ligne.text_id,
          num: ligne.num ?? '',
        })),
      }
    }

    return {
      projection,
      cible: {
        legiarti: cible.id,
        code: cible.code,
        num: cible.num,
        article_key: cible.key,
        en_vigueur: cible.enVigueur,
      },
      operation,
      profondeur,
      directs: { total: directs.length, par_verdict: parVerdict, citants: directs },
      indirects,
      limites: [
        ...(cible.enVigueur
          ? []
          : ['La version demandée n’est pas en vigueur : la lignée sert de référence.']),
        ...LIMITES,
      ],
    }
  })
}

// ---------------------------------------------------------------------------
// Arguments et présentation
// ---------------------------------------------------------------------------

export type Options = {
  demande: Demande
  operation: Operation
  profondeur: 1 | 2
  json: boolean
  limite: number
}

export function lireArguments(argv: string[]): Options {
  let values: {
    code?: string
    article?: string
    legiarti?: string
    action?: string
    'supprimer-subdivision'?: string
    profondeur: string
    limite: string
    json: boolean
  }
  try {
    values = parseArgs({
      args: argv,
      options: {
        code: { type: 'string' },
        article: { type: 'string' },
        legiarti: { type: 'string' },
        action: { type: 'string' },
        'supprimer-subdivision': { type: 'string' },
        profondeur: { type: 'string', default: '1' },
        limite: { type: 'string', default: '20' },
        json: { type: 'boolean', default: false },
      },
      strict: true,
    }).values
  } catch (erreur) {
    if (
      erreur instanceof Error &&
      typeof (erreur as { code?: unknown }).code === 'string' &&
      (erreur as { code: string }).code.startsWith('ERR_PARSE_ARGS_')
    ) {
      throw new UsageError(erreur.message)
    }
    throw erreur
  }
  const surCible = values.legiarti !== undefined
  if (surCible && (values.code !== undefined || values.article !== undefined)) {
    throw new UsageError('Donnez --legiarti, ou --code et --article, pas les deux.')
  }
  let demande: Demande
  if (surCible && values.legiarti) {
    demande = { type: 'legiarti', id: values.legiarti }
  } else if (values.code && values.article) {
    demande = { type: 'article', code: values.code, num: values.article }
  } else {
    throw new UsageError('Cible manquante : --code CGI --article 197, ou --legiarti LEGIARTI….')
  }

  const subdivision = values['supprimer-subdivision']
  if (subdivision !== undefined && values.action !== undefined) {
    throw new UsageError('Donnez --action ou --supprimer-subdivision, pas les deux.')
  }
  let operation: Operation
  if (subdivision !== undefined) {
    if (!subdivision.trim())
      throw new UsageError('--supprimer-subdivision attend une subdivision, par exemple « I ».')
    operation = { type: 'supprimer_subdivision', subdivision }
  } else if (values.action === 'abroger') {
    operation = { type: 'abroger' }
  } else if (values.action === 'modifier') {
    operation = { type: 'modifier' }
  } else {
    throw new UsageError('Opération manquante : --action modifier|abroger, ou --supprimer-subdivision "I".')
  }

  const profondeur = Number(values.profondeur)
  if (profondeur !== 1 && profondeur !== 2) throw new UsageError('--profondeur vaut 1 ou 2.')
  const limite = Number(values.limite)
  if (!Number.isInteger(limite) || limite < 0) throw new UsageError('--limite attend un entier positif.')
  return { demande, operation, profondeur, json: values.json, limite }
}

const LIBELLE_VERDICT: Record<Verdict, string> = {
  casse: 'renvoi cassé (candidat)',
  historique: 'renvoi historique (indice temporel)',
  lien_sans_renvoi_lisible: 'lien sans renvoi lisible',
  non_touche: 'renvoi non touché',
  a_relire: 'à relire (modification, rien de calculé)',
}

function libelleOperation(operation: Operation): string {
  if (operation.type === 'abroger') return 'abrogation'
  if (operation.type === 'modifier') return 'modification'
  return `suppression de la subdivision « ${operation.subdivision} »`
}

/** Résumé lisible en CLI. Les listes sont tronquées à `limite` ; `--json` donne l'intégralité. */
export function resumer(resultat: Resultat, limite: number): string {
  const lignes: string[] = []
  const { cible, directs, indirects } = resultat
  const etat = cible.en_vigueur ? 'en vigueur' : 'hors vigueur'
  lignes.push(`Cible : ${cible.code} art. ${cible.num} (${cible.legiarti}, ${etat})`)
  lignes.push(`Opération : ${libelleOperation(resultat.operation)}`)
  lignes.push(`Date de projection : ${resultat.projection ?? 'inconnue'}`)
  lignes.push('')
  lignes.push(`Citants directs en vigueur : ${directs.total}`)
  for (const verdict of Object.keys(LIBELLE_VERDICT) as Verdict[]) {
    const nombre = directs.par_verdict[verdict]
    if (nombre > 0) lignes.push(`  ${LIBELLE_VERDICT[verdict]} : ${nombre}`)
  }
  const cassés = directs.citants.filter((citant) => citant.verdict === 'casse')
  if (cassés.length > 0) {
    lignes.push('')
    lignes.push('Renvois qui casseraient (candidats) :')
    for (const citant of cassés.slice(0, limite)) {
      lignes.push(`  - ${citant.code} art. ${citant.num} (${citant.id})`)
      for (const renvoi of citant.renvois.slice(0, 2)) lignes.push(`      « ${renvoi.extrait} »`)
    }
    if (cassés.length > limite) lignes.push(`  … ${cassés.length - limite} de plus (voir --json)`)
  }
  if (indirects) {
    lignes.push('')
    lignes.push(`Citants à deux sauts (liens seuls) : ${indirects.total}`)
  }
  lignes.push('')
  lignes.push('Limites :')
  for (const limiteTexte of resultat.limites) lignes.push(`  - ${limiteTexte}`)
  return lignes.join('\n')
}

async function principal(argv: string[]): Promise<number> {
  let options: Options
  try {
    options = lireArguments(argv)
  } catch (erreur) {
    if (erreur instanceof UsageError) {
      console.error(erreur.message)
      console.error('Usage : bun scripts/parlement-impact.ts --code CGI --article 197 --action abroger')
      return 2
    }
    throw erreur
  }
  const { db, sql: client } = createDb(databaseUrl())
  try {
    const resultat = await analyserCible(db, options.demande, options.operation, options.profondeur)
    console.log(options.json ? JSON.stringify(resultat, null, 2) : resumer(resultat, options.limite))
    return 0
  } catch (erreur) {
    if (erreur instanceof CibleIntrouvable) {
      console.error(erreur.message)
      return 1
    }
    throw erreur
  } finally {
    await client.end()
  }
}

if (import.meta.main) {
  process.exitCode = await principal(Bun.argv.slice(2))
}
