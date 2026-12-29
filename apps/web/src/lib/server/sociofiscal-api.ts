import {
  calculerSituation,
  comparerTransition,
  DATE_DE_CALCUL,
  DOMICILES,
  HYPOTHESES,
  SITUATIONS,
  type SituationFoyer,
} from '@bugdeloi/sociofiscal'
import { chasserFalaises, type OptionsChasse } from '@bugdeloi/sociofiscal/chasseur'
import { ENQUETES, trouverEnquete } from '@bugdeloi/sociofiscal/enquetes'
import { REFORMES_CATALOGUE, simulerReforme } from '@bugdeloi/sociofiscal/reforms'
import textes from '../../../../../packages/sociofiscal/src/textes-legi.json'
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
export function executerSimulation(payload: unknown) {
  const foyer = lireFoyer(schemas.simulation, payload)
  return {
    ...calculerSituation(foyer),
    sourcesLegi,
    hypotheses: HYPOTHESES,
    moteur: {
      execution: '@bugdeloi/sociofiscal (TypeScript)',
      dateDeCalcul: DATE_DE_CALCUL,
      referenceDeclaree: "Catala 1.3.2 · 30/30 tests · 0,00 € d'écart sur 1 200+ foyers",
    },
  }
}
export function executerTransition(payload: unknown) {
  const foyer = lireFoyer(schemas.transition, payload)
  const { deltaEuros } = payload as { deltaEuros?: number }
  return { ...comparerTransition(foyer, deltaEuros), sourcesLegi, hypotheses: HYPOTHESES }
}
export function executerChasseFalaises(payload: unknown) {
  const foyer = lireFoyer(schemas.chasse, payload)
  const { options = {} } = payload as { options?: OptionsChasse }
  const { min = 0, max = 60_000, pas = 1 } = options
  if (pas > max - min) throw new RangeError('La plage doit couvrir au moins un pas.')
  return { ...chasserFalaises(foyer, options), sourcesLegi }
}
export const catalogue = { reformes: REFORMES_CATALOGUE }
export function executerSimulationReforme(payload: unknown) {
  const foyer = lireFoyer(schemas.reforme, payload)
  const { reformeId } = payload as { reformeId: string }
  return { ...simulerReforme(foyer, reformeId), sourcesLegi, ...catalogue, hypotheses: HYPOTHESES }
}
export function lireEnquetes(slug?: unknown) {
  if (slug === undefined) return { enquetes: ENQUETES, sourcesLegi }
  valider(schemas.enquetes, { slug })
  const dossier = trouverEnquete(slug as string)
  if (!dossier) throw new Introuvable('Enquête inconnue.')
  return { ...dossier, sourcesLegi }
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

export async function traiterPost(request: Request, action: (payload: unknown) => unknown) {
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
      if (taille > 16384) {
        void reader.cancel()
        throw new RangeError()
      }
      texte += decoder.decode(chunk.value, { stream: true })
    }
    payload = JSON.parse(texte + decoder.decode())
  } catch {
    return Response.json(
      { error: 'Corps JSON invalide ou supérieur à 16 Kio.' },
      { status: 400, headers: { 'cache-control': CACHE.none } },
    )
  }
  return repondre(() => action(payload), CACHE.none)
}
