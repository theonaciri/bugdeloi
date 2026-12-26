/** Une alerte est un constat à instruire sur le contrat N1 courant, pas une preuve juridique. */
import type { Erreur, Segment } from './fiche.ts'
import { normalizeLegalText, sha256Hex } from './legi.ts'
import type { Declaration } from './traduction.ts'

export const GENRES_ALERTE = [
  'cas_non_representable',
  'conclusion_contraire',
  'ambiguite_non_declaree',
] as const
type GenreAlerte = (typeof GENRES_ALERTE)[number]
export const MOTIFS_ALERTE = [
  'QUALITE_ABSENTE',
  'QUALITES_FUSIONNEES',
  'SORTIE_INDETERMINEE_ABSENTE',
  'DATE_CHARNIERE_ABSENTE',
  'SEUIL_TERRITOIRE_ABSENT',
  'RENVOI_VERSION',
  'INCOHERENCE_TEXTE_FICHE',
  'AUTRE',
] as const
type MotifAlerte = (typeof MOTIFS_ALERTE)[number]

const CIBLES_AMENDEMENT = ['entree', 'resultat', 'type', 'branche'] as const
const ACTIONS_AMENDEMENT = ['ajouter', 'remplacer', 'retirer'] as const
interface Amendement {
  cible: (typeof CIBLES_AMENDEMENT)[number]
  action: (typeof ACTIONS_AMENDEMENT)[number]
  nom: string
  type?: string
  sens: string
  segment: string
  citation: string
  exemple: string
}

interface Alerte {
  genre: GenreAlerte
  segment: string
  citation: string
  cas: string
  fiche: string
  texte: string
  cas2?: string
  texte2?: string
  amendement?: Amendement[]
  motif?: MotifAlerte
}

export type LectureAlerte =
  | { etat: 'absente' }
  | { etat: 'invalide'; erreur: Erreur }
  | { etat: 'valide'; alerte: Alerte; constat: string }

const propre = (brut: string) =>
  brut
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .normalize('NFC')
    .trim()
const cle = (s: string) => propre(s).toLocaleLowerCase('fr')
const invalide = (code: string, message: string): LectureAlerte => ({
  etat: 'invalide',
  erreur: { code, message },
})
const champs = ['genre', 'segment', 'citation', 'cas', 'fiche', 'texte', 'cas2', 'texte2'] as const
const citationExacte = (segments: Segment[], id: string, citation: string) => {
  const s = segments.find((p) => p.id === id)
  const q = normalizeLegalText(citation)
  const t = normalizeLegalText(s?.texte ?? '')
  return Boolean(s && /[\p{L}\p{N}]/u.test(q) && t.includes(q) && q.length >= Math.min(15, t.length))
}

