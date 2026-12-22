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
import type { Unite } from '../packages/noyau/src/ir.ts'

const RACINE = resolve(import.meta.dir, '..')
export const SORTIE = 'replications/noyau/comparaison.json'

export const AVERTISSEMENT =
  "Comparaison mécanique des constantes et de la version. Des valeurs identiques ne disent rien de l'équivalence des règles. « Non comparable » n'est pas un accord."

export type Verdict =
  | 'valeurs_identiques'
  | 'valeur_absente_de_l_ancienne'
  | 'constante_en_plus_dans_l_ancienne'
  | 'fiche_seule'
  | 'non_comparable'

/** Constante dans l'unité entière du noyau. `entier` : un nombre Catala nu, dont le code ne dit pas l'unité. */
export interface Constante {
  valeur: number
  unite: Unite | 'entier'
}

const MOTIF_NOMBRE = String.raw`\d{1,3}(?: \d{3})+(?:,\d+)?|\d+(?:,\d+)?`
const LITTERAL = new RegExp(
  String.raw`(?<![\p{L}\p{N}_,.])(${MOTIF_NOMBRE})(?![\p{L}\p{N}_])(?: ?(€|%)| (jour|mois|an)(?![\p{L}\p{N}_]))?`,
  'gu',
)

/** Constantes écrites dans du Catala sans commentaires. Les dates `|AAAA-MM-JJ|` ne sont pas des constantes. */
export function constantes(code: string): Constante[] {
  return [...code.replace(/\|\d{4}-\d{2}-\d{2}\|/g, ' ').matchAll(LITTERAL)].map(
    ([, nombre = '', signe, duree]) => {
      const x = Number(nombre.replaceAll(' ', '').replace(',', '.'))
      if (signe === '€') return { valeur: Math.round(x * 100), unite: 'centime' }
      if (signe === '%') return { valeur: Math.round(x * 10_000), unite: 'millionième' }
      if (duree) return { valeur: x, unite: duree as Unite }
      if (nombre.includes(',')) return { valeur: Math.round(x * 1_000_000), unite: 'millionième' }
      return { valeur: x, unite: 'entier' }
    },
  )
}

