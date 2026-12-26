/**
 * Fiche d'analyse par formulaire. L'agent répond à des questions fermées sur un texte déjà découpé ; ce module
 * contrôle ses réponses puis écrit la fiche : en-tête, citation, empreinte, noms et déclaration Catala.
 *
 * Trois familles d'erreurs disparaissent par construction : citation inexacte, syntaxe ou nom Catala invalide,
 * et confusion entre « faux », « inconnu », « hors champ » et « à qualifier » (AGENTS.md §7 bis, point 2). Une
 * erreur de compréhension reste possible : la seconde lecture et la relecture s'en chargent.
 */
import { motifCalculNonChiffre } from './fiche-alerte.ts'
import { CODES, legifranceArticleUrl, normalizeLegalText } from './legi.ts'
import {
  articlesNommes,
  type Cible,
  citationsLitterales,
  estCitee,
  plagesCitees,
  resoudre,
  subdivisionTemporelleALire,
} from './renvois.ts'

/**
 * `effet` : le passage change le droit sans rien calculer (obligation, assimilation, extension à d'autres personnes…).
 * `hors_perimetre` est une exclusion : elle n'est acquise qu'après relecture par une autre famille de modèles.
 */
export const CLASSES = ['calculable', 'appreciation', 'effet', 'hors_perimetre'] as const
export type Classe = (typeof CLASSES)[number]
export const USAGES = ['seuil', 'taux', 'montant', 'delai', 'date', 'nombre', 'hors_perimetre'] as const
export type Usage = (typeof USAGES)[number]
const CHIFFRES: Usage[] = ['seuil', 'taux', 'montant', 'delai']
export const CAS = ['courant', 'limite', 'inconnu', 'hors_champ'] as const
export type Cas = (typeof CAS)[number]
export const GENRES = [
  'obligation',
  'interdiction',
  'autorisation',
  'assimilation',
  'extension',
  'affectation',
  'sanction',
  'autre',
] as const
export type Genre = (typeof GENRES)[number]
/** Règle non chiffrée ou renvoi conditionnel, gardé tel que le texte le pose. */
export interface Effet {
  segment: string
  genre: Genre
  personnes: string
  condition: string
  effet: string
  /** Dispositions visées, recopiées du segment. */
  articles: string[]
}

export interface Segment {
  id: string
  texte: string
}
export interface Mesure {
  id: string
  segment: string
  texte: string
  /** Le texte compare une valeur à cette mesure (« au moins », « supérieur à ») : la borne doit être essayée. */
  borne: boolean
}
export interface ArticleSource {
  legiarti: string
  textId: string
  num: string | null
  dateDebut: string
  dateFin: string | null
  html: string
  text: string
  sha256: string
  sections: string[]
  nota: string | null
}

export interface Champ {
  nom: string
  type: string
  sens: string
}
/** Version de la lecture des formulaires. 2 : les comparaisons « < » et « > » sont gardées. */
export const LECTURE = 2

export interface FicheForm {
  /** Absente sur les formulaires lus avant la version 2 : leurs comparaisons ont pu être perdues. */
  lecture?: number
  segments: { id: string; classe: Classe; raison: string }[]
  mesures: { id: string; usage: Usage; explication: string }[]
  entrees: Champ[]
  resultats: Champ[]
  enumerations: { nom: string; variantes: { nom: string; type?: string; sens: string }[] }[]
  structures: { nom: string; champs: Champ[] }[]
  regles: { segments: string[]; si: string; alors: string; sauf?: string }[]
  exemples: { cas: Cas; mesures: string[]; donnees: string; resultat: string }[]
  /** Absente des formulaires déposés avant le 23/12/2026. */
  effets?: Effet[]
  ambiguites: {
    segment: string
    question: string
    /** `nom` devient la variante Catala : les règles l'emploient tel quel. */
    lectures: { nom?: string; lecture: string; exemple: string; resultat: string }[]
  }[]
  confirmations: string[]
}

export interface Erreur {
  /** Identifiant stable : c'est lui que le registre des erreurs compte. */
  code: string
  message: string
  /** Facultatif, diagnostic de compilation structuré ; la ligne est celle du fichier assemblé. */
  diagnostics?: { code: string; message: string; ligne?: number; colonne?: number; correction?: string }[]
}

// ─── Découpage du texte ─────────────────────────────────────────────────────────────────────────

const MAX_SEGMENTS = 80

function phrases(text: string): string[] {
  return text
    .split(/(?<=[.;])\s+(?=[A-ZÉÈÀÊÎÔ])/)
    .reduce<string[]>((all, part) => {
      const last = all.at(-1)
      if (
        last !== undefined &&
        /\b(?:[LRDA]\*?|art|al|n°)\.?$|(?:^|\s)[IVX]+\s*\.?$|^[a-z0-9]{1,3}[.)]$/i.test(last)
      )
        all[all.length - 1] = `${last} ${part}`
      else all.push(part)
      return all
    }, [])
    .filter(Boolean)
}

/** Alinéas officiels, puis phrases : `A2.1` est la première phrase de l'alinéa 2. */
export function decouper(html: string): Segment[] {
  const alineas = html
    .split(/<br\s*\/?>|<\/p>|<\/tr>|<\/div>|<\/li>/gi)
    .map((part) => normalizeLegalText(part.replace(/<\/t[dh]>/gi, ' | ')))
    .filter((part) => /[\p{L}\p{N}]/u.test(part))
  const fins = alineas.flatMap((texte, i) => {
    const parts = phrases(texte)
    return parts.length > 1
      ? parts.map((phrase, j) => ({ id: `A${i + 1}.${j + 1}`, texte: phrase }))
      : [{ id: `A${i + 1}`, texte }]
  })
  return fins.length <= MAX_SEGMENTS ? fins : alineas.map((texte, i) => ({ id: `A${i + 1}`, texte }))
}

const MOT_SIMPLE =
  '(?:une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|septante|huitante|octante|nonante|cents?|mille)(?!\\p{L})'
const SUITE_DE_NOMBRE = `(?:\\s*[-‐‑–]\\s*|\\s+)(?:et(?:\\s*[-‐‑–]\\s*|\\s+)(?=une?(?!\\p{L})|onze))?${MOT_SIMPLE}`
/**
 * Nombre en lettres, lu en entier : « dix-huit mois » n'est pas « huit mois », ni « cent vingt jours » « vingt jours ». Il ne
 * s'arrête jamais au milieu : dans « au moins dix-huit mois », « au moins dix » n'est pas un seuil.
 */
const MOT_NOMBRE = `${MOT_SIMPLE}(?:${SUITE_DE_NOMBRE}){0,20}(?!${SUITE_DE_NOMBRE})`
/** « inférieur à un seuil » : « un » est un article, pas le nombre 1. « Au moins un membre » reste un seuil. */
const ARTICLE =
  'une?\\s+(?:certaine?|seuil|plafond|plancher|montant|taux|niveau|minimum|maximum|pourcentage|nombre|chiffre|fraction|somme|durée|délai|valeur|coefficient|barème)(?![\\p{L}])'
const NOMBRE = `(?:\\d{1,3}(?:[ .]\\d{3})+|\\d+)(?:,\\d+)?`
const MOIS = '(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)'
const MESURES = new RegExp(
  [
    `${NOMBRE}\\s*(?:millions? d')?(?:€|euros?|francs?|centimes?)`,
    `${NOMBRE}\\s*(?:%|pour cent|p\\. 100|‰)`,
    `(?:1er|\\d{1,2})\\s+${MOIS}(?:\\s+\\d{4})?`,
    `(?:${NOMBRE}|${MOT_NOMBRE})\\s+(?:premi(?:er|ère)s?\\s+|derni(?:er|ère)s?\\s+)?(?:jours?|mois|années?|ans?|semaines?|heures?|minutes?|trimestres?)(?!\\p{L})(?:\\s+(?:ouvrables?|ouvrés?|francs?|calendaires?|révolus?))?`,
    `(?:au moins|au plus|plus de|moins de|jusqu'à|supérieure?s? (?:ou égale?s? )?à|inférieure?s? (?:ou égale?s? )?à|égale?s? à)\\s+(?!${ARTICLE})(?:${NOMBRE}|${MOT_NOMBRE})(?![\\p{L}\\p{N}])(?!\\s*\\d)(?!\\s*(?:€|%|‰|(?:euros?|francs?|centimes?|millions?|pour cent|p\\. 100|jours?|mois|ans?|années?|semaines?|heures?|minutes?|trimestres?|(?:premi(?:er|ère)s?|derni(?:er|ère)s?)\\s+(?:jours?|mois|années?|ans?|semaines?|heures?|minutes?|trimestres?))(?!\\p{L})))`,
    `(?:un tiers|deux tiers|la moitié|un quart|trois quarts|un dixième|un cinquième|le double|le triple)`,
  ].join('|'),
  'giu',
)
const DATE_DE_TEXTE =
  /(?:loi|décret|ordonnance|arrêté|règlement|directive|décision|convention|accord)[^.;]{0,80}\bdu\s*$/iu

const COMPARAISON =
  "(?:au moins|au plus|plus de|moins de|jusqu'à|(?:supérieure?s?|inférieure?s?|égale?s?)(?: ou égale?s?)? à|excède(?:nt|r)?|dépasse(?:nt|r)?|atteint|atteignent|au-delà de|en deçà de|à partir de|minimum de|maximum de|dans la limite de)"
const COMPARE = new RegExp(`^${COMPARAISON}`, 'iu')
const COMPARE_AVANT = new RegExp(
  `${COMPARAISON}\\s*(?:un |une |la |le |les |l')?(?:montant de |somme de |durée de |délai de |seuil de |taux de )?$`,
  'iu',
)

/** Montants, taux, délais, dates et seuils que l'agent doit tous expliquer. */
export function relever(segments: Segment[]): Mesure[] {
  const mesures: Mesure[] = []
  for (const { id, texte } of segments) {
    for (const match of texte.matchAll(MESURES)) {
      const before = texte.slice(0, match.index)
      if (/[\p{L}\p{N}]$/u.test(before) || DATE_DE_TEXTE.test(before)) continue
      const mesure = match[0].trim()
      const borne = COMPARE.test(mesure) || COMPARE_AVANT.test(before)
      mesures.push({ id: `M${mesures.length + 1}`, segment: id, texte: mesure, borne })
    }
  }
  return mesures
}

/** Le passage pose une règle que l'interface doit porter. */
const estActif = (classe: Classe) => classe === 'calculable' || classe === 'appreciation'
/** La fiche ne calcule rien : elle n'a pas d'interface. */
export const sansInterface = (form: Pick<FicheForm, 'segments'>) =>
  !form.segments.some((s) => estActif(s.classe))
/** La fiche dit que l'article entier n'a aucun effet : il sortirait du corpus. */
export const estExclusion = (form: Pick<FicheForm, 'segments'>) =>
  form.segments.length > 0 && form.segments.every((s) => s.classe === 'hors_perimetre')