function lireAmendement(
  brut: unknown,
  segments: Segment[],
  declaration?: Declaration,
): Amendement[] | Erreur {
  const erreur = (message: string): Erreur => ({ code: 'ALERTE_AMENDEMENT', message })
  if (!declaration || !Array.isArray(brut) || brut.length === 0 || brut.length > 5)
    return erreur('Amendement : une à cinq propositions sur la déclaration du contrat courant.')
  const noms = {
    entree: new Set(declaration.entrees.map((c) => c.nom)),
    resultat: new Set(declaration.resultats.map((c) => c.nom)),
    type: new Set(
      [...declaration.types.matchAll(/^déclaration\s+(?:structure|énumération)\s+([^\s:]+)\s*:/gm)].map(
        (m) => m[1] ?? '',
      ),
    ),
  }
  const propositions: Amendement[] = []
  const obligatoires = ['cible', 'action', 'nom', 'sens', 'segment', 'citation', 'exemple'] as const
  for (const op of brut) {
    if (!op || typeof op !== 'object' || Array.isArray(op))
      return erreur(
        'Chaque amendement est un objet cible, action, nom, type?, sens, segment, citation, exemple.',
      )
    const o = op as Record<string, unknown>
    if (
      Object.keys(o).some(
        (k) => k !== 'type' && !obligatoires.includes(k as (typeof obligatoires)[number]),
      ) ||
      obligatoires.some((k) => typeof o[k] !== 'string' || !propre(o[k]).length || propre(o[k]).length > 300)
    )
      return erreur(
        'Chaque amendement contient cible, action, nom, sens, segment, citation et exemple (300 caractères chacun au plus).',
      )
    const cible = propre(o.cible as string) as Amendement['cible']
    const action = propre(o.action as string) as Amendement['action']
    const nom = propre(o.nom as string)
    const sens = propre(o.sens as string)
    const segment = propre(o.segment as string)
    const citation = propre(o.citation as string)
    const exemple = propre(o.exemple as string)
    if (
      !CIBLES_AMENDEMENT.includes(cible) ||
      !ACTIONS_AMENDEMENT.includes(action) ||
      !/^\p{L}[\p{L}\p{N}_']*$/u.test(nom) ||
      nom === 'date_d_application' ||
      propositions.some((p) => p.cible === cible && p.nom === nom)
    )
      return erreur(
        `Amendement ${nom} : cible entree/resultat/type/branche, action ajouter/remplacer/retirer, nom unique (date_d_application est réservé).`,
      )
    if (!citationExacte(segments, segment, citation))
      return erreur(`Amendement ${nom} : cite exactement un passage de ${segment}.`)
    // Pour les branches, la fiche actuelle n'expose pas d'identifiants stables : proposition d'intention, jamais diff appliqué.
    if (cible !== 'branche') {
      const existe = noms[cible].has(nom)
      const collision =
        cible !== 'type' &&
        (noms.entree.has(nom) ||
          noms.resultat.has(nom) ||
          propositions.some((p) => p.cible !== 'type' && p.cible !== 'branche' && p.nom === nom))
      if ((action === 'ajouter' && (existe || collision)) || (action !== 'ajouter' && !existe))
        return erreur(
          `Amendement ${nom} : ajouter un nom absent du contrat, remplacer ou retirer un nom existant de la bonne catégorie.`,
        )
    }
    const doitType = cible !== 'branche' && action !== 'retirer'
    const type = typeof o.type === 'string' ? propre(o.type) : ''
    if (doitType ? !type || type.length > 300 : o.type !== undefined)
      return erreur(
        `Amendement ${nom} : renseigne type pour ajouter/remplacer une entrée, un résultat ou un type ; sinon omets-le.`,
      )
    propositions.push({ cible, action, nom, ...(type ? { type } : {}), sens, segment, citation, exemple })
  }
  return propositions
}

/** Vérifie la forme et la provenance, jamais la vérité du diagnostic. Aucun contenu envoyé au serveur ne modifie N1. */
export function lireAlerteContrat(
  formulaire: unknown,
  segments: Segment[],
  source: { legiarti: string; sha256: string },
  empreinte: string,
  declaration?: Declaration,
): LectureAlerte {
  const brut = (formulaire as { alerte_fiche?: unknown } | null)?.alerte_fiche
  if (brut === undefined) return { etat: 'absente' }
  const exemple =
    'Dépose seulement un objet alerte_fiche : {genre, segment, citation, cas, fiche, texte, cas2?, texte2?}. Cite le passage exact du segment du texte officiel ; décris les faits, le résultat de la fiche et celui qu’impose le texte. Pour un cas non représentable ou une ambiguïté, ajoute le deuxième cas ou lecture et son résultat texte2.'
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return invalide('ALERTE_IMPRECISE', exemple)
  if (Object.keys(formulaire as object).some((k) => k !== 'alerte_fiche'))
    return invalide(
      'ALERTE_MELANGEE',
      `Une alerte ne doit contenir ni programme, ni test, ni modification de fiche. ${exemple}`,
    )
  const objet = brut as Record<string, unknown>
  if (
    Object.keys(objet).some(
      (k) => k !== 'amendement' && k !== 'motif' && !champs.includes(k as (typeof champs)[number]),
    )
  )
    return invalide('ALERTE_IMPRECISE', exemple)
  for (const k of ['genre', 'segment', 'citation', 'cas', 'fiche', 'texte'] as const)
    if (typeof objet[k] !== 'string' || !propre(objet[k]).length || propre(objet[k]).length > 600)
      return invalide(
        'ALERTE_IMPRECISE',
        `Champ « ${k} » : texte non vide, 600 caractères au plus. ${exemple}`,
      )
  const genre = propre(objet.genre as string) as GenreAlerte
  const segment = propre(objet.segment as string)
  const citation = propre(objet.citation as string)
  const cas = propre(objet.cas as string)
  const fiche = propre(objet.fiche as string)
  const texte = propre(objet.texte as string)
  if (!GENRES_ALERTE.includes(genre))
    return invalide('ALERTE_IMPRECISE', `genre : ${GENRES_ALERTE.join(', ')}.`)
  if (!citationExacte(segments, segment, citation))
    return invalide(
      'ALERTE_SOURCE',
      `La citation n’est pas un passage exact et suffisant de ${segment}. Recopie-le depuis le texte remis, pas depuis la fiche.`,
    )
  const second = genre !== 'conclusion_contraire'
  let cas2: string | undefined
  let texte2: string | undefined
  if (second) {
    if (typeof objet.cas2 !== 'string' || typeof objet.texte2 !== 'string')
      return invalide('ALERTE_IMPRECISE', exemple)
    cas2 = propre(objet.cas2)
    texte2 = propre(objet.texte2)
    if (
      !cas2 ||
      !texte2 ||
      cas2.length > 600 ||
      texte2.length > 600 ||
      cle(texte) === cle(texte2) ||
      cle(cas) === cle(cas2)
    )
      return invalide(
        'ALERTE_IMPRECISE',
        'Donne deux cas (ou lectures) distincts, avec leurs conclusions différentes, en 600 caractères chacun au plus.',
      )
  } else if (cle(fiche) === cle(texte) || objet.cas2 !== undefined || objet.texte2 !== undefined)
    return invalide(
      'ALERTE_IMPRECISE',
      'Pour conclusion_contraire, donne un seul cas et deux conclusions différentes, fiche et texte.',
    )
  const motif = objet.motif as MotifAlerte | undefined
  if (motif !== undefined && !MOTIFS_ALERTE.includes(motif))
    return invalide('ALERTE_IMPRECISE', `motif déclaré facultatif : ${MOTIFS_ALERTE.join(', ')}.`)
  const amendement =
    objet.amendement === undefined ? undefined : lireAmendement(objet.amendement, segments, declaration)
  if (amendement && !Array.isArray(amendement)) return { etat: 'invalide', erreur: amendement }
  const alerte: Alerte = {
    genre,
    segment,
    citation,
    cas,
    fiche,
    texte,
    ...(cas2 && texte2 ? { cas2, texte2 } : {}),
    ...(amendement ? { amendement } : {}),
    ...(motif ? { motif } : {}),
  }
  // Déduplication de signalements identiques sur exactement ce texte ET ce contrat. Pas de fusion sémantique incertaine.
  const empreinteAlerte = sha256Hex(
    JSON.stringify([
      source.legiarti,
      source.sha256,
      empreinte,
      ...champs.map((k) => cle(alerte[k] ?? '')),
      amendement ?? [],
      motif ?? null,
    ]),
  )
  const constat =
    `[alerte ${empreinteAlerte}] Contrat ${empreinte} ; LEGI ${source.legiarti} / ${source.sha256} ; ${genre} ; segment ${segment} « ${citation} » ; cas : ${cas} ; fiche : ${fiche} ; texte : ${texte}` +
    (cas2 && texte2 ? ` ; autre cas/lecture : ${cas2} ; texte : ${texte2}` : '') +
    (amendement ? ` ; propositions d’amendement (non appliquées) : ${JSON.stringify(amendement)}` : '') +
    // Toujours ce suffixe contrôlé après tout le texte fourni par l'agent. Le tableau ne lit que la fin.
    ` ; motif déclaré : ${motif ?? 'NON_RENSEIGNE'}`
  return { etat: 'valide', alerte, constat }
}

/** Indices de lecture, jamais des refus : un mot peut être cité à titre de définition, ou porter sur un autre segment. */
/** Motifs chiffrés/relationnels vus dans des fiches N1 réexaminées. Un indice ne prouve pas une erreur. */
export const motifCalculNonChiffre =
  /(?:leur nombre excède ou n['’]atteint pas|double exemplaire|majorité des travailleurs|équilibré en recettes|année précédant la date|à parité|un seul avantage|une seule demande|ne peut (?:en obtenir|en comporter|être titulaire de) qu['’]un seul|ne peut excéder un(?:e)?\b)/iu

export function indicesContrat(segments: Segment[]): string[] {
  const indices: { motif: RegExp; message: string }[] = [
    {
      motif:
        /\b(?:sauf|excepté|toutefois|à défaut|sous réserve|à condition|par dérogation|éventuellement|alors même)\b/iu,
      message: 'exception, concession ou restriction : distingue le cas normal et le cas visé',
    },
    {
      motif: motifCalculNonChiffre,
      message:
        'comparaison/cardinalité/période potentiellement calculable : cherche deux cas aux résultats différents',
    },
    {
      motif: /\b(?:ayant[s]? droit|ne relevant pas|représentant[s]?|dont relève|personnel|conjoint[s]?)\b/iu,
      message:
        'qualité ou catégorie de personne : ne l’assimile pas à un état connu ou à une condition supplémentaire',
    },
    {
      motif: /\b(?:peut|peuvent|est réputé|est considéré|sont considérés|n['’]est pas susceptible)\b/iu,
      message:
        'portée de l’effet : ne confonds pas permission, présomption ou interdiction ciblée avec un résultat global',
    },
  ]
  return segments
    .flatMap(({ id, texte }) => {
      const matches = indices.filter(({ motif }) => motif.test(texte)).map(({ message }) => message)
      return matches.length ? [`[${id}] ${matches.join(' ; ')}.`] : []
    })
    .slice(0, 20)
}
