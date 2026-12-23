#!/usr/bin/env bun
/**
 * Compare chaque certificat du noyau à l'ancienne fiche et à l'ancienne traduction du même article. Lecture seule : ni
 * `certificats/` ni `corpus/` ne changent. La comparaison porte sur les constantes et sur la version du texte, jamais sur
 * les règles : des valeurs identiques ne disent rien de leur équivalence.
 *
 *   bun scripts/noyau-comparer.ts              écrit `replications/noyau/comparaison.json`
 *   bun scripts/noyau-comparer.ts --verifier   échoue si ce fichier n'est plus à jour
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { CODES, normalizeLegalText, sha256Hex } from '../packages/core/src/legi.ts'
import type { Certificat } from '../packages/noyau/src/certificat.ts'
import type { Mesure, Primitive, Unite } from '../packages/noyau/src/ir.ts'

const RACINE = resolve(import.meta.dir, '..')
export const SORTIE = 'replications/noyau/comparaison.json'

export const AVERTISSEMENT =
  "Comparaison mécanique des constantes et de la version. Elle porte sur un ensemble de constantes : deux valeurs interverties ou répétées ne sont pas vues. Des valeurs identiques ne disent rien de l'équivalence des règles. « Non comparable » n'est pas un accord."

export type Verdict =
  | 'valeurs_identiques'
  | 'valeur_absente_de_l_ancienne'
  | 'constante_en_plus_dans_l_ancienne'
  | 'fiche_seule'
  | 'non_comparable'

/** Constante dans l'unité entière du noyau. `entier` : un nombre Catala nu, dont le code ne dit pas l'unité. */
export interface Constante {
  valeur: number
  unite: Unite | 'entier' | 'date'
}
/** Littéral de l'ancienne. `valeur` est `null` s'il n'a pas d'entier exact dans son unité : rien n'est arrondi. */
export type Litteral = Constante | { valeur: null; unite: Constante['unite']; ecrit: string }

