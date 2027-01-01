import {
  calculerSituation,
  comparerTransition,
  DATE_DE_CALCUL,
  DOMICILES,
  HYPOTHESES,
  type PosteCalcule,
  type ResultatSituation,
  SITUATIONS,
  type SituationFoyer,
  SOURCES_PARAMETRES,
} from '@bugdeloi/sociofiscal'
import { chasserFalaises, type OptionsChasse } from '@bugdeloi/sociofiscal/chasseur'
import { ENQUETES, trouverEnquete } from '@bugdeloi/sociofiscal/enquetes'
import { REFORMES_CATALOGUE, simulerReforme } from '@bugdeloi/sociofiscal/reforms'
import textes from '../../../../../packages/sociofiscal/src/textes-legi.json'
import { createDeskRateLimiter } from './desk-http.ts'
import { CACHE } from './http.ts'

// Un LEGIARTI identifie une version. Index commun aux traces, aux causes et aux citations.
const sourcesLegi = {
  dateDeCalcul: DATE_DE_CALCUL,
  sha256ParVersion: Object.fromEntries(Object.entries(textes).map(([id, texte]) => [id, texte.sha256])),
}

// Le même sous-ensemble de JSON Schema décrit les outils MCP et contrôle les deux transports.
type Schema =
  | { type: 'boolean' }
  | { type: 'string'; enum: readonly string[] }
  | { type: 'integer' | 'number'; minimum: number; maximum: number }
  | { type: 'object'; properties: Record<string, Schema>; required: string[]; additionalProperties: false }

function objet(properties: Record<string, Schema>, required: string[] = []) {
  return { type: 'object', properties, required, additionalProperties: false } as const
}
const booleen = { type: 'boolean' } as const
const montant = { type: 'number', minimum: 0, maximum: 10_000_000 } as const
const effectif = { type: 'integer', minimum: 0, maximum: 20 } as const
const situation = objet(
  {
    revenuNetImposableEuros: montant,
    situationFamiliale: { type: 'string', enum: SITUATIONS },
    domicileFiscal: { type: 'string', enum: DOMICILES },
    appreciationVitSeul: booleen,
    enfantsAChargeExclusiveOuPrincipale: effectif,
    enfantsEnResidenceAlternee: effectif,
    enfantsOuvrantMajoration: effectif,
    adultesInvalides: { ...effectif, maximum: 2 },
    ancienCombattantPlus74: booleen,
    logement: objet({ zone: { type: 'integer', minimum: 1, maximum: 3 }, loyerMensuelEuros: montant }, [
      'zone',
      'loyerMensuelEuros',
    ]),
    activite: objet({
      deuxRevenus: booleen,
      appreciationIsoleMajore: booleen,
      appreciationCompterEnfantsAlternes: booleen,
    }),
    appreciationSoutienFamilial: objet({
      enfantsPrivesDUnParent: effectif,
      enfantsPrivesDesDeuxParents: effectif,
    }),
  },
  [
    'revenuNetImposableEuros',
    'situationFamiliale',
    'domicileFiscal',
    'appreciationVitSeul',
    'enfantsAChargeExclusiveOuPrincipale',
  ],
)
const borne = { type: 'integer', minimum: 0, maximum: 200_000 } as const
export const schemas = {
  simulation: objet({ situation }, ['situation']),
  transition: objet({ situation, deltaEuros: { ...montant, minimum: -montant.maximum } }, ['situation']),
  chasse: objet({ situation, options: objet({ min: borne, max: borne, pas: { ...borne, minimum: 1 } }) }, [
    'situation',
  ]),
  reforme: objet({ situation, reformeId: { type: 'string', enum: REFORMES_CATALOGUE.map((r) => r.id) } }, [
    'situation',
    'reformeId',
  ]),
  enquetes: objet({ slug: { type: 'string', enum: ENQUETES.map((e) => e.slug) } }),
}

class Introuvable extends RangeError {}