/** Seule l'étiquette que `rendre` écrit devant un segment compte : une raison peut citer les mêmes mots pour les nier. */
export const ETIQUETTE_EFFET = /^- \*\*A[\d.]+, règle non chiffrée\.\*\*/im

/** Ligne écrite par le serveur quand une autre famille de modèles a cherché une règle dans une exclusion, sans en trouver. */
export const exclusionRelue = (modele: string, famille: string) =>
  `Exclusion relue par ${modele} (famille ${famille}), qui n'y a trouvé aucune règle. Elle reste contestable.`

/** Tournures qui posent souvent une règle : les classer « hors périmètre » demande une confirmation. */
const REGLE =
  /(?<![\p{L}\p{N}_])(?:lorsqu[e']|en cas d[e']|sous réserve|à défaut|à condition|sauf|sans délai|préalablement|au plus tard|dans (?:un|le) délai|au moins|supérieure?s?|inférieure?s?|excède|atteint|doit|doivent|ne peu(?:t|vent)|à peine de|au prorata|proportionnel|réparti|calculée?s?|fixée? à|égale?s? à|a droit|ont droit|est (?:due?|versée?|accordée?|attribuée?|refusée?|suspendue?|supprimée?|prononcée?)|est (?:interdit|exonéré|exclu|réputé|dispensé))/iu