const MOTIF_NOMBRE = String.raw`\d{1,3}(?: \d{3})+(?:[,.]\d+)?|\d+(?:[,.]\d+)?`
const LITTERAL = new RegExp(
  String.raw`(?<![\p{L}\p{N}_])(${MOTIF_NOMBRE})(?![\p{L}\p{N}_])(?: ?(€|%)| (jour|mois|an)(?![\p{L}\p{N}_]))?`,
  'gu',
)
/** Un « - » placé là où aucune valeur ne le précède est un signe, pas une soustraction. */
const SIGNE_MOINS =
  /(?:^|[(=<>+\-*/:,;[{]|(?<![\p{L}\p{N}_])(?:à|alors|sinon|de|et|ou|que|contenu))\s*-[\s(]*$/u

/** `nombre` × 10^`rang`, seulement si le résultat est un entier exact. */
function exact(nombre: string, rang: number): number | null {
  const [entiere = '', fraction = ''] = nombre.replaceAll(' ', '').split(/[,.]/)
  if (/[1-9]/.test(fraction.slice(rang))) return null
  const x = Number(entiere + fraction.slice(0, rang).padEnd(rang, '0'))
  return Number.isSafeInteger(x) ? x : null
}

/** La borne de version d'une traduction : `assertion date_d_application >= |date du certificat|`. */
const BORNE = /(?<![\p{L}\p{N}_])assertion\s+date_d_application\s*(?:>=|<=|<|>)\s*\|(\d{4}-\d{2}-\d{2})\|/gu

/**
 * Constantes écrites dans du Catala sans commentaires. Seule la borne de version, à une date du certificat (`versions`), est
 * écartée. Toute autre date est une constante, notée AAAAMMJJ.
 */
export function constantes(code: string, versions: string[] = []): Litteral[] {
  const dates: Litteral[] = []
  const sans = code
    .replace(BORNE, (tout, d: string) => (versions.includes(d) ? ' ' : tout))
    .replace(/\|(\d{4}-\d{2}-\d{2})\|/g, (_, d: string) => {
      dates.push({ valeur: Number(d.replaceAll('-', '')), unite: 'date' })
      return ' '
    })
  const nombres = [...sans.matchAll(LITTERAL)].map((m): Litteral => {
    const [ecrit, nombre = '', signe, duree] = m
    const [unite, rang]: [Constante['unite'], number] =
      signe === '€'
        ? ['centime', 2]
        : signe === '%'
          ? ['millionième', 4]
          : duree
            ? [duree as Unite, 0]
            : /[,.]/.test(nombre)
              ? ['millionième', 6]
              : ['entier', 0]
    const valeur = SIGNE_MOINS.test(sans.slice(0, m.index)) ? null : exact(nombre, rang)
    return valeur === null ? { valeur, unite, ecrit } : { valeur, unite }
  })
  // Tout chiffre appartient à un nombre lu ou à un nom. Un seul qui échappe interdit de conclure à un accord.
  const reste = sans.replace(LITTERAL, ' ').replace(/[\p{L}_][\p{L}\p{N}_]*/gu, ' ')
  const perdus = (reste.match(/\S*\p{N}\S*/gu) ?? []).map(
    (ecrit): Litteral => ({ valeur: null, unite: 'entier', ecrit }),
  )
  return [...dates, ...nombres, ...perdus]
}

/**
 * Section d'un article : de son titre au prochain titre qui porte un autre LEGIARTI, quel que soit son rang, ou à la fin du
 * fichier. Le code placé avant le premier article lui est aussi compté : il peut porter une constante.
 */
export function section(fichier: string, legiarti: string): { prose: string; code: string } | null {
  const prose: string[] = []
  const code: string[] = []
  let article: string | null = null
  let trouve = false
  let bloc: 'catala' | 'autre' | null = null
  for (const ligne of fichier.split('\n')) {
    if (ligne.startsWith('```')) {
      bloc = bloc ? null : ligne.startsWith('```catala') ? 'catala' : 'autre'
      continue
    }
    const titre = bloc ? null : /^#+ .*\|(LEGIARTI\d{12})/.exec(ligne)
    if (titre) {
      article = titre[1] as string
      trouve ||= article === legiarti
    }
    if (bloc === 'catala' && (article === null || article === legiarti)) code.push(ligne)
    else if (!bloc && !titre && article === legiarti) prose.push(ligne)
  }
  return trouve ? { prose: prose.join('\n'), code: code.join('\n') } : null
}

/** Retire les commentaires et les champs d'application `#[test]`, déclaration et corps. */
export function sansTests(code: string): string {
  // Un bloc commence à son mot-clé, quel que soit le retrait, ou à toute ligne sans retrait.
  const blocs: { test: boolean; lignes: string[] }[] = []
  let test = false
  for (const brute of code.split('\n')) {
    if (/^\s*#\[test\]/.test(brute)) test = true
    const ligne = brute.replace(/#.*$/, '')
    if (/^(?:\S|\s+(?:déclaration|champ d'application)(?![\p{L}\p{N}_]))/u.test(ligne)) {
      blocs.push({ test, lignes: [ligne] })
      test = false
    } else if (blocs.length) blocs.at(-1)?.lignes.push(ligne)
    else blocs.push({ test: false, lignes: [ligne] })
  }
  const nom = (l: string) => /champ d'application ([\p{L}\p{N}_]+)/u.exec(l)?.[1]
  const essais = new Set(blocs.filter((b) => b.test).map((b) => nom(b.lignes[0] as string)))
  return blocs
    .filter((b) => {
      const n = nom(b.lignes[0] as string)
      return !b.test && !(n && essais.has(n))
    })
    .flatMap((b) => b.lignes)
    .join('\n')
}

const cle = (c: Constante) => `${c.valeur} ${c.unite}`
const uniques = (l: Constante[]) =>
  [...new Map(l.map((c) => [cle(c), c])).values()].sort(
    (a, b) => a.unite.localeCompare(b.unite) || a.valeur - b.valeur,
  )
/** Unités que Catala écrit avec un nombre nu. */
const SANS_SIGNE = new Set<Unite>(['jour', 'mois', 'an', 'heure', 'point', 'unité', 'classe'])

/** Forme connue d'une donnée du certificat : une valeur simple, un objet aux champs connus, ou une liste. */
type Forme = 'simple' | { [champ: string]: Forme } | [Forme]
const PASSAGE: Forme = { debut: 'simple', fin: 'simple' }
const MESURE: Forme = { valeur: 'simple', unite: 'simple', passage: PASSAGE }
const DESIGNATION: Forme = {
  texte: 'simple',
  passage: PASSAGE,
  renvois: [{ num: 'simple', code: 'simple', passage: PASSAGE, liste: 'simple' }],
}
/** Champs connus de chaque primitive. Un champ de plus, à tout niveau, peut porter une constante : il interdit de conclure. */
const CHAMPS: Record<Primitive['genre'], { [champ: string]: Forme }> = {
  valeur_fixée: { objet: DESIGNATION, mesure: MESURE },
  limite: { objet: DESIGNATION, sens: 'simple', mesure: MESURE },
  peine: { faits: DESIGNATION, emprisonnement: MESURE, amende: MESURE, classe: MESURE },
  délai: {
    depart: DESIGNATION,
    acte: DESIGNATION,
    mesure: MESURE,
    depart_discute: 'simple',
    exception: { circonstance: DESIGNATION, mesure: MESURE, passage: PASSAGE },
    exclusion: DESIGNATION,
  },
  autorisation: { acte: DESIGNATION, circonstance: DESIGNATION, prealables: [DESIGNATION] },
  élection: { fonction: DESIGNATION, tours_absolus: 'simple' },
  sans_calcul: { motif: 'simple' },
}

/** Tout ce qui s'écarte de la forme connue, avec son chemin. `null` est admis partout : la donnée est absente du texte. */
function ecartsDeForme(x: unknown, forme: Forme, ou: string): string[] {
  if (x === null || x === undefined) return []
  if (forme === 'simple') return typeof x === 'object' ? [`donnée inconnue dans ${ou}`] : []
  if (Array.isArray(forme))
    return Array.isArray(x) ? x.flatMap((y) => ecartsDeForme(y, forme[0], ou)) : [`liste attendue dans ${ou}`]
  if (typeof x !== 'object' || Array.isArray(x)) return [`objet attendu dans ${ou}`]
  return Object.entries(x).flatMap(([champ, y]) =>
    Object.hasOwn(forme, champ)
      ? ecartsDeForme(y, forme[champ] as Forme, `${ou}.${champ}`)
      : [`champ inconnu « ${champ} » de ${ou}`],
  )
}

function mesures(p: Primitive): (Mesure | Constante | null)[] {
  switch (p.genre) {
    case 'valeur_fixée':
    case 'limite':
      return [p.mesure]
    case 'peine':
      return [p.emprisonnement, p.amende, p.classe]
    case 'délai':
      return p.exception ? [p.mesure, p.exception.mesure] : [p.mesure]
    case 'élection':
      return [{ valeur: p.tours_absolus, unite: 'unité' }]
    case 'autorisation':
    case 'sans_calcul':
      return []
  }
}

const UNITES: Record<Unite, true> = {
  centime: true,
  millionième: true,
  jour: true,
  mois: true,
  an: true,
  heure: true,
  point: true,
  unité: true,
  classe: true,
}

/** Toutes les constantes du certificat, et ce que le comparateur ne sait pas y lire, à tous les niveaux. */
export function constantesDuCertificat(primitives: Primitive[]) {
  const lues: Constante[] = []
  const inconnus: string[] = []
  for (const p of primitives) {
    if (!Object.hasOwn(CHAMPS, p.genre)) {
      inconnus.push(`primitive inconnue « ${p.genre} »`)
      continue
    }
    const ou = `« ${p.genre} »`
    inconnus.push(...ecartsDeForme(p, { genre: 'simple', passage: PASSAGE, ...CHAMPS[p.genre] }, ou))
    for (const m of mesures(p)) {
      if (!m) continue
      if (!Number.isSafeInteger(m.valeur) || !Object.hasOwn(UNITES, m.unite))
        inconnus.push(`mesure illisible de ${ou} : ${m.valeur} ${m.unite}`)
      lues.push({ valeur: m.valeur, unite: m.unite })
    }
  }
  return { lues, inconnus }
}

export function comparerConstantes(certificat: Constante[], ancienne: Constante[]) {
  const anciennes = uniques(ancienne)
  const presentes = new Set(anciennes.map(cle))
  const certifiees = uniques(certificat)
  const connues = new Set(certifiees.map(cle))
  const absentes: Constante[] = []
  const unite_non_etablie: Constante[] = []
  for (const c of certifiees) {
    // Un nombre nu n'établit aucune unité : ni un décompte, ni des jours, des mois ou des années.
    if (presentes.has(cle(c))) continue
    // Catala n'a pas de littéral de classe : sans nombre, elle peut être écrite dans un nom, qui n'est pas lu.
    if (
      c.unite === 'classe' ||
      (SANS_SIGNE.has(c.unite as Unite) && anciennes.some((a) => a.unite === 'entier'))
    )
      unite_non_etablie.push(c)
    else absentes.push(c)
  }
  // Aucune constante n'est ignorée : ni 0, ni 1, ni le nombre nu d'une unité non établie.
  const en_plus = anciennes.filter((a) => !connues.has(cle(a)))
  return { absentes, unite_non_etablie, en_plus }
}

/** Le texte du certificat figure-t-il, à l'identique, en paragraphes consécutifs sous le titre ? */
export function texteIdentique(prose: string, empreinte: string): boolean {
  const paragraphes = prose
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
  return paragraphes.some((_, i) =>
    paragraphes
      .slice(i)
      .some(
        (_, n) => sha256Hex(normalizeLegalText(paragraphes.slice(i, i + n + 1).join('\n'))) === empreinte,
      ),
  )
}

export interface Fiche {
  chemin: string
  legiarti: string
  version: number
  contenu: string
}
export interface Traduction {
  chemin: string
  contenu: string
}

export interface Resultat {
  legiarti: string
  num: string
  verdict: Verdict
  raison: string | null
  fiche: { chemin: string; sha256: string; empreinte: 'identique' | 'différente' | 'non_déclarée' } | null
  traduction: { chemin: string; sha256: string; texte: 'identique' | 'différent' } | null
  /** Autres LEGIARTI du même numéro dans le même code qui ont une fiche. */
  autres_versions: string[]
  constantes_du_certificat: Constante[]
  absentes_de_l_ancienne: Constante[]
  unite_non_etablie: Constante[]
  en_plus_dans_l_ancienne: Constante[]
}

/** `null` : aucune fiche ni traduction, il n'y a rien à comparer. */
export function comparer(cert: Certificat, fiches: Fiche[], traductions: Traduction[]): Resultat | null {
  const { legiarti, num, code, text_sha256 } = cert.article
  const titreDuCode = Object.values(CODES).find((c) => c.id === code)?.title
  const fiche = fiches.filter((f) => f.legiarti === legiarti).sort((a, b) => b.version - a.version)[0]
  const autres = [
    ...new Set(
      fiches
        .filter(
          (f) => f.legiarti !== legiarti && f.contenu.split('\n')[0] === `# Article ${num} (${titreDuCode})`,
        )
        .map((f) => f.legiarti),
    ),
  ].sort()
  const trouvees = traductions.flatMap((t) => {
    const s = t.contenu.includes(legiarti) ? section(t.contenu, legiarti) : null
    return s ? [{ chemin: t.chemin, contenu: t.contenu, sha256: sha256Hex(t.contenu), ...s }] : []
  })
  if (!fiche && !trouvees.length && !autres.length) return null

  const { lues, inconnus } = constantesDuCertificat(cert.representation.primitives)
  const certifiees = uniques(lues)
  const declaree = fiche && /Empreinte normalisée SHA-256 `([0-9a-f]{64})`/.exec(fiche.contenu)?.[1]
  const traduction = trouvees[0]
  const r: Resultat = {
    legiarti,
    num,
    verdict: 'non_comparable',
    raison: null,
    fiche: fiche
      ? {
          chemin: fiche.chemin,
          sha256: sha256Hex(fiche.contenu),
          empreinte: !declaree ? 'non_déclarée' : declaree === text_sha256 ? 'identique' : 'différente',
        }
      : null,
    traduction: traduction
      ? {
          chemin: traduction.chemin,
          sha256: traduction.sha256,
          texte: texteIdentique(traduction.prose, text_sha256) ? 'identique' : 'différent',
        }
      : null,
    autres_versions: autres,
    constantes_du_certificat: certifiees,
    absentes_de_l_ancienne: [],
    unite_non_etablie: [],
    en_plus_dans_l_ancienne: [],
  }
  const refuser = (raison: string): Resultat => ({ ...r, raison })

  if (inconnus.length) return refuser(inconnus.join(' ; '))
  if (!fiche && !traduction) return refuser("seule une fiche d'un autre LEGIARTI existe")
  if (trouvees.length > 1)
    return refuser(`plusieurs traductions : ${trouvees.map((t) => t.chemin).join(', ')}`)
  if (!traduction)
    return { ...r, verdict: 'fiche_seule', raison: 'aucune traduction dont comparer les constantes' }
  if (r.traduction?.texte !== 'identique') return refuser("la traduction ne cite pas le texte de l'empreinte")
  const corps = sansTests(traduction.code)
  if (!corps.trim()) return refuser('aucun code sous le titre de l’article')
  if (!certifiees.length) return refuser('aucune valeur dans le certificat')

  // Un autre fichier inclus peut porter des constantes que la comparaison ne lit pas.
  if (/^> (?:Inclusion|Usage de)/m.test(traduction.contenu))
    return refuser('la traduction inclut un autre fichier, qui n’est pas lu')
  const { date_debut, date_fin } = cert.article
  const litteraux = constantes(
    corps,
    [date_debut, date_fin].filter((d) => d !== null),
  )
  const inexacts = litteraux.flatMap((l) => (l.valeur === null ? [l.ecrit] : []))
  if (inexacts.length)
    return refuser(`littéral négatif ou sans valeur exacte dans son unité : ${inexacts.join(', ')}`)
  const ecarts = comparerConstantes(certifiees, litteraux as Constante[])
  r.absentes_de_l_ancienne = ecarts.absentes
  r.unite_non_etablie = ecarts.unite_non_etablie
  r.en_plus_dans_l_ancienne = ecarts.en_plus
  if (ecarts.absentes.length) r.verdict = 'valeur_absente_de_l_ancienne'
  else if (ecarts.unite_non_etablie.length)
    r.raison = (litteraux as Constante[]).some((l) => l.unite === 'entier')
      ? "l'ancienne écrit des nombres sans unité : leur unité n'est pas établie"
      : "aucun nombre ne porte la classe : elle peut être écrite dans un nom, qui n'est pas lu"
  else r.verdict = ecarts.en_plus.length ? 'constante_en_plus_dans_l_ancienne' : 'valeurs_identiques'
  return r
}

function lire(racine: string) {
  const fichiers = (dossier: string, motif: string) =>
    existsSync(join(racine, dossier))
      ? [...new Bun.Glob(motif).scanSync({ cwd: join(racine, dossier) })].sort().map((f) => ({
          chemin: `${dossier}/${f}`,
          contenu: readFileSync(join(racine, dossier, f), 'utf8'),
        }))
      : []
  const fiches = fichiers('corpus/analyses', 'LEGIARTI*.md').flatMap((f) => {
    const m = /(LEGIARTI\d{12})(?:\.v(\d+))?\.md$/.exec(f.chemin)
    return m ? [{ ...f, legiarti: m[1] as string, version: Number(m[2] ?? 1) }] : []
  })
  const empreintes = new Map<string, string>()
  const certificats = readdirSync(join(racine, 'certificats'))
    .filter((d) => d.startsWith('LEGIARTI'))
    .sort()
    .map((d) => {
      const brut = readFileSync(join(racine, 'certificats', d, 'certificat.json'), 'utf8')
      empreintes.set(d, sha256Hex(brut))
      return JSON.parse(brut) as Certificat
    })
  return { certificats, empreintes, fiches, traductions: fichiers('corpus', '**/*.catala_fr') }
}

/** Contenu attendu du fichier : sans date, avec l'empreinte du comparateur et de chaque entrée lue pour une ligne. */
export function produire(racine = RACINE): string {
  const { certificats, empreintes, fiches, traductions } = lire(racine)
  const articles: (Resultat & { certificat_sha256: string })[] = []
  const sans_ancien: { legiarti: string; certificat_sha256: string }[] = []
  for (const c of certificats) {
    const { legiarti } = c.article
    const certificat_sha256 = empreintes.get(legiarti) as string
    const r = comparer(c, fiches, traductions)
    if (r) articles.push({ ...r, certificat_sha256 })
    else sans_ancien.push({ legiarti, certificat_sha256 })
  }
  const verdicts: Record<string, number> = {}
  for (const a of articles) verdicts[a.verdict] = (verdicts[a.verdict] ?? 0) + 1
  return `${JSON.stringify(
    {
      avertissement: AVERTISSEMENT,
      comparateur_sha256: sha256Hex(readFileSync(import.meta.path, 'utf8')),
      certificats: certificats.length,
      sans_ancien,
      verdicts: Object.fromEntries(Object.entries(verdicts).sort()),
      articles,
    },
    null,
    2,
  )}\n`
}

if (import.meta.main) {
  const cible = join(RACINE, SORTIE)
  const attendu = produire()
  if (process.argv.includes('--verifier')) {
    // Le JSON est comparé par valeur : la mise en forme est celle de Biome.
    const publie = existsSync(cible) ? JSON.stringify(JSON.parse(readFileSync(cible, 'utf8'))) : ''
    if (publie !== JSON.stringify(JSON.parse(attendu))) {
      console.error(`${relative(process.cwd(), cible)} n'est pas à jour : bun scripts/noyau-comparer.ts`)
      process.exit(1)
    }
    console.log('Comparaison à jour.')
  } else {
    mkdirSync(dirname(cible), { recursive: true })
    writeFileSync(cible, attendu)
    const p = Bun.spawnSync([join(RACINE, 'node_modules/.bin/biome'), 'format', '--write', SORTIE], {
      cwd: RACINE,
    })
    if (p.exitCode !== 0) throw new Error(p.stderr.toString())
    console.log(JSON.parse(attendu).verdicts)
  }
}