function valider(schema: Schema, valeur: unknown, champ = 'requête') {
  if (schema.type === 'object') {
    if (!valeur || typeof valeur !== 'object' || Array.isArray(valeur))
      throw new RangeError(`Objet attendu pour ${champ}`)
    for (const cle of schema.required)
      if (!Object.hasOwn(valeur, cle)) throw new RangeError(`Champ requis : ${cle}`)
    for (const [cle, v] of Object.entries(valeur)) {
      const enfant = schema.properties[cle]
      if (!Object.hasOwn(schema.properties, cle) || !enfant)
        throw new RangeError(`Champ inconnu dans ${champ}`)
      valider(enfant, v, cle)
    }
    return
  }
  if (schema.type === 'boolean') {
    if (typeof valeur === 'boolean') return
  } else if (schema.type === 'string') {
    if (typeof valeur === 'string' && valeur.length > 0) {
      if (schema.enum.includes(valeur)) return
      if (champ === 'slug' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(valeur))
        throw new Introuvable('Enquête inconnue.')
    }
  } else if (
    typeof valeur === 'number' &&
    valeur >= schema.minimum &&
    valeur <= schema.maximum &&
    (schema.type === 'number' || Number.isInteger(valeur))
  )
    return
  throw new RangeError(`Valeur invalide pour ${champ}`)
}

