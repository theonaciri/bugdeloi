import { json } from '@sveltejs/kit'
import { travailDb } from '#lib/server/db.ts'
import { deskError, guardDesk } from '#lib/server/desk-http.ts'
import { CACHE } from '#lib/server/http.ts'
import { notifyDeskUpdate } from '#lib/server/stream.ts'
import { consignesExternes, deposerExterne } from '#lib/server/travail.ts'
import type { RequestHandler } from './$types'

const headers = { 'cache-control': CACHE.none }
const LEGIARTI = /^LEGIARTI\d{12}$/
const PSEUDO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i

const CHAMPS = ['internes', 'regles', 'tests']
const formulaire = (v: unknown): v is Record<string, unknown[]> =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.entries(v).every(([champ, liste]) => CHAMPS.includes(champ) && Array.isArray(liste))

const refus = (status: number, error: string) => deskError(status, error, headers)

export const GET: RequestHandler = async ({ params }) => {
  const garde = guardDesk()
  if (garde) return garde
  if (!LEGIARTI.test(params.legiarti)) return refus(404, 'article_inconnu')
  const remise = await consignesExternes(travailDb(), params.legiarti)
  if (remise === null) return refus(404, 'sans_interface')
  return json(
    {
      legiarti: params.legiarti,
      depot: {
        methode: 'POST',
        corps: {
          auteur: 'pseudo (lettres, chiffres, tirets)',
          version: 'recopier « version » ci-dessous',
          traduction: '{ internes, regles, tests }, comme décrit dans les consignes, et rien d’autre',
        },
      },
      ...remise,
    },
    { headers },
  )
}

export const POST: RequestHandler = async ({ params, request }) => {
  const garde = guardDesk()
  if (garde) return garde
  if (!LEGIARTI.test(params.legiarti)) return refus(404, 'article_inconnu')
  if (!request.headers.get('content-type')?.startsWith('application/json')) return refus(415, 'json_attendu')
  let corps: Record<string, unknown>
  try {
    corps = Object(await request.json())
  } catch {
    return refus(400, 'json_invalide')
  }
  const auteur = typeof corps.auteur === 'string' ? corps.auteur.trim() : ''
  if (auteur.length > 35 || !PSEUDO.test(auteur)) return refus(400, 'auteur_invalide')
  const version = Object(corps.version) as { fiche?: unknown; texte?: unknown }
  if (typeof version.fiche !== 'string' || typeof version.texte !== 'string')
    return refus(400, 'version_absente')
  // Formulaire strict : les autres champs du guichet (alerte sur la fiche…) ne sont pas ouverts sans compte.
  const traduction = corps.traduction
  if (!formulaire(traduction)) return refus(400, 'traduction_invalide')

  const depot = await deposerExterne(travailDb(), {
    legiarti: params.legiarti,
    auteur: auteur.toLowerCase(),
    version: { fiche: version.fiche, texte: version.texte },
    traduction,
  })
  if (depot.etat === 'occupe')
    return deskError(503, 'compilateur_occupe', { ...headers, 'retry-after': '15' })
  if (depot.etat === 'indisponible') return refus(409, 'traduction_indisponible')
  if (depot.etat === 'contrat_change') return refus(409, 'version_changee')
  if (depot.etat === 'refuse')
    return json(
      { error: 'a_corriger', points: depot.erreurs.map((e) => e.message) },
      { status: 422, headers },
    )
  notifyDeskUpdate()
  return json(
    {
      etat: 'en_relecture',
      suite: depot.suite,
      avertissement: depot.avertissement?.message,
      suivi: `/taches/${depot.tache}`,
    },
    { status: 202, headers },
  )
}