/** Section d'un article : de son titre au titre suivant de même rang ou plus haut, hors des blocs de code. */
export function section(fichier: string, legiarti: string): { prose: string; code: string } | null {
  const prose: string[] = []
  const code: string[] = []
  let dedans = false
  let bloc: 'catala' | 'autre' | null = null
  for (const ligne of fichier.split('\n')) {
    if (ligne.startsWith('```')) {
      bloc = bloc ? null : /^```catala(?:-metadata)?\s*$/.test(ligne) ? 'catala' : 'autre'
      continue
    }
    if (!bloc && /^#{1,4} /.test(ligne)) {
      if (dedans) break
      dedans = ligne.startsWith('#') && ligne.trimEnd().endsWith(`|${legiarti}`)
      continue
    }
    if (!dedans) continue
    if (bloc === 'catala') code.push(ligne)
    else if (!bloc) prose.push(ligne)
  }
  return dedans ? { prose: prose.join('\n'), code: code.join('\n') } : null
}

/** Retire les commentaires et les champs d'application `#[test]`, déclaration et corps. */
export function sansTests(code: string): string {
  // Un bloc commence à chaque ligne sans retrait qui n'est pas un commentaire.
  const blocs: { test: boolean; lignes: string[] }[] = []
  let test = false
  for (const brute of code.split('\n')) {
    if (brute.startsWith('#[test]')) test = true
    const ligne = brute.replace(/#.*$/, '')
    if (/^\S/.test(ligne)) {
      blocs.push({ test, lignes: [ligne] })
      test = false
    } else blocs.at(-1)?.lignes.push(ligne)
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
const SANS_SIGNE = new Set<Unite>(['jour', 'mois', 'an', 'heure', 'point', 'unité'])

export function comparerConstantes(certificat: Constante[], ancienne: Constante[]) {
  const anciennes = uniques(ancienne)
  const presentes = new Set(anciennes.map(cle))
  const certifiees = uniques(certificat)
  const connues = new Set(certifiees.map(cle))
  const absentes: Constante[] = []
  const unite_non_etablie: Constante[] = []
  for (const c of certifiees) {
    // Un nombre nu vaut pour un décompte (`unité`) ; il n'établit ni des jours, ni des mois, ni des années.
    if (presentes.has(cle(c)) || (c.unite === 'unité' && presentes.has(`${c.valeur} entier`))) continue
    if (SANS_SIGNE.has(c.unite as Unite) && anciennes.some((a) => a.unite === 'entier'))
      unite_non_etablie.push(c)
    else absentes.push(c)
  }
  const en_plus = anciennes.filter(
    (a) =>
      a.valeur !== 0 &&
      !(a.valeur === 1) &&
      !connues.has(cle(a)) &&
      !(a.unite === 'entier' && connues.has(`${a.valeur} unité`)) &&
      // Le même nombre, sans unité : déjà signalé par `unite_non_etablie`.
      !(a.unite === 'entier' && unite_non_etablie.some((c) => c.valeur === a.valeur)),
  )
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
  fiche: { chemin: string; empreinte: 'identique' | 'différente' | 'non_déclarée' } | null
  traduction: { chemin: string; texte: 'identique' | 'différent' } | null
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
    return s ? [{ chemin: t.chemin, ...s }] : []
  })
  if (!fiche && !trouvees.length && !autres.length) return null

  const certifiees = uniques(
    cert.representation.primitives.flatMap((p) => [
      ...('mesure' in p ? [{ valeur: p.mesure.valeur, unite: p.mesure.unite }] : []),
      ...('exception' in p && p.exception
        ? [{ valeur: p.exception.mesure.valeur, unite: p.exception.mesure.unite }]
        : []),
    ]),
  )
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
          empreinte: !declaree ? 'non_déclarée' : declaree === text_sha256 ? 'identique' : 'différente',
        }
      : null,
    traduction: traduction
      ? {
          chemin: traduction.chemin,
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

  if (!fiche && !traduction) return refuser("seule une fiche d'un autre LEGIARTI existe")
  if (trouvees.length > 1)
    return refuser(`plusieurs traductions : ${trouvees.map((t) => t.chemin).join(', ')}`)
  if (!traduction)
    return { ...r, verdict: 'fiche_seule', raison: 'aucune traduction dont comparer les constantes' }
  if (r.traduction?.texte !== 'identique') return refuser("la traduction ne cite pas le texte de l'empreinte")
  const corps = sansTests(traduction.code)
  if (!corps.trim()) return refuser('aucun code sous le titre de l’article')
  if (!certifiees.length) return refuser('aucune valeur dans le certificat')

  const ecarts = comparerConstantes(certifiees, constantes(corps))
  r.absentes_de_l_ancienne = ecarts.absentes
  r.unite_non_etablie = ecarts.unite_non_etablie
  r.en_plus_dans_l_ancienne = ecarts.en_plus
  if (ecarts.absentes.length) r.verdict = 'valeur_absente_de_l_ancienne'
  else if (ecarts.unite_non_etablie.length)
    r.raison = "l'ancienne écrit des nombres sans unité : leur unité n'est pas établie"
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
  const certificats = readdirSync(join(racine, 'certificats'))
    .filter((d) => d.startsWith('LEGIARTI'))
    .sort()
    .map(
      (d) =>
        JSON.parse(readFileSync(join(racine, 'certificats', d, 'certificat.json'), 'utf8')) as Certificat,
    )
  return { certificats, fiches, traductions: fichiers('corpus', '**/*.catala_fr') }
}

/** Contenu attendu du fichier : sans date ni empreinte du noyau, il ne change qu'avec les entrées comparées. */
export function produire(racine = RACINE): string {
  const { certificats, fiches, traductions } = lire(racine)
  const articles = certificats.flatMap((c) => comparer(c, fiches, traductions) ?? [])
  const verdicts: Record<string, number> = {}
  for (const a of articles) verdicts[a.verdict] = (verdicts[a.verdict] ?? 0) + 1
  return `${JSON.stringify(
    {
      avertissement: AVERTISSEMENT,
      certificats: certificats.length,
      sans_ancien: certificats.length - articles.length,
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