// Les contraintes entre champs restent contrôlées par lireEntree dans le moteur.
function lireFoyer(schema: Schema, payload: unknown) {
  valider(schema, payload)
  return (payload as { situation: SituationFoyer }).situation
}
export function enveloppeCommune() {
  const referenceCatala = '1.3.2'
  return {
    moteur: {
      execution: 'miroir-typescript',
      paquet: '@bugdeloi/sociofiscal',
      referenceCatala,
      note: `Miroir TypeScript déterministe de @bugdeloi/sociofiscal, comparé aux six modules Catala ${referenceCatala} du paquet (IR 2026, allocations familiales, APL, RSA, prime d’activité, soutien familial) sur les suites de parité.`,
    },
    dateDeCalcul: DATE_DE_CALCUL,
    hypotheses: HYPOTHESES,
    sourcesParametres: SOURCES_PARAMETRES,
    sourcesLegi,
    reserves: [
      'Plafonds 2026 des allocations familiales issus du barème CAF, hors LEGI (TODO juridique).',
      'Outre-mer, seul l’impôt est modélisé. Le revenu disponible exclut les prestations hors périmètre.',
    ],
  }
}
function perimetre({ statutsPostes, revenuDisponiblePartiel }: ResultatSituation) {
  return {
    statutsPostes,
    revenuDisponiblePartiel,
    horsPerimetre: Object.keys(statutsPostes).filter(
      (k) => statutsPostes[k as PosteCalcule] === 'hors_perimetre',
    ),
  }
}
function prestations(m: Pick<ResultatSituation, Exclude<PosteCalcule, 'impot'>>, s: ResultatSituation) {
  const montant = (k: keyof typeof m) => (s.statutsPostes[k] === 'hors_perimetre' ? null : m[k])
  return {
    allocationsFamiliales: montant('allocationsFamiliales'),
    aideLogement: montant('aideLogement'),
    rsa: montant('rsa'),
    primeActivite: montant('primeActivite'),
    soutienFamilial: montant('soutienFamilial'),
  }
}
function serialiser(s: ResultatSituation) {
  const postes = {
    ir: 'impot',
    af: 'allocationsFamiliales',
    asf: 'soutienFamilial',
    apl: 'aideLogement',
    rsa: 'rsa',
    prime: 'primeActivite',
  } as const
  return {
    ...s,
    ...prestations(s, s),
    ...perimetre(s),
    trace: s.trace.map((e) =>
      s.statutsPostes[postes[e.domaine]] === 'hors_perimetre' ? { ...e, montantEuros: null } : e,
    ),
  }
}
function comparaison(c: { avant: ResultatSituation; apres: ResultatSituation }) {
  return { ...perimetre(c.avant), avant: serialiser(c.avant), apres: serialiser(c.apres) }
}
function falaisePublique(f: ReturnType<typeof chasserFalaises>['falaises'][number], s: ResultatSituation) {
  return { ...f, ecarts: { ...f.ecarts, ...prestations(f.ecarts, s) } }
}
export function executerSimulation(payload: unknown) {
  return { ...serialiser(calculerSituation(lireFoyer(schemas.simulation, payload))), ...enveloppeCommune() }
}
export function executerTransition(payload: unknown) {
  const foyer = lireFoyer(schemas.transition, payload)
  const { deltaEuros } = payload as { deltaEuros?: number }
  const t = comparerTransition(foyer, deltaEuros)
  return {
    ...t,
    ...comparaison(t),
    ecarts: { ...t.ecarts, ...prestations(t.ecarts, t.avant) },
    ...enveloppeCommune(),
  }
}
export function executerChasseFalaises(payload: unknown) {
  const foyer = lireFoyer(schemas.chasse, payload)
  const { options = {} } = payload as { options?: OptionsChasse }
  const { min = 0, max = 60_000, pas = 1 } = options
  if (pas > max - min) throw new RangeError('La plage doit couvrir au moins un pas.')
  if (Math.floor((max - min) / pas) + 1 > 60_001)
    throw new RangeError('Maximum de 60 001 points. Augmentez le pas ou réduisez la plage.')
  const s = calculerSituation(foyer)
  const chasse = chasserFalaises(foyer, options)
  const falaises = chasse.falaises
    .toSorted((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 100)
    .map((f) => falaisePublique(f, s))
  const falaisesTotal = chasse.falaises.length
  return {
    ...chasse,
    ...perimetre(s),
    falaises,
    plusForteFalaise: falaises[0],
    falaisesTotal,
    falaisesTronquees: falaisesTotal > falaises.length,
    ...enveloppeCommune(),
  }
}
export const catalogue = { reformes: REFORMES_CATALOGUE, ...enveloppeCommune() }
export function executerSimulationReforme(payload: unknown) {
  const foyer = lireFoyer(schemas.reforme, payload)
  const { reformeId } = payload as { reformeId: string }
  const r = simulerReforme(foyer, reformeId)
  const impact = r.impactFalaises
  const bilan = (cle: 'avant' | 'apres') => {
    const { nombre, plusForte } = impact[cle]
    return { nombre, plusForte: plusForte && falaisePublique(plusForte, r[cle]) }
  }
  return {
    ...r,
    ...comparaison(r),
    impactFalaises: { ...impact, avant: bilan('avant'), apres: bilan('apres') },
    foyersTypes: r.foyersTypes.map((f) => ({ ...f, ...comparaison(f) })),
    ...catalogue,
  }
}
export function lireEnquetes(slug?: unknown) {
  if (slug === undefined) return { enquetes: ENQUETES, ...enveloppeCommune() }
  valider(schemas.enquetes, { slug })
  const dossier = trouverEnquete(slug as string)
  if (!dossier) throw new Introuvable('Enquête inconnue.')
  return { ...dossier, ...enveloppeCommune() }
}

export function repondre(action: () => unknown, cache: string = CACHE.data) {
  try {
    return Response.json(action(), { headers: { 'cache-control': cache } })
  } catch (e) {
    const status = e instanceof Introuvable ? 404 : e instanceof RangeError ? 400 : 500
    return Response.json(
      { error: e instanceof RangeError ? e.message : 'Erreur interne.' },
      { status, headers: { 'cache-control': CACHE.none } },
    )
  }
}

export const API_V2_MAX_REQUESTS = 1200
const limiter = createDeskRateLimiter(API_V2_MAX_REQUESTS)
const limite = 16 * 1024
export async function traiterPost(
  { request, getClientAddress }: { request: Request; getClientAddress: () => string },
  action: (payload: unknown) => unknown,
) {
  let address = ''
  try {
    address = getClientAddress()
  } catch {
    // Quota commun lorsque l’adaptateur ne fournit pas d’adresse client.
  }
  const refus = limiter(address)
  if (refus) {
    refus.headers.set('cache-control', CACHE.none)
    return refus
  }
  const erreur = (status: number, error: string) =>
    Response.json({ error }, { status, headers: { 'cache-control': CACHE.none } })
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
    return erreur(415, 'Content-Type application/json requis.')
  const tropGrand = () => erreur(413, 'Corps supérieur à 16 Kio.')
  if (Number(request.headers.get('content-length')) > limite) return tropGrand()
  let payload: unknown
  try {
    const reader = request.body?.getReader()
    if (!reader) throw new RangeError()
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let texte = ''
    let taille = 0
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      taille += chunk.value.byteLength
      if (taille > limite) {
        void reader.cancel().catch(() => {})
        return tropGrand()
      }
      texte += decoder.decode(chunk.value, { stream: true })
    }
    payload = JSON.parse(texte + decoder.decode())
  } catch {
    return erreur(400, 'Corps JSON invalide.')
  }
  return repondre(() => action(payload), CACHE.none)
}