/** Effets sans calcul que la première liste ne voyait pas : extension, assimilation, affectation, séparation, sanction. */
const EFFET =
  /(?<![\p{L}\p{N}_])(?:assimil\p{L}*|applicables?|s['’]appliqu\p{L}*|étend(?:u|ue|us|ues|ent)?|supporte(?:nt)?|incombe(?:nt)?|à la charge d|tenue?s? d|considérée?s? comme|regardée?s? comme|punie?s? d|distincte?s?|met(?:tent)? fin|bénéficie(?:nt)?|est assurée?|sont assurée?s)/iu

export function poseUneRegle(texte: string): boolean {
  return REGLE.test(texte) || EFFET.test(texte)
}

// ─── Lecture du formulaire ──────────────────────────────────────────────────────────────────────

const LISTES = [
  'segments',
  'mesures',
  'entrees',
  'resultats',
  'enumerations',
  'structures',
  'regles',
  'exemples',
  'ambiguites',
  'confirmations',
  'effets',
] as const

function objet(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}
/** « 10 × prime > prix » garde son opérateur. Entouré d'espaces, un chevron n'ouvre jamais de balise. */
export const comparaisons = (texte: string) =>
  texte
    .replace(/<\s*>|!=/g, ' ≠ ')
    .replace(/-+>/g, ' → ')
    // « => » peut vouloir dire « donc » ou « ≥ » : il reste visible, sans être interprété.
    .replace(/=+>/g, ' ⇒ ')
    .replace(/([<>])\s*=/g, (_, c) => (c === '<' ? ' ≤ ' : ' ≥ '))
    .replace(/[<>]/g, ' $& ')
function texteDe(value: unknown): string {
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (typeof value !== 'string') return ''
  return (
    comparaisons(value)
      // Ni titre, ni citation, ni bloc, ni lien Markdown : la prose de l'agent reste du texte.
      .replace(/[`#\\]/g, '')
      .replace(/\[/g, '(')
      .replace(/\]/g, ')')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1200)
  )
}
function listeDe(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  return value === undefined || value === null || value === '' ? [] : [value]
}
const textes = (value: unknown) => listeDe(value).map(texteDe).filter(Boolean)
/** Segments cités : « A1.1 (mesure M1) » ou « A2 et A3 » désignent des segments. Une mesure seule reste à corriger. */
function segmentsCites(value: unknown): string[] {
  const lus = textes(value).flatMap((t) => t.match(/\bA\d+(?:\.\d+)*\b/g) ?? [t])
  const segments = lus.filter((id) => !/^M\d+$/.test(id))
  return [...new Set(segments.length ? segments : lus)]
}
/** Une clé sans accent, tolérante aux variantes qu'un modèle écrit (`délai`, `Hors périmètre`). */
function cle(value: unknown): string {
  return texteDe(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
}
const champ = (value: unknown): Champ => {
  const o = objet(value)
  return { nom: texteDe(o.nom), type: texteDe(o.type), sens: texteDe(o.sens) }
}

/** Découpe un texte en parties entières de `taille` caractères au plus, sans couper une ligne plus courte. */
export function enParties(texte: string, taille: number): string[] {
  const parties: string[] = []
  let courante = ''
  for (const ligne of texte
    .split('\n')
    .flatMap((l) => l.match(new RegExp(`.{1,${taille}}`, 'gsu')) ?? [''])) {
    if (courante && courante.length + ligne.length + 1 > taille) {
      parties.push(courante)
      courante = ligne
    } else courante = courante ? `${courante}\n${ligne}` : ligne
  }
  return [...parties, courante]
}

/** Fiche présentée ligne par ligne : chaque élément porte le numéro qu'une correction cite. */
export function numeroter(form: FicheForm): string {
  return LISTES.map((liste) => {
    const lignes = (form[liste] ?? []).map((e, i) => `${i + 1}. ${JSON.stringify(e)}`)
    return `${liste} :${lignes.length ? `\n${lignes.join('\n')}` : ' []'}`
  }).join('\n')
}

/**
 * Applique à une fiche les seules modifications envoyées : `remplacer` et `retirer` citent les numéros de `numeroter`,
 * `ajouter` complète une liste. Les numéros sont ceux de la fiche reçue, quel que soit l'ordre des opérations.
 */
export function modifier(base: FicheForm, modifications: unknown): { form: unknown; erreurs: Erreur[] } {
  const demande = objet(modifications)
  const [remplacer, retirer, ajouter] = [demande.remplacer, demande.retirer, demande.ajouter].map(objet) as [
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
  ]
  const erreurs: Erreur[] = []
  const refuse = (message: string) => erreurs.push({ code: 'MODIFICATION_INVALIDE', message })
  const permises = LISTES.join(', ')
  // Une opération mal formée serait lue comme vide : l'agent croirait sa correction appliquée.
  const estObjet = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v)
  if (!estObjet(modifications))
    refuse('modifications est un objet : {"remplacer": {…}, "retirer": {…}, "ajouter": {…}}.')
  for (const operation of ['remplacer', 'retirer', 'ajouter'] as const) {
    const valeur = demande[operation]
    if (valeur === undefined) continue
    if (!estObjet(valeur)) {
      refuse(`modifications.${operation} est un objet dont les clés sont des listes de la fiche.`)
      continue
    }
    for (const [liste, contenu] of Object.entries(objet(valeur)))
      if (operation === 'remplacer' ? !estObjet(contenu) : !Array.isArray(contenu))
        refuse(
          operation === 'remplacer'
            ? `modifications.remplacer.${liste} associe un numéro à son nouvel élément : {"3": {…}}.`
            : `modifications.${operation}.${liste} est un tableau : [${operation === 'retirer' ? '3, 5' : '{…}'}].`,
        )
  }
  for (const cleInconnue of Object.keys(demande).filter(
    (k) => !['remplacer', 'retirer', 'ajouter'].includes(k),
  ))
    refuse(`modifications : « ${cleInconnue} » est inconnu. Emploie remplacer, retirer ou ajouter.`)
  for (const liste of new Set([remplacer, retirer, ajouter].flatMap((o) => Object.keys(o))))
    if (!(LISTES as readonly string[]).includes(liste))
      refuse(`modifications : « ${liste} » n'est pas une liste de la fiche. Choix : ${permises}.`)
  let nombre = 0
  const form = Object.fromEntries(
    LISTES.map((liste) => {
      const elements: unknown[] = [...(base[liste] ?? [])]
      const total = elements.length
      const numero = (valeur: unknown) => {
        // `true` ou `[1]` valent 1 pour JavaScript : seuls un entier ou son écriture exacte désignent une ligne.
        const n =
          typeof valeur === 'number' || /^[1-9]\d*$/.test(String(valeur)) ? Number(valeur) : Number.NaN
        const cite = typeof valeur === 'number' || typeof valeur === 'string'
        if (cite && Number.isInteger(n) && n >= 1 && n <= total) return n
        refuse(
          `modifications : ${liste} n'a pas d'élément n° ${texteDe(valeur) || '(vide)'}. Il en a ${total}.`,
        )
        return null
      }
      for (const [cite, valeur] of Object.entries(objet(remplacer[liste]))) {
        const n = numero(cite)
        if (n) elements[n - 1] = valeur
        nombre++
      }
      const retires = new Set(listeDe(retirer[liste]).map(numero))
      nombre += retires.size
      for (const cite of Object.keys(objet(remplacer[liste])))
        if (retires.has(Number(cite)))
          refuse(`modifications : ${liste} n° ${cite} est à la fois remplacé et retiré. Choisis.`)
      const ajouts = listeDe(ajouter[liste])
      nombre += ajouts.length
      return [liste, [...elements.filter((_, i) => !retires.has(i + 1)), ...ajouts]]
    }),
  )
  if (nombre === 0 && erreurs.length === 0)
    refuse('modifications ne change rien : cite au moins un élément à remplacer, à retirer ou à ajouter.')
  return { form, erreurs }
}

const echapper = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Écrit partout les noms comme la déclaration les écrira : « mention_D344 » et « Mention D344 » deviennent
 * « mention_d344 » dans les champs, les règles, les exemples et les ambiguïtés. Un mot réservé reste tel quel : le
 * contrôle le refuse.
 */
function aligner(form: FicheForm): FicheForm {
  const nomChamp = (nom: string) => (nomReserve(nom) ? nom : nomVariable(nom) || nom)
  const champs = [...form.entrees, ...form.resultats, ...form.structures.flatMap((s) => s.champs)]
    .map(({ nom }) => ({ brut: nom, propre: nomChamp(nom) }))
    .filter(({ propre }) => propre)
  // Un seul mot ordinaire (« Assuré ») se confondrait avec la prose : seuls les noms composés sont repris.
  const variantes = form.enumerations
    .flatMap((e) => e.variantes)
    .map(({ nom }) => ({ brut: nom, propre: nomType(nom) }))
    .filter(({ brut, propre }) => propre && /[\s_-]/.test(brut))
  const remplacements = [...champs, ...variantes]
    .filter(({ brut, propre }) => brut && brut !== propre)
    .sort((a, b) => b.brut.length - a.brut.length)
  // Un nom déjà exact ne change jamais. Un nom approché n'est corrigé que si un seul champ lui correspond.
  const exacts = new Set(champs.map((c) => c.propre))
  const parCle = new Map<string, string | null>()
  for (const nom of exacts) {
    const k = cle(nom)
    parCle.set(k, parCle.has(k) ? null : nom)
  }
  // Même chose pour les variantes : « D312_58Conforme » dans une règle désigne « D31258Conforme » de la déclaration. Un seul
  // mot (« assuré ») reste de la prose.
  const serre = (t: string) => cle(t).replace(/_/g, '')
  const variantesParCle = new Map<string, string | null>()
  const variantesExactes = new Set(form.enumerations.flatMap((e) => e.variantes.map((v) => nomType(v.nom))))
  for (const propre of variantesExactes) {
    const k = serre(propre)
    variantesParCle.set(k, variantesParCle.has(k) ? null : propre)
  }
  const compose = /[\p{L}\p{N}]_[\p{L}\p{N}]|[\p{Ll}\p{N}]\p{Lu}/u
  const texte = (t: string) => {
    let suite = t
    for (const { brut, propre } of remplacements)
      suite = suite.replace(
        new RegExp(`(?<![\\p{L}\\p{N}_])${echapper(brut)}(?![\\p{L}\\p{N}_])`, 'gu'),
        () => propre,
      )
    return suite.replace(/[\p{L}\p{N}]+(?:_[\p{L}\p{N}]+)*/gu, (mot) => {
      if (exacts.has(mot) || variantesExactes.has(mot) || !compose.test(mot)) return mot
      return parCle.get(cle(mot)) ?? (/^\p{Lu}/u.test(mot) ? variantesParCle.get(serre(mot)) : null) ?? mot
    })
  }
  const renommer = (c: Champ) => ({ ...c, nom: nomChamp(c.nom) })
  return {
    ...form,
    entrees: form.entrees.map(renommer),
    resultats: form.resultats.map(renommer),
    structures: form.structures.map((s) => ({ ...s, champs: s.champs.map(renommer) })),
    // Sans cela, l'agent suivant lit « R271_1Personne » dans la liste et « R2711Personne » dans les règles.
    enumerations: form.enumerations.map((e) => ({
      ...e,
      variantes: e.variantes.map((v) =>
        /[\s_-]/.test(v.nom) && nomType(v.nom) ? { ...v, nom: nomType(v.nom) } : v,
      ),
    })),
    regles: form.regles.map((r) => ({
      ...r,
      si: texte(r.si),
      alors: texte(r.alors),
      ...(r.sauf ? { sauf: texte(r.sauf) } : {}),
    })),
    exemples: form.exemples.map((e) => ({ ...e, donnees: texte(e.donnees), resultat: texte(e.resultat) })),
    ambiguites: form.ambiguites.map((a) => ({
      ...a,
      lectures: a.lectures.map((l) => ({ ...l, exemple: texte(l.exemple), resultat: texte(l.resultat) })),
    })),
  }
}

/** Ramène un JSON quelconque à la forme attendue. Les valeurs absentes deviennent vides ; le contrôle les refuse. */
export function lireFormulaire(input: unknown): FicheForm {
  let raw = input
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch {
      raw = {}
    }
  }
  const o = objet(raw)
  const l = Object.fromEntries(LISTES.map((name) => [name, listeDe(o[name]).slice(0, 2000)])) as Record<
    (typeof LISTES)[number],
    unknown[]
  >
  return aligner({
    lecture: LECTURE,
    segments: l.segments.map((v) => {
      const s = objet(v)
      return { id: texteDe(s.id), classe: cle(s.classe) as Classe, raison: texteDe(s.raison) }
    }),
    mesures: l.mesures.map((v) => {
      const m = objet(v)
      return { id: texteDe(m.id), usage: cle(m.usage) as Usage, explication: texteDe(m.explication) }
    }),
    entrees: l.entrees.map(champ),
    resultats: l.resultats.map(champ),
    enumerations: l.enumerations.map((v) => {
      const e = objet(v)
      return {
        nom: texteDe(e.nom),
        variantes: listeDe(e.variantes).map((w) => {
          if (typeof w === 'string') return { nom: texteDe(w), sens: '' }
          const { nom, type, sens } = champ(w)
          return type ? { nom, type, sens } : { nom, sens }
        }),
      }
    }),
    structures: l.structures.map((v) => {
      const s = objet(v)
      return { nom: texteDe(s.nom), champs: listeDe(s.champs).map(champ) }
    }),
    regles: l.regles.map((v) => {
      const r = objet(v)
      const sauf = texteDe(r.sauf)
      return {
        segments: segmentsCites(r.segments ?? r.segment),
        si: texteDe(r.si),
        alors: texteDe(r.alors),
        ...(sauf ? { sauf } : {}),
      }
    }),
    exemples: l.exemples.map((v) => {
      const e = objet(v)
      return {
        cas: cle(e.cas) as Cas,
        mesures: textes(e.mesures),
        donnees: texteDe(e.donnees),
        resultat: texteDe(e.resultat),
      }
    }),
    effets: l.effets.map((v) => {
      const e = objet(v)
      return {
        segment: segmentsCites(e.segment).join(' et '),
        genre: cle(e.genre) as Genre,
        personnes: texteDe(e.personnes),
        condition: texteDe(e.condition),
        effet: texteDe(e.effet),
        articles: textes(e.articles),
      }
    }),
    ambiguites: l.ambiguites.map((v) => {
      const a = objet(v)
      return {
        // Deux segments cités ensemble restent tels quels : le contrôle demande alors lequel porte le doute.
        segment: segmentsCites(a.segment).join(' et '),
        question: texteDe(a.question),
        lectures: listeDe(a.lectures).map((w) => {
          const r = objet(w)
          const nom = nomType(texteDe(r.nom))
          return {
            ...(nom ? { nom } : {}),
            lecture: texteDe(r.lecture),
            exemple: texteDe(r.exemple),
            resultat: texteDe(r.resultat),
          }
        }),
      }
    }),
    confirmations: textes(l.confirmations),
  })
}

// ─── Noms et types Catala ───────────────────────────────────────────────────────────────────────

const RESERVES = new Set(
  'résultat entrée interne contexte donnée condition conséquence état étiquette exception type règle structure somme contenu date durée argent entier décimal booléen an mois jour minimum maximum définition assertion déclaration champ dans et ou non si alors sinon avec selon de liste optionnel vrai faux nombre pour tout existe parmi tel que on a soit égal sous forme rempli'.split(
    ' ',
  ),
)

function mots(nom: string): string[] {
  return nom
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}
/** La fiche écrirait ce nom autrement que les règles : mieux vaut le faire changer par l'agent. */
const nomReserve = (nom: string) => RESERVES.has(mots(nom).join('_').toLowerCase())
const motReserve = (nom: string) =>
  `« ${nom} » est un mot réservé de Catala : choisis un nom plus précis, comme « voix_pour » ou « part_maximum », et emploie-le aussi dans les règles et les exemples.`

export function nomVariable(nom: string): string {
  const base = mots(nom).join('_').toLowerCase()
  if (!base) return ''
  const sure = /^\p{L}/u.test(base) ? base : `n_${base}`
  return RESERVES.has(sure) ? `${sure}_retenu` : sure
}
export function nomType(nom: string): string {
  const base = mots(nom)
    .map((m) => m.charAt(0).toUpperCase() + m.slice(1))
    .join('')
  return !base || /^\p{Lu}/u.test(base) ? base : `N${base}`
}

const PRIMITIFS: Record<string, string> = {
  booleen: 'booléen',
  bool: 'booléen',
  boolean: 'booléen',
  oui_non: 'booléen',
  argent: 'argent',
  montant: 'argent',
  entier: 'entier',
  nombre: 'entier',
  decimal: 'décimal',
  taux: 'décimal',
  date: 'date',
  duree: 'durée',
}
/** Type prêt à l'emploi : un fait daté a toujours trois états. */
const FAIT_DATE = 'fait_date'

interface TypeLu {
  liste: boolean
  base: string
  primitif: boolean
}
function lireType(type: string, connus: Set<string>): TypeLu | null {
  let reste = type.trim()
  // L'inconnu est ajouté par le serveur : « optionnel » est lu, puis ignoré.
  reste = reste.replace(/^optionnel(?:le)?\s+(?:de\s+)?/i, '')
  const liste = /^liste\s+(?:de\s+|d')?/i.test(reste)
  reste = reste.replace(/^liste\s+(?:de\s+|d')?/i, '').trim()
  const simple = cle(reste)
  if (simple === FAIT_DATE) return { liste, base: FAIT_DATE, primitif: true }
  const primitif = PRIMITIFS[simple]
  if (primitif) return { liste, base: primitif, primitif: true }
  const nom = nomType(reste)
  return connus.has(nom) ? { liste, base: nom, primitif: false } : null
}

const PREFIXES: Record<string, string> = {
  [CODES.CGI.id]: 'Cgi',
  [CODES.CSS.id]: 'Css',
  [CODES.CCH.id]: 'Cch',
  [CODES.CT.id]: 'Trav',
  [CODES.CASF.id]: 'Casf',
  [CODES.CR.id]: 'Route',
  [CODES.CCONS.id]: 'Conso',
  [CODES.CMF.id]: 'Cmf',
}

/** Nom du champ d'application, tiré de l'article : deux agents ne peuvent pas entrer en collision. */
export function nomInterface(
  source: Pick<ArticleSource, 'textId' | 'num' | 'legiarti'>,
  pris: (nom: string) => boolean,
) {
  const numero = (source.num ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const base = `${PREFIXES[source.textId] ?? 'Code'}${/^\d/.test(numero) ? 'A' : ''}${numero || source.legiarti.slice(-8)}`
  return pris(base) ? `${base}V${source.legiarti.slice(-8)}` : base
}

// ─── Contrôle ───────────────────────────────────────────────────────────────────────────────────

/** Valeur d'un montant ou d'un taux écrit en chiffres dans une mesure ; `undefined` pour une durée ou un mot. */
export function valeurChiffree(mesure: string): string | undefined {
  return /(\d[\d .]*(?:,\d+)?)\s*(?:€|euros?|%|pour cent)/iu.exec(mesure)?.[1]?.trim()
}

/** Nombres d'un texte, sans séparateur de milliers ni décimales nulles : « 1 500,00 € » donne « 1500 ». */
export function nombres(texte: string): string[] {
  return (texte.match(/\d{1,3}(?:[ .\u00a0\u202f]\d{3})+(?!\d)(?:,\d+)?|\d+(?:[,.]\d+)?/g) ?? []).map((n) =>
    n
      .replace(/[ .\u00a0\u202f](?=\d{3}(?!\d))/g, '')
      .replace('.', ',')
      .replace(/(,\d*?)0+$/, '$1')
      .replace(/,$/, ''),
  )
}

/** Variantes que le serveur écrit lui-même. */
const VARIANTES_FAIT_DATE = [
  ['FaitLe', ' contenu date'],
  ['FaitNonAccompli', ''],
  ['FaitÀDateInconnue', ''],
  ['FaitNonRenseigné', ''],
] as const
const variantesDesResultats = (form: FicheForm) =>
  form.resultats.flatMap((r) =>
    ['Déterminé', 'HorsChamp', 'DonnéeManquante', 'ÀQualifier'].map((etat) => `${nomType(r.nom)}${etat}`),
  )

const URL_RE = /https?:\/\/|www\./i

/** Classement seul : chaque segment et chaque mesure du texte est lu, et aucune règle n'est écartée sans le dire. */
export function controlerClassement(form: FicheForm, segments: Segment[], mesures: Mesure[]): Erreur[] {
  const erreurs: Erreur[] = []
  const refuse = (code: string, message: string) => erreurs.push({ code, message })
  const parId = new Map(form.segments.map((s) => [s.id, s]))
  const texteSegment = new Map(segments.map((s) => [s.id, s.texte]))
  const confirmes = new Set(form.confirmations)
  // Une ligne par identifiant : deux classifications contradictoires ne doivent jamais se masquer dans un Map.
  for (const liste of [form.segments, form.mesures]) {
    const deja = new Set<string>()
    for (const { id } of liste) {
      if (deja.has(id)) refuse('ELEMENT_DOUBLE', `Garde une seule ligne pour ${id}.`)
      deja.add(id)
    }
  }

  for (const { id } of segments)
    if (!parId.has(id)) refuse('SEGMENT_OUBLIE', `${id} n'est pas classé. Classe chaque segment du texte.`)
  for (const s of form.segments) {
    if (!texteSegment.has(s.id)) {
      refuse(
        'SEGMENT_INCONNU',
        `${s.id || '(vide)'} n'existe pas. Identifiants : ${segments.map((x) => x.id).join(', ')}.`,
      )
      continue
    }
    if (!CLASSES.includes(s.classe))
      refuse('CLASSE_INVALIDE', `${s.id} : classe « ${s.classe} » inconnue. Choix : ${CLASSES.join(', ')}.`)
    if (s.raison.length < 15)
      refuse(
        'RAISON_VIDE',
        `${s.id} : écris une raison précise (ce que le segment décide, ou pourquoi il ne décide rien).`,
      )
    if (s.classe === 'hors_perimetre' && poseUneRegle(texteSegment.get(s.id) ?? '') && !confirmes.has(s.id))
      refuse(
        'REGLE_ECARTEE',
        `${s.id} contient une condition, une obligation ou un seuil (« ${(texteSegment.get(s.id) ?? '').slice(0, 140)} »). Donne-lui une entrée et une règle, ou classe-le « effet » s'il change le droit sans rien calculer. S'il ne décide vraiment rien, explique-le dans sa raison et ajoute "${s.id}" à confirmations.`,
      )
  }

  // Test de lecture renforcé pour quelques motifs observés. Ce n'est pas un juge sémantique :
  // l'agent peut garder un effet, mais doit justifier concrètement cette décision et une autre famille la relit.
  for (const s of form.segments) {
    if (s.classe !== 'effet' || !motifCalculNonChiffre.test(texteSegment.get(s.id) ?? '')) continue
    const essais = form.exemples.filter(
      (e) => e.donnees.startsWith(`[${s.id}]`) && e.donnees.length >= 15 && e.resultat.length >= 2,
    )
    if (!confirmes.has(s.id) || s.raison.length < 40 || new Set(essais.map((e) => e.donnees)).size < 2)
      refuse(
        'EFFET_CALCUL_A_INSTRUIRE',
        `${s.id} contient une comparaison, cardinalité ou période potentiellement calculable. Ouvre une interface si elle permet de distinguer deux situations ; si tu maintiens « effet », explique en 40 caractères au moins pourquoi aucun calcul local ne serait licite, confirme ${s.id} et donne deux exemples distincts dont « donnees » commence par [${s.id}], avec leurs résultats. Un indice n'est pas une preuve de défaut.`,
      )
  }

  const usages = new Map(form.mesures.map((m) => [m.id, m]))
  for (const m of mesures) {
    const lu = usages.get(m.id)
    if (!lu) {
      refuse('MESURE_OUBLIEE', `${m.id} « ${m.texte} » (${m.segment}) n'est pas expliquée.`)
      continue
    }
    if (!USAGES.includes(lu.usage))
      refuse('USAGE_INVALIDE', `${m.id} : usage « ${lu.usage} » inconnu. Choix : ${USAGES.join(', ')}.`)
    if (lu.explication.length < 10)
      refuse('MESURE_VIDE', `${m.id} « ${m.texte} » : dis à quoi elle sert dans la règle.`)
    if (lu.usage !== 'hors_perimetre' && parId.get(m.segment)?.classe === 'hors_perimetre')
      refuse(
        'MESURE_INCOHERENTE',
        `${m.id} « ${m.texte} » sert à la règle, mais son segment ${m.segment} est classé hors_perimetre.`,
      )
  }
  // Un effet n'a ni entrée, ni règle, ni exemple à la borne : un montant ou un délai y perdrait tout contrôle.
  for (const m of mesures) {
    const usage = usages.get(m.id)?.usage
    if (parId.get(m.segment)?.classe === 'effet' && usage && CHIFFRES.includes(usage))
      refuse(
        'MESURE_INCOHERENTE',
        `${m.id} « ${m.texte} » (${usage}) sert à une règle, mais ${m.segment} est classé effet. Classe ce segment calculable.`,
      )
  }
  for (const id of usages.keys())
    if (!mesures.some((m) => m.id === id)) refuse('MESURE_INCONNUE', `${id} n'existe pas dans ce texte.`)
  if (URL_RE.test(JSON.stringify(form)))
    refuse('LIEN', "Retire les liens : la fiche ne cite que le texte de l'article.")
  return erreurs
}

const PORTEFEUILLES = new Set(
  'action affaires agriculture aménagement artisanat budget collectivités commerce communication consommation construction culture défense développement droits écologie économie éducation égalité emploi énergie enseignement environnement équipement famille finances fonction forêt formation industrie innovation intégration intérieur jeunesse justice logement mer mines outre-mer pêche personnes postes recherche santé sécurité solidarité solidarités sport sports télécommunications tourisme transports travail urbanisme vieillesse ville'.split(
    ' ',
  ),
)

/** Seuls mots admis derrière un portefeuille : « sécurité sociale », « formation professionnelle ». */
const PRECISIONS = new Set(
  'sociale sociales professionnelle supérieur publics publique étrangères territoriales maritimes alimentaire nationale civile durable familiales locales âgées handicapées'.split(
    ' ',
  ),
)

/**
 * Autorités d'une tutelle actuelle et sans condition : « est placé sous la tutelle des ministres chargés du logement et du
 * budget » donne « logement » et « budget ». Seule cette forme compte : au présent, des portefeuilles connus, et la phrase finit
 * avec la liste. Une date, une condition ou un mot inconnu font s'abstenir.
 */
export function autoritesDeTutelle(texte: string): string[] {
  const autorites = new Set<string>()
  const propre = texte.replace(/[’‘]/g, "'").replace(/\s+/g, ' ')
  for (const phrase of propre.split(/(?<=[.;]) (?=\p{Lu}|\d+°)/u)) {
    const [avant, apres, ...reste] = phrase.split(' sous la tutelle ')
    if (!avant || !apres || reste.length > 0) continue
    // La phrase commence par l'organisme : « En cas de… », « De 1990 à 2000, … » ou « Si… » font s'abstenir.
    if (
      avant.length > 600 ||
      !/^(?:(?:[IVX]+|\d+)[.°)] ?-? ?)?(?:l'|le |la |les |elle |elles |il |ils |cet |cette |ce )/iu.test(
        avant,
      )
    )
      continue
    const present =
      /(?<!\p{L})(?:est|sont) (?:[^:]*(?:administratif|commercial|publi(?:c|que)|nationale?),? )?placée?s?$/iu
    if (!present.test(avant)) continue
    const circonstance =
      /(?<!\p{L})(?:si|s'il|s'ils|lorsqu\p{L}*|quand|en cas|à compter|à titre|avant|après|depuis|pendant|durant|auparavant|anciennement|autrefois|été|était|étaient|fut|furent|sera|seront|serait|jusqu\p{L}*|transf\p{L}+|cess\p{L}+|dissou\p{L}+|peut|peuvent|sauf|(?:18|19|20)\d\d)(?![\p{L}\d])/iu
    if (circonstance.test(avant)) continue
    const liste = /^(?:conjointe )?(?:du|des) (ministres? chargée?s? [\p{L}' ,-]+)[.;]?\s*$/iu.exec(
      apres,
    )?.[1]
    if (!liste) continue
    const mots = liste
      .replace(/(?:(?:du|des) )?ministres? chargée?s? /giu, '')
      .split(/, et |, | et /u)
      .map((p) => /^(?:du |des |de la |de l'|d')([\p{L}-]+)(?: ([\p{L}-]+))?$/u.exec(p.trim()))
      .map((m) => (m && (!m[2] || PRECISIONS.has(m[2])) ? (m[1] ?? '').toLowerCase() : ''))
    if (mots.every((m) => PORTEFEUILLES.has(m))) for (const m of mots) autorites.add(m)
  }
  return [...autorites]
}

function controlerEffets(form: FicheForm, segments: Segment[]): Erreur[] {
  const erreurs: Erreur[] = []
  const refuse = (code: string, message: string) => erreurs.push({ code, message })
  const texteSegment = new Map(segments.map((s) => [s.id, s.texte]))
  const classes = new Map(form.segments.map((s) => [s.id, s.classe]))
  const effets = form.effets ?? []
  for (const [i, e] of effets.entries()) {
    const ou = `effets n° ${i + 1}`
    const texte = texteSegment.get(e.segment)
    if (texte === undefined) {
      refuse('EFFET_INVALIDE', `${ou} : cite un seul segment du texte.`)
      continue
    }
    if (classes.get(e.segment) === 'hors_perimetre')
      refuse('EFFET_INVALIDE', `${ou} : ${e.segment} a un effet, il ne peut pas être hors_perimetre.`)
    if (!GENRES.includes(e.genre))
      refuse('EFFET_INVALIDE', `${ou} : genre « ${e.genre} » inconnu. Choix : ${GENRES.join(', ')}.`)
    if (e.effet.length < 15) refuse('EFFET_INVALIDE', `${ou} : écris ce que le passage impose ou change.`)
    if (e.personnes.length < 3)
      refuse('EFFET_INVALIDE', `${ou} : dis qui est visé dans "personnes", avec les mots du texte.`)
    if (e.genre === 'extension' && e.articles.length === 0)
      refuse('EFFET_INVALIDE', `${ou} : recopie dans "articles" les dispositions que le passage étend.`)
    for (const a of e.articles)
      if (!estCitee(texte, a))
        refuse(
          'EFFET_INVALIDE',
          `${ou} : « ${a} » n'est pas dans ${e.segment}. Recopie les dispositions visées telles que le texte les nomme, y compris la formule groupée. Formulations reconnues : ${JSON.stringify(citationsLitterales(texte))}.`,
        )
  }
  for (const s of form.segments)
    if (s.classe === 'effet' && texteSegment.has(s.id) && !effets.some((e) => e.segment === s.id))
      refuse('EFFET_ABSENT', `${s.id} est classé « effet » : décris cet effet dans la liste "effets".`)
    else if (s.classe === 'effet') {
      const tutelle = autoritesDeTutelle(texteSegment.get(s.id) ?? '')
      const affectes = effets
        .filter((e) => e.segment === s.id && e.genre === 'affectation')
        .map((e) => e.personnes.toLowerCase())
      if (tutelle.some((a) => !affectes.some((p) => p.includes(a.toLowerCase()))))
        refuse(
          'TUTELLE_INCOMPLETE',
          `${s.id} place un organisme sous une tutelle : décris-la par un effet de genre « affectation » dont "personnes" nomme l'organisme et chaque ministre (${tutelle.join(', ')}), avec les mots du texte. Si le texte dit « conjointe », garde ce mot dans "effet".`,
        )
      const cites = new Set(
        effets.filter((e) => e.segment === s.id).flatMap((e) => e.articles.flatMap(articlesNommes)),
      )
      const plages = effets.filter((e) => e.segment === s.id).flatMap((e) => e.articles.flatMap(plagesCitees))
      for (const plage of plagesCitees(texteSegment.get(s.id) ?? ''))
        if (!plages.some((p) => p.join('|') === plage.join('|')))
          refuse(
            'PLAGE_NON_CONSERVEE',
            `${s.id} : conserve le renvoi groupé à la plage ${plage.join(' à ')} dans articles, tel que le texte le formule ; les bornes séparées ne couvrent pas les dispositions intercalaires.`,
          )
      const oublies = articlesNommes(texteSegment.get(s.id) ?? '').filter((a) => !cites.has(a))
      if (oublies.length > 0)
        refuse(
          'EFFET_INCOMPLET',
          `${s.id} nomme aussi ${oublies.join(', ')} : ajoute ces dispositions dans "articles" d'un effet, telles que le texte les écrit. Formulations reconnues : ${JSON.stringify(citationsLitterales(texteSegment.get(s.id) ?? ''))}.`,
        )
    }
  return erreurs
}

/**
 * Une durée reçue se compte en jours (ou semaines) ou en mois (ou années) : Catala n'ordonne pas les uns par rapport aux autres.
 * Seule compte l'unité annoncée comme telle, « en mois », « en mois ou en années », « nombre de jours ». « À compter du jour de la
 * notification » ou « moins de 18 ans » n'en sont pas une.
 */
export function uniteDeDuree(sens: string): 'jours' | 'mois' | null {
  const UNITE = '(?:jours?|semaines?|mois|trimestres?|semestres?|ans?|années?)'
  const annonces = sens.matchAll(
    new RegExp(
      `(?<![\\p{L}])(?:en|unités?\\s*:?|\\((?=jours|semaines|mois|trimestres|semestres|ans|années)|nombre (?:\\p{L}+ ){0,2}(?:de|d['’]))\\s*(${UNITE}(?:\\s*(?:,|ou|et|/)\\s*(?:en |de |d['’])?${UNITE})*)(?![\\p{L}])`,
      'giu',
    ),
  )
  const unites = [...annonces].map((m) => m[1] ?? '').join(' ')
  const jours = /jour|semaine/iu.test(unites)
  const mois = /mois|trimestre|semestre|(?<![\p{L}])an/iu.test(unites)
  return jours === mois ? null : jours ? 'jours' : 'mois'
}

export function controler(form: FicheForm, segments: Segment[], mesures: Mesure[]): Erreur[] {
  const erreurs = [...controlerClassement(form, segments, mesures), ...controlerEffets(form, segments)]
  const refuse = (code: string, message: string) => erreurs.push({ code, message })
  const texteSegment = new Map(segments.map((s) => [s.id, s.texte]))
  const usages = new Map(form.mesures.map((m) => [m.id, m]))
  const actifs = form.segments.filter((s) => estActif(s.classe))

  if (actifs.length === 0) {
    if (form.entrees.length + form.resultats.length + form.regles.length > 0)
      refuse(
        'INTERFACE_SANS_REGLE',
        'Aucun segment n’est classé calculable ou appreciation, mais tu donnes des entrées, résultats ou règles. Reclasse les segments concernés, ou vide ces listes.',
      )
    return erreurs
  }

  if (form.resultats.length === 0)
    refuse('SANS_RESULTAT', "Donne au moins un résultat : ce que l'article permet de décider ou de calculer.")
  if (form.entrees.length === 0)
    refuse('SANS_ENTREE', "Donne les entrées : les faits qu'il faut connaître pour appliquer l'article.")

  // Types et noms. Ceux que le serveur écrit lui-même ne sont pas disponibles.
  const connus = new Set<string>()
  const duServeur = new Set([
    'FaitDaté',
    ...form.resultats.map((r) => `Issue${nomType(r.nom)}`),
    // Quand l'agent déclare la lecture lui-même, le serveur n'écrit pas ce type : le nom reste libre.
    ...form.ambiguites.flatMap((_, i) => (entreeLecture(form, i).declaree ? [] : [`Lecture${i + 1}`])),
  ])
  for (const { nom, kind } of [
    ...form.enumerations.map((e) => ({ nom: e.nom, kind: 'énumération' })),
    ...form.structures.map((s) => ({ nom: s.nom, kind: 'structure' })),
  ]) {
    const propre = nomType(nom)
    if (!propre) refuse('NOM_INVALIDE', `Une ${kind} n'a pas de nom utilisable.`)
    else if (connus.has(propre)) refuse('NOM_DOUBLE', `Deux types portent le nom « ${propre} ».`)
    else if (duServeur.has(propre))
      refuse(
        'NOM_DOUBLE',
        `Le serveur crée déjà un type « ${propre} » : retire le tien s'il ne sert plus, ou renomme-le partout.`,
      )
    else connus.add(propre)
  }
  for (const e of form.enumerations)
    if (new Set(e.variantes.map((v) => nomType(v.nom)).filter(Boolean)).size < 2)
      refuse(
        'ENUM_COURTE',
        `L'énumération « ${e.nom} » doit avoir au moins deux variantes de noms différents.`,
      )
  for (const s of form.structures)
    if (s.champs.length === 0) refuse('STRUCTURE_VIDE', `La structure « ${s.nom} » n'a aucun champ.`)
  const choix = `booléen, argent, entier, décimal, date, durée, fait_date${connus.size ? `, ${[...connus].join(', ')}` : ''} (précédé de « liste » si besoin)`
  const verifieType = (
    ou: string,
    type: string,
    interdit?: string,
    champ?: { nom: string; sens: string },
  ) => {
    const lu = lireType(type, connus)
    if (!lu) refuse('TYPE_INVALIDE', `${ou} : type « ${type || '(vide)'} » inconnu. Choix : ${choix}.`)
    else if (interdit && lu.base === interdit)
      refuse('TYPE_RECURSIF', `${ou} : « ${interdit} » ne peut pas se contenir lui-même.`)
    if (lu && champ) {
      const infrajour = /(?:^|_)(?:heures?|minutes?|secondes?)(?:_|$)/iu.test(nomVariable(champ.nom))
      const unite =
        /^\s*(?:(?:le|la|un|une)\s+)?(?:nombre|quantité|durée)\s+(?:exacte?\s+)?(?:d['’]|en\s+)(?:heures?|minutes?|secondes?)\b/iu.test(
          champ.sens,
        )
      if (lu.base === 'durée' && (infrajour || unite))
        refuse(
          'DUREE_INFRAJOUR',
          `${ou} : le type durée Catala ne représente pas l’heure, la minute ni la seconde. Déclare une quantité entière ou décimale avec l’unité exacte dans sens ; ne convertis pas en jour civil.`,
        )
      if (
        (lu.base === 'date' || lu.base === FAIT_DATE) &&
        (/^\s*(?:la\s+)?date\s+et\s+heure/iu.test(champ.sens) ||
          /(?:^|_)date_et_heure(?:_|$)/iu.test(nomVariable(champ.nom)))
      )
        refuse(
          'DUREE_INFRAJOUR',
          `${ou} : le type ${type} ne contient pas l’heure. Déclare les faits et instants sur une échelle commune, ou explicite une donnée d’appréciation si elle seule est légalement disponible.`,
        )
    }
  }
  const noms = new Set<string>()
  for (const [liste, champs] of [
    ['entrée', form.entrees],
    ['résultat', form.resultats],
  ] as const)
    for (const c of champs) {
      const nom = nomVariable(c.nom)
      if (!nom) refuse('NOM_INVALIDE', `Une ${liste} n'a pas de nom.`)
      else if (nomReserve(c.nom)) refuse('NOM_RESERVE', motReserve(c.nom))
      else if (noms.has(nom)) refuse('NOM_DOUBLE', `« ${nom} » est donné deux fois.`)
      noms.add(nom)
      if (liste === 'entrée' && lireType(c.type, connus)?.base === 'durée' && !uniteDeDuree(c.sens))
        refuse(
          'DUREE_SANS_UNITE',
          `L'entrée « ${c.nom} » : dis dans « sens » en quoi cette durée se compte, « en jours » ou « en mois ou en années », jamais les deux. Catala s'arrête quand il compare des jours à des mois, et 90 jours ne font pas toujours trois mois. Si le texte fait courir la durée d'un événement, reçois plutôt les dates.`,
        )
      verifieType(`${liste} ${c.nom}`, c.type, undefined, c)
      if (c.sens.length < 10)
        refuse(
          'SENS_VIDE',
          `${liste} ${c.nom} : explique en une phrase ce que contient ce champ, avec son unité.`,
        )
    }
  for (const e of form.enumerations)
    for (const v of e.variantes) if (v.type) verifieType(`variante ${v.nom}`, v.type, nomType(e.nom), v)
  for (const s of form.structures) {
    const deja = new Set<string>()
    for (const c of s.champs) {
      const nom = nomVariable(c.nom)
      if (!nom) refuse('NOM_INVALIDE', `La structure « ${s.nom} » a un champ sans nom.`)
      else if (nomReserve(c.nom)) refuse('NOM_RESERVE', motReserve(c.nom))
      else if (deja.has(nom))
        refuse('NOM_DOUBLE', `Le champ « ${nom} » est donné deux fois dans la structure « ${s.nom} ».`)
      deja.add(nom)
      verifieType(`champ ${s.nom}.${c.nom}`, c.type, nomType(s.nom), c)
    }
  }

  // Couverture : chaque segment actif a une règle, chaque champ sert.
  const couverts = new Set(form.regles.flatMap((r) => r.segments))
  for (const s of actifs)
    if (!couverts.has(s.id))
      refuse('SEGMENT_SANS_REGLE', `${s.id} est classé ${s.classe}, mais aucune règle ne le cite.`)
  for (const [i, r] of form.regles.entries()) {
    if (r.si.length < 5 || r.alors.length < 5)
      refuse(
        'REGLE_VIDE',
        `Règle ${i + 1} : remplis « si » et « alors » avec les noms des entrées et des résultats.`,
      )
    for (const id of r.segments)
      if (!texteSegment.has(id)) {
        const mesure = mesures.find((m) => m.id === id)
        refuse(
          'SEGMENT_INCONNU',
          mesure
            ? `Règle ${i + 1} : ${id} est une mesure. Cite dans « segments » le segment qui la contient, ${mesure.segment}.`
            : `Règle ${i + 1} : le segment ${id} n'existe pas.`,
        )
      }
  }
  const contient = (textes: string[], nom: string) => {
    const cible = nomVariable(nom)
    if (!cible) return false
    // Les champs sont des identifiants : « montant » n'est pas « autre_montant ».
    // On accepte aussi la forme en mots séparés, notamment celle des anciennes fiches.
    const identifiant = new RegExp(
      `(?<![\\p{L}\\p{N}_])${cible.split('_').join('(?:_|[^\\p{L}\\p{N}_]+)')}(?![\\p{L}\\p{N}_])`,
      'iu',
    )
    return textes.some((t) => identifiant.test(t.normalize('NFC')))
  }
  const regles = form.regles.flatMap((r) => [r.si, r.alors, r.sauf ?? ''])
  // Le serveur fournit la date d'application et la consigne dit de n'écrire aucune règle pour elle : la citer ne coûte rien.
  for (const c of form.entrees)
    if (
      c.nom &&
      !nomReserve(c.nom) &&
      nomVariable(c.nom) !== 'date_d_application' &&
      !contient(regles, c.nom)
    )
      refuse(
        'ENTREE_INUTILE',
        `L'entrée « ${c.nom} » n'apparaît dans aucune règle : écris la règle qui l'utilise, ou retire-la.`,
      )
  for (const c of form.resultats)
    if (
      c.nom &&
      !nomReserve(c.nom) &&
      !contient(
        form.regles.map((r) => r.alors),
        c.nom,
      )
    )
      refuse(
        'RESULTAT_SANS_REGLE',
        `Le résultat « ${c.nom} » n'est donné par aucun « alors » : nomme-le dans la règle qui le fixe.`,
      )
  for (const c of form.entrees.filter((e) => estListe(e.type))) {
    const etat = `${nomVariable(c.nom)}_est_complète`
    const explicite = form.entrees.find((e) => nomVariable(e.nom) === etat)
    if (form.resultats.some((r) => nomVariable(r.nom) === etat))
      refuse('NOM_DOUBLE', `« ${etat} » est réservé à l'état de la liste « ${c.nom} » : renomme ce résultat.`)
    if (explicite && lireType(explicite.type, connus)?.base !== 'booléen')
      refuse('TYPE_INVALIDE', `« ${etat} » dit si la liste est complète : son type est booléen.`)
    if (!contient(regles, etat))
      refuse(
        'LISTE_SANS_ETAT',
        `Liste « ${c.nom} » : écris ce que devient le résultat quand « ${etat} » n'est pas vrai. Un total ou un maximum exact est alors une donnée manquante ; ce que les éléments reçus suffisent à établir reste certain.`,
      )
  }
  if (
    form.segments.some((s) => s.classe === 'appreciation') &&
    !form.entrees.some((c) => /^appr[ée]ciation/i.test(c.nom))
  )
    refuse(
      'APPRECIATION_ABSENTE',
      'Un segment est classé appreciation : ajoute une entrée dont le nom commence par « appréciation_ » pour la notion que le texte ne définit pas.',
    )

  // Exemples : ils forcent à penser aux bornes et aux données manquantes.
  for (const e of form.exemples) {
    if (!CAS.includes(e.cas))
      refuse('CAS_INVALIDE', `Exemple : cas « ${e.cas} » inconnu. Choix : ${CAS.join(', ')}.`)
    if (e.donnees.length < 5 || e.resultat.length < 2)
      refuse('EXEMPLE_VIDE', 'Un exemple doit donner ses données et son résultat.')
  }
  for (const cas of ['courant', 'inconnu', 'hors_champ'] as const)
    if (!form.exemples.some((e) => e.cas === cas))
      refuse(
        'EXEMPLE_MANQUANT',
        {
          courant: 'Ajoute un exemple « courant » avec des valeurs concrètes.',
          inconnu: 'Ajoute un exemple « inconnu » : une donnée manque. Que peut-on encore conclure ?',
          hors_champ: "Ajoute un exemple « hors_champ » : une situation que l'article ne règle pas.",
        }[cas],
      )
  const limites = form.exemples.filter((e) => e.cas === 'limite')
  for (const m of mesures) {
    const usage = usages.get(m.id)?.usage
    if (!usage || usage === 'hors_perimetre' || !(m.borne || usage === 'seuil' || usage === 'delai')) continue
    const essais = limites.filter((e) => e.mesures.includes(m.id))
    if (essais.length === 0) {
      refuse(
        'BORNE_SANS_EXEMPLE',
        `${m.id} « ${m.texte} » : ajoute un exemple « limite » exactement à cette borne, avec mesures ["${m.id}"].`,
      )
      continue
    }
    // Un montant ou un taux en chiffres se retrouve tel quel dans l'exemple. Un délai se vérifie avec des dates.
    const chiffre = valeurChiffree(m.texte)
    const attendu = nombres(chiffre ?? '')[0] ?? ''
    // Les taux s'écrivent en fraction : 105 % se lit aussi 1,05.
    const fraction = /%|pour cent/i.test(m.texte)
      ? String(Number((Number(attendu.replace(',', '.')) / 100).toFixed(8))).replace('.', ',')
      : attendu
    if (chiffre && !essais.some((e) => nombres(e.donnees).some((n) => n === attendu || n === fraction)))
      refuse(
        'BORNE_INEXACTE',
        `${m.id} « ${m.texte} » : l'exemple « limite » doit donner exactement la valeur ${chiffre} dans ses données.`,
      )
    if (usage === 'delai' && !essais.some((e) => /\d/.test(e.donnees)))
      refuse(
        'BORNE_INEXACTE',
        `${m.id} « ${m.texte} » : l'exemple « limite » doit donner les dates ou la durée en chiffres.`,
      )
  }

  // La date d'application choisit la version du texte : elle est toujours fournie.
  const dateInconnue =
    /date_d_application\s*(?:est|=|:)?\s*(?:inconnue|absente?|manquante|non[ _](?:reçue|renseignée|fournie|connue))(?![\p{L}\p{N}_])/iu
  if ([...regles, ...form.exemples.map((e) => e.donnees)].some((t) => dateInconnue.test(t)))
    refuse(
      'DATE_TOUJOURS_CONNUE',
      '« date_d_application » est toujours fournie : retire la règle ou l’exemple où elle est inconnue. Si le texte dépend d’une autre date, crée une entrée pour elle.',
    )
  for (const a of form.ambiguites) {
    const numero = form.ambiguites.indexOf(a) + 1
    if (!texteSegment.has(a.segment))
      refuse(
        'SEGMENT_INCONNU',
        `Ambiguïté ${numero} : « ${a.segment} » n'est pas un segment. Donne un seul identifiant, celui de la phrase qui se lit de deux façons.`,
      )
    const nomLecture = `appréciation_lecture_${numero}`
    let nommees: string[] = []
    const siennes = [...form.entrees, ...form.resultats].filter((c) => estLecture(c.nom, numero))
    if (siennes.length > 1 || form.resultats.some((c) => siennes.includes(c)))
      refuse('NOM_DOUBLE', `« ${nomLecture} » est une seule entrée, jamais un résultat : garde-la une fois.`)
    else if (siennes[0]) {
      const type = lireType(siennes[0].type, connus)
      const choix = form.enumerations.find((e) => nomType(e.nom) === type?.base)?.variantes ?? []
      const distincts = new Set(choix.map((v) => nomType(v.nom)).filter(Boolean)).size
      if (type?.liste || distincts !== a.lectures.length || choix.some((v) => v.type))
        refuse(
          'TYPE_INVALIDE',
          `« ${nomLecture} » : son type est une énumération avec une variante simple par lecture (${a.lectures.length} ici). Le plus simple : retire cette entrée, le serveur la crée.`,
        )
      nommees = choix.map((v) => nomType(v.nom))
      const decrites = a.lectures.map((l) => l.nom ?? '')
      if (
        nommees.length &&
        (nommees.some((nom) => !decrites.includes(nom)) || decrites.some((nom) => !nommees.includes(nom)))
      )
        refuse(
          'LECTURE_SANS_NOM',
          `Ambiguïté ${numero} : le « nom » de chaque lecture reprend exactement une variante de ton énumération (${nommees.join(', ')}).`,
        )
    } else {
      nommees = a.lectures.flatMap((l) => l.nom ?? [])
      if (nommees.length < a.lectures.length)
        refuse(
          'LECTURE_SANS_NOM',
          `Ambiguïté ${numero} : donne à chaque lecture un « nom » court, sans espace (par exemple « JourInclus » et « JourExclu »).`,
        )
      const prises = [
        ...form.enumerations.flatMap((e) => e.variantes.map((v) => nomType(v.nom))),
        ...VARIANTES_FAIT_DATE.map(([nom]) => nom as string),
        ...variantesDesResultats(form),
      ]
      const autres = form.ambiguites.flatMap((x) => (x === a ? [] : x.lectures.map((l) => l.nom)))
      for (const nom of nommees)
        if (nommees.filter((n) => n === nom).length > 1 || prises.includes(nom) || autres.includes(nom))
          refuse(
            'NOM_DOUBLE',
            `Ambiguïté ${numero} : le nom de lecture « ${nom} » sert déjà. Choisis-en un autre.`,
          )
    }
    // Le nom doit suivre l'entrée : « à qualifier (JourInclus ou JourExclu) » ne donne aucune réponse par lecture.
    const noms = nommees.join('|') || '(?!)'
    const choisies = new RegExp(
      `lecture[ _]${numero}\\s*(?:(?:est |vaut )?égale? à|est|vaut|={1,2}|:)?\\s*(?:Présent\\s*(?:(?:de|contenu)\\s*)?)?[«"'(]?\\s*((?:${noms})(?:\\s*[»"')]?\\s*(?:,|/|ou)\\s*[«"'(]?\\s*(?:${noms}))*)(?![\\p{L}\\p{N}_])`,
      'giu',
    )
    const employees = new Set(
      regles.flatMap((r) =>
        [...r.matchAll(choisies)].flatMap((m) => (m[1] ?? '').match(/[\p{L}\p{N}_]+/gu) ?? []),
      ),
    )
    const oubliees = nommees.filter((nom) => !employees.has(nom))
    if (!regles.some((r) => new RegExp(`lecture[ _]${numero}(?!\\d)`, 'i').test(r)))
      refuse(
        'LECTURE_SANS_EFFET',
        `Ambiguïté ${numero} : aucune règle ne dit ce que devient le résultat selon la lecture choisie. Le serveur fournit l'entrée « appréciation_lecture_${numero} ». Écris une règle par lecture (« si appréciation_lecture_${numero} est … »), et une règle « à qualifier » quand aucune n'est choisie.`,
      )
    else if (oubliees.length)
      refuse(
        'LECTURE_SANS_EFFET',
        `Ambiguïté ${numero} : aucune règle ne donne le résultat pour ${oubliees.map((n) => `« ${n} »`).join(', ')}. Écris une règle par lecture avec ce nom exact : « si ${nomLecture} est ${oubliees[0]} ».`,
      )
    const issues = new Set(a.lectures.map((l) => cle(l.resultat)).filter(Boolean))
    if (a.lectures.length < 2 || a.lectures.some((l) => !l.lecture || !l.exemple) || issues.size < 2)
      refuse(
        'AMBIGUITE_VIDE',
        `Ambiguïté sur ${a.segment} : donne au moins deux lectures, chacune avec un exemple, et des résultats différents. Si les résultats sont les mêmes, retire-la.`,
      )
  }
  // L'inverse : une règle qui s'appuie sur une lecture que la fiche ne déclare pas. Le lecteur n'en verrait pas la question.
  const inconnues = [
    ...new Set(
      regles
        .flatMap((r) =>
          [...r.matchAll(/(?<![\p{L}\p{N}_])appr[ée]ciation[ _]lecture[ _](\d+)(?![\p{L}\p{N}_])/giu)].map(
            (m) => Number(m[1]),
          ),
        )
        .filter((n) => n < 1 || n > form.ambiguites.length),
    ),
  ]
  if (inconnues.length)
    refuse(
      'LECTURE_SANS_AMBIGUITE',
      `Une règle emploie ${inconnues.map((n) => `« appréciation_lecture_${n} »`).join(', ')}, mais aucune ambiguïté ne porte ce numéro. Ajoute-la dans « ambiguites », avec son segment, sa question et ses lectures.`,
    )
  return erreurs
}

// ─── Écriture de la fiche ───────────────────────────────────────────────────────────────────────

export interface FicheRendue {
  path: string
  content: string
  /** `Nom@v1`, ou `null` pour un article hors périmètre. */
  interface: string | null
}

/**
 * Comment lire les règles ensemble. Sans cette convention, chaque règle devait répéter le hors champ et chaque inconnu,
 * et la relecture trouvait deux issues pour un même cas. Elle ne départage jamais deux réponses de l'article : deux
 * alinéas qui se contredisent restent un conflit visible (AGENTS.md §7).
 */
export const PRIORITES = [
  'Une donnée inconnue peut avoir n’importe laquelle de ses valeurs possibles. Un champ inconnu dans une ligne de liste aussi : la ligne peut alors remplir la condition ou non. Une condition est établie quand elle est vraie pour toutes : « A ou B » est établi dès que A est vrai, même si B est inconnu. « Sinon » demande une condition établie fausse. Une règle peut aussi tester l’état lui-même : « X est inconnu ».',
  'Un hors champ établi l’emporte sur toutes les autres règles, pour les résultats qu’il nomme.',
  'Une réponse est certaine quand elle reste la même pour toutes les valeurs possibles des données inconnues et pour toutes les lectures non choisies, champ et exclusions compris. Elle l’emporte alors sur « donnée manquante » et sur « à qualifier ». Une exclusion inconnue qui changerait la réponse l’empêche d’être certaine, même si une règle rédigée trop largement la donne.',
  'Sans réponse certaine : si l’issue dépend d’un fait inconnu, le résultat est « donnée manquante » ; si tous les faits utiles sont connus et que seule la lecture du texte la change, il est « à qualifier ».',
  'Deux règles qui donnent deux réponses différentes, toutes deux établies, se contredisent : c’est un conflit à signaler, aucune ne l’emporte.',
] as const

/** Ajoutée à la convention quand la fiche reçoit une liste. */
export const LISTES_RECUES =
  'Une liste non reçue est inconnue, jamais vide, même si son état « est_complète » est vrai. Un total exact, un maximum ou « aucun élément ne… » demandent une liste reçue et établie complète, sauf si les éléments connus et les limites du texte donnent déjà la même réponse quels que soient les éléments manquants : un taux plafonné à 100 % dont une ligne vaut 100 % a un maximum certain.'

/** Cas témoins de cette lecture, donnés aux agents qui rédigent, critiquent et traduisent. */
export const TEMOINS = [
  'exclusion établie, autres faits inconnus : l’exclusion décide ;',
  'action vraie, exclusion inconnue qui la ferait tomber : donnée manquante, jamais vrai ;',
  'le texte demande « A ou B », A vrai, B inconnu : la condition est remplie ;',
  'le texte demande « A ou B », A faux, B inconnu : donnée manquante, jamais faux ;',
  'lecture non choisie, les deux lectures donnent 1er mai et 2 mai : à qualifier ; au 10 mai, les deux donnent « dépassé » : dépassé ;',
  'deux alinéas imposent deux montants différents dans le même cas : conflit à signaler, pas de choix.',
] as const

/** Même normalisation que le nom écrit dans la fiche : accents, espaces et séparateurs répétés ne comptent pas. */
const estLecture = (nom: string, numero: number) => cle(nomVariable(nom)) === `appreciation_lecture_${numero}`

/** Entrée qui reçoit la lecture choisie. Quand l'agent l'a déclarée avec ses propres variantes, le serveur la garde. */
function entreeLecture(form: FicheForm, i: number): { nom: string; declaree: boolean } {
  const sienne = form.entrees.find((e) => estLecture(e.nom, i + 1))
  return sienne
    ? { nom: nomVariable(sienne.nom), declaree: true }
    : { nom: `appréciation_lecture_${i + 1}`, declaree: false }
}

const phrase = (t: string) => (/[.!?…]$/.test(t) ? t : `${t}.`)

export function rendre(
  source: ArticleSource,
  form: FicheForm,
  options: {
    pris: (nom: string) => boolean
    /** Un type de cette déclaration existe déjà ailleurs : toute l'interface change alors de préfixe. */
    collision?: (declaration: string) => boolean
    provenance: string
    /** Fiche qui en remplace une autre : version à écrire et défaut corrigé. */
    revision?: { version: number; motif: string }
    /** Les versions réellement visées par les liens LEGI. Absent : aucune disposition visée n’est résolue. */
    cibles?: Cible[]
  },
): FicheRendue {
  const version = options.revision?.version ?? 1
  const segments = decouper(source.html)
  const mesures = relever(segments)
  const actif = !sansInterface(form)
  const effets = form.effets ?? []
  // Le guichet lit le mot « calculable » pour ouvrir une traduction : il n'apparaît que là où il est vrai.
  const neutre = (t: string) =>
    t
      .replace(/\bcalculables?\b/gi, 'chiffrable')
      .replace(/entr[ée]es? d['’]appr[ée]ciation/gi, 'appréciation')
      .replace(/appr[ée]ciation_(?=[\p{L}\p{N}_])/giu, 'appréciation ')
  const code = Object.values(CODES).find((c) => c.id === source.textId)
  const out: string[] = [
    `# Article ${source.num ?? source.legiarti} (${code?.title ?? 'Texte officiel'})`,
    '',
    `Source [LEGI ${source.legiarti}](${legifranceArticleUrl(source.legiarti)}), version applicable du ${source.dateDebut}${
      source.dateFin && !source.dateFin.startsWith('2999')
        ? ` (jusqu'au ${source.dateFin})`
        : ' (sans date de fin connue)'
    }.`,
    '',
  ]
  if (source.sections.length)
    out.push(
      `Hiérarchie LEGI : ${source.sections
        .join(' > ')
        .replace(/\s+/g, ' ')
        .replace(/[.\s]+$/, '')}.`,
      '',
    )
  out.push(
    `Empreinte normalisée SHA-256 \`${source.sha256}\`.`,
    '',
    `> ${normalizeLegalText(source.text)}`,
    '',
  )
  if (source.nota) out.push('### Note LEGI (hors empreinte)', '', normalizeLegalText(source.nota), '')

  if (options.revision)
    out.push(
      `## Motif de la v${version}`,
      '',
      `Cette fiche remplace la v${version - 1}, qui reste intacte. Changement par rapport à la v${version - 1} : ${phrase(texteDe(options.revision.motif))}`,
      '',
    )
  let id: string | null = null
  out.push('## Interface proposée', '')
  if (!actif) {
    out.push(
      effets.length
        ? "Aucune interface proposée : l'article ne calcule rien. Il pose des règles non chiffrées, décrites plus bas."
        : "Aucune interface proposée : l'article est entièrement hors périmètre, comme l'explique le classement.",
      '',
    )
  } else {
    const court = nomInterface(source, options.pris)
    const scope = options.collision?.(declaration(court, form).join('\n'))
      ? nomInterface(source, () => true)
      : court
    id = `${scope}@v${version}`
    out.push(`\`${id}\``, '', '```catala', ...declaration(scope, form), '```', '')
    out.push(
      "Toute entrée, sauf `date_d_application`, peut être inconnue : `Absent` signifie « donnée non connue », jamais « non ». Un fait daté distingue le fait accompli, le fait qui n'a pas eu lieu, le fait accompli à une date inconnue et le fait dont on ignore s'il a eu lieu (`FaitNonRenseigné`). Chaque résultat distingue la valeur déterminée, le cas que l'article ne règle pas (`HorsChamp`), la donnée manquante (`DonnéeManquante`) et le cas que le texte ne tranche pas (`ÀQualifier`).",
      '',
      '### Entrées',
      '',
      // La traduction porte la même borne en assertion : sans cette ligne, la relecture demandait une règle pour ce cas.
      `- \`date_d_application\` : date à laquelle le texte est appliqué. Cette fiche ne vaut que pour la version du ${source.dateDebut} : une date antérieure${
        source.dateFin && !source.dateFin.startsWith('2999') ? `, ou à partir du ${source.dateFin},` : ''
      } est refusée et ne donne aucun résultat.`,
      ...form.entrees
        .filter((c) => nomVariable(c.nom) !== 'date_d_application')
        .map((c) => `- \`${nomVariable(c.nom)}\` : ${phrase(c.sens)}`),
      ...listesRecues(form).map(
        (nom) =>
          `- \`${nom}_est_complète\` : la liste contient tous les éléments concernés, sans doublon. Sinon, un résultat qui dépend de l'ensemble de la liste est une donnée manquante.`,
      ),
      '',
      '### Résultats',
      '',
      ...form.resultats.map((c) => `- \`${nomVariable(c.nom)}\` : ${phrase(c.sens)}`),
      '',
    )
    const notes = [
      ...form.enumerations.flatMap((e) =>
        e.variantes
          .filter((v) => v.sens)
          .map((v) => `- ${nomType(e.nom)}, ${nomType(v.nom)} : ${phrase(v.sens)}`),
      ),
      ...form.structures.flatMap((s) =>
        s.champs
          .filter((c) => c.sens)
          .map((c) => `- ${nomType(s.nom)}, \`${nomVariable(c.nom)}\` : ${phrase(c.sens)}`),
      ),
    ]
    if (notes.length) out.push('### Types', '', ...notes, '')
  }

  out.push('## Classement des alinéas', '')
  const appreciations = form.entrees
    .map((e) => nomVariable(e.nom))
    .filter((n) => n.startsWith('appréciation_') && !form.ambiguites.some((_, i) => estLecture(n, i + 1)))
  if (actif && appreciations.length)
    out.push(
      `Les appréciations suivantes sont reçues en entrée : ${appreciations.map((n) => `\`${n}\``).join(', ')}.`,
      '',
    )
  if (form.ambiguites.length)
    out.push(
      `Le choix entre les lectures possibles est reçu en entrée : ${form.ambiguites.map((_, i) => `\`${entreeLecture(form, i).nom}\``).join(', ')}. \`Absent\` signifie « lecture non choisie » : la sortie est alors à qualifier si les lectures divergent.`,
      '',
    )
  const classes = new Map(form.segments.map((s) => [s.id, s]))
  const libelle = {
    calculable: 'calculable',
    appreciation: "entrée d'appréciation",
    effet: 'règle non chiffrée',
    hors_perimetre: 'hors périmètre',
  }
  for (const s of segments) {
    const c = classes.get(s.id)
    if (!c) continue
    const raison = estActif(c.classe) ? c.raison : neutre(c.raison)
    out.push(
      `- **${s.id}, ${libelle[c.classe]}.** « ${s.texte.length > 220 ? `${s.texte.slice(0, 217)}…` : s.texte} » ${phrase(raison)}`,
    )
  }
  out.push('')

  if (effets.length) {
    out.push('## Règles non chiffrées et renvois', '')
    for (const e of effets) {
      const vises = e.articles.map((a) => {
        const texte = segments.find((s) => s.id === e.segment)?.texte ?? ''
        const cibles = articlesNommes(a).map((n) => {
          const cible = resoudre(n, texte, source.textId, options.cibles ?? [])
          if (cible?.integriteIncertaine)
            return `${n} : renvoi non résolu (empreinte ou texte de ${cible.legiarti} incohérent)`
          if (
            cible &&
            subdivisionTemporelleALire(n, texte, source.dateDebut, cible.dateProjection ?? cible.dateDebut)
          )
            return n + ' : renvoi non résolu (identité temporelle de subdivision à vérifier)'
          if (cible?.horsProjection)
            return `${n} : renvoi non résolu (lien LEGI vers ${cible.legiarti}, version du ${cible.dateDebut ?? 'jour inconnu'}, ${cible.projectionIncertaine ? 'validité à la projection inconnue' : 'non en vigueur à la projection'})`
          return cible
            ? `${cible.num} = ${cible.legiarti}${cible.dateDebut ? `, version du ${cible.dateDebut}` : ''}`
            : `${n} : renvoi non résolu`
        })
        const plage = plagesCitees(a).length
          ? ' ; plage non résolue dans son ensemble (articles intercalaires et versions à établir)'
          : ''
        return `« ${a} » (${cibles.length ? cibles.join(' ; ') : 'renvoi non résolu'}${plage})`
      })
      out.push(
        `- **${e.segment}, ${e.genre}.** Personnes : ${phrase(neutre(e.personnes))} Condition : ${phrase(neutre(e.condition) || 'aucune écrite dans ce passage')} Effet : ${phrase(neutre(e.effet))}${vises.length ? ` Dispositions visées : ${vises.join(', ')}.` : ''}`,
      )
    }
    out.push('')
  }

  if (!actif && form.exemples.length) {
    out.push('## Exemples de classement', '')
    for (const e of form.exemples) out.push(`- ${e.cas} : ${neutre(e.donnees)} → ${neutre(e.resultat)}`)
    out.push('')
  }

  if (mesures.length) {
    const lus = new Map(form.mesures.map((m) => [m.id, m]))
    out.push('## Montants, taux, délais et dates du texte', '')
    for (const m of mesures) {
      const lu = lus.get(m.id)
      if (lu)
        out.push(
          `- ${m.id}, « ${m.texte} » (${m.segment}), ${lu.usage.replace('_', ' ').replace('hors perimetre', 'sans effet sur la règle')} : ${phrase(lu.explication)}`,
        )
    }
    out.push('')
  }

  if (actif) {
    out.push(
      '## Règles',
      '',
      'Lecture des règles :',
      '',
      ...[...PRIORITES, ...(form.entrees.some((c) => estListe(c.type)) ? [LISTES_RECUES] : [])].map(
        (p) => `- ${p}`,
      ),
      '',
    )
    for (const [i, r] of form.regles.entries())
      out.push(
        `${i + 1}. (${r.segments.join(', ')}) Si ${r.si.replace(/^si\s+/i, '')}, alors ${phrase(r.alors.replace(/^alors\s+/i, ''))}${r.sauf ? ` Sauf : ${phrase(r.sauf)}` : ''}`,
      )
    out.push('', '## Exemples', '')
    for (const e of form.exemples)
      out.push(
        `- ${e.cas.replace('_', ' ')}${e.mesures.length ? ` (${e.mesures.join(', ')})` : ''} : ${phrase(e.donnees)} Résultat : ${phrase(e.resultat)}`,
      )
    out.push('')
    for (const a of form.ambiguites) {
      out.push(`### Candidat AMBIGUITE : ${a.question}`, '', `Segment ${a.segment}.`, '')
      for (const l of a.lectures)
        out.push(
          `- ${l.nom ? `\`${l.nom}\` : ` : ''}${phrase(l.lecture)} Exemple : ${phrase(l.exemple)} Résultat : ${phrase(l.resultat)}`,
        )
      out.push('')
    }
  }
  out.push('## Provenance', '', options.provenance, '')
  return {
    path: `corpus/analyses/${source.legiarti}${version > 1 ? `.v${version}` : ''}.md`,
    content: out.join('\n'),
    interface: id,
  }
}

const estListe = (type: string) => /^(?:optionnel(?:le)?\s+(?:de\s+)?)?liste\b/i.test(type.trim())
/** Listes reçues dont le serveur déclare l'état « complète ». Un champ explicite du même nom est réutilisé. */
function listesRecues(form: FicheForm): string[] {
  const explicites = new Set(form.entrees.map((c) => nomVariable(c.nom)))
  return form.entrees
    .filter((c) => estListe(c.type))
    .map((c) => nomVariable(c.nom))
    .filter((nom) => !explicites.has(`${nom}_est_complète`))
}

/** Déclaration Catala : noms préfixés, inconnu et hors champ ajoutés à chaque champ. */
export function declaration(scope: string, form: FicheForm): string[] {
  const connus = new Set([
    ...form.enumerations.map((e) => nomType(e.nom)),
    ...form.structures.map((s) => nomType(s.nom)),
  ])
  const champs = [
    ...form.entrees,
    ...form.resultats,
    ...form.structures.flatMap((s) => s.champs),
    ...form.enumerations.flatMap((e) =>
      e.variantes.map((v) => ({ nom: v.nom, type: v.type ?? '', sens: '' })),
    ),
  ]
  const faitDate = champs.some((c) => c.type && lireType(c.type, connus)?.base === FAIT_DATE)
  const nomme = (t: TypeLu) =>
    t.base === FAIT_DATE ? `${scope}FaitDaté` : t.primitif ? t.base : `${scope}${t.base}`
  const contenu = (type: string) => {
    const t = lireType(type, connus) ?? { liste: false, base: 'booléen', primitif: true }
    return { t, texte: `${t.liste ? 'liste de ' : ''}${nomme(t)}` }
  }
  /** Une donnée reçue peut toujours être inconnue. Un fait daté porte déjà cet état. */
  const recu = (type: string) => {
    const { t, texte } = contenu(type)
    return t.base === FAIT_DATE && !t.liste ? texte : `optionnel de ${texte}`
  }
  // Les variantes du serveur sont prises d'avance : celles de l'agent reçoivent un suffixe en cas de rencontre.
  const variantes = new Set<string>([
    ...variantesDesResultats(form),
    // Déclarées par l'agent, elles sont déjà dans ses énumérations : les réserver les ferait renommer.
    ...form.ambiguites.flatMap((a, i) =>
      entreeLecture(form, i).declaree
        ? []
        : a.lectures.map((l, j) => l.nom ?? `Lecture${i + 1}Choix${j + 1}`),
    ),
  ])
  const variante = (nom: string, type: string) => {
    let unique = variantes.has(nom) ? `${nom}${type}` : nom
    for (let n = 2; variantes.has(unique); n++) unique = `${nom}${type}${n}`
    variantes.add(unique)
    return unique
  }

  const out: string[] = []
  if (faitDate) {
    out.push(`déclaration énumération ${scope}FaitDaté:`)
    for (const [nom, suite] of VARIANTES_FAIT_DATE) out.push(`  -- ${variante(nom, 'FaitDaté')}${suite}`)
    out.push('')
  }
  for (const e of form.enumerations) {
    out.push(`déclaration énumération ${scope}${nomType(e.nom)}:`)
    for (const nom of new Set(e.variantes.map((v) => nomType(v.nom)).filter(Boolean))) {
      const type = e.variantes.find((v) => nomType(v.nom) === nom)?.type
      out.push(`  -- ${variante(nom, nomType(e.nom))}${type ? ` contenu ${contenu(type).texte}` : ''}`)
    }
    out.push('')
  }
  for (const s of form.structures) {
    out.push(`déclaration structure ${scope}${nomType(s.nom)}:`)
    for (const c of s.champs) out.push(`  donnée ${nomVariable(c.nom)} contenu ${recu(c.type)}`)
    out.push('')
  }
  const resultats = form.resultats.map((c) => ({ ...c, propre: nomVariable(c.nom), court: nomType(c.nom) }))
  for (const r of resultats) {
    out.push(`déclaration énumération ${scope}Issue${r.court}:`)
    out.push(`  -- ${r.court}Déterminé contenu ${contenu(r.type).texte}`)
    out.push(`  -- ${r.court}HorsChamp`)
    out.push(`  -- ${r.court}DonnéeManquante`)
    out.push(`  -- ${r.court}ÀQualifier`)
    out.push('')
  }
  if (form.ambiguites.length) {
    form.ambiguites.forEach((a, i) => {
      if (entreeLecture(form, i).declaree) return
      out.push(`déclaration énumération ${scope}Lecture${i + 1}:`)
      a.lectures.forEach((l, j) => {
        out.push(`  -- ${l.nom ?? `Lecture${i + 1}Choix${j + 1}`}`)
      })
      out.push('')
    })
  }
  out.push(`déclaration champ d'application ${scope}:`, '  entrée date_d_application contenu date')
  for (const c of form.entrees) {
    const nom = nomVariable(c.nom)
    if (nom !== 'date_d_application') out.push(`  entrée ${nom} contenu ${recu(c.type)}`)
  }
  // Une liste reçue peut être partielle : sans cet état, un maximum ou une somme se tromperait en silence.
  for (const nom of listesRecues(form)) out.push(`  entrée ${nom}_est_complète contenu optionnel de booléen`)
  form.ambiguites.forEach((_, i) => {
    const { nom, declaree } = entreeLecture(form, i)
    if (!declaree) out.push(`  entrée ${nom} contenu optionnel de ${scope}Lecture${i + 1}`)
  })
  for (const r of resultats) out.push(`  résultat ${r.propre} contenu ${scope}Issue${r.court}`)
  return out
}

// Signalements structurés et indices de lecture : le diagnostic n'est jamais une preuve mécanique.
export { GENRES_ALERTE, indicesContrat, lireAlerteContrat, MOTIFS_ALERTE } from './fiche-alerte.ts'
