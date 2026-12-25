import { json } from '@sveltejs/kit'
import { travailDb } from '#lib/server/db.ts'
import { createDeskRateLimiter, deskError, guardDesk } from '#lib/server/desk-http.ts'
import { CACHE } from '#lib/server/http.ts'
import { notifyDeskUpdate } from '#lib/server/stream.ts'
import { consignesExternes, deposerExterne } from '#lib/server/travail.ts'
import type { RequestHandler } from './$types'

const headers = { 'cache-control': CACHE.none }
const LEGIARTI = /^LEGIARTI\d{12}$/
const PSEUDO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i
/** Taille d'un fichier de traduction accepté par le guichet. */
const TAILLE_MAX = 300_000
/** Chaque dépôt compile un programme et peut ouvrir une PR : le débit par adresse est limité. */
const limiter = createDeskRateLimiter(6)

const refus = (status: number, error: string) => deskError(status, error, headers)

export const GET: RequestHandler = async ({ params }) => {
  const garde = guardDesk()
  if (garde) return garde
  if (!LEGIARTI.test(params.legiarti)) return refus(404, 'article_inconnu')
  const consignes = await consignesExternes(travailDb(), params.legiarti)
  if (consignes === null) return refus(404, 'sans_interface')
  return json(
    {
      legiarti: params.legiarti,
      depot: {
        methode: 'POST',
        corps: {
          auteur: 'pseudo (lettres, chiffres, tirets)',
          famille: 'humain, ou la famille du modèle',
          modele: 'obligatoire sauf pour famille « humain »',
          traduction: '{ internes, regles, tests }, comme décrit dans les consignes',
        },
      },
      consignes,
    },
    { headers },
  )
}

export const POST: RequestHandler = async ({ params, request, getClientAddress }) => {
  const garde = guardDesk() ?? limiter(getClientAddress())
  if (garde) return garde
  if (!LEGIARTI.test(params.legiarti)) return refus(404, 'article_inconnu')
  if (!request.headers.get('content-type')?.startsWith('application/json')) return refus(415, 'json_attendu')
  const brut = await request.text()
  if (Buffer.byteLength(brut) > TAILLE_MAX) return refus(413, 'trop_gros')
  let corps: Record<string, unknown>
  try {
    corps = Object(JSON.parse(brut))
  } catch {
    return refus(400, 'json_invalide')
  }
  const texte = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const auteur = texte(corps.auteur)
  const famille = texte(corps.famille).toLowerCase()
  if (auteur.length > 35 || !PSEUDO.test(auteur)) return refus(400, 'auteur_invalide')
  const { traduction } = corps
  if (!traduction || typeof traduction !== 'object' || Array.isArray(traduction))
    return refus(400, 'traduction_absente')

  const depot = await deposerExterne(travailDb(), {
    legiarti: params.legiarti,
    auteur: auteur.toLowerCase(),
    famille,
    modele: texte(corps.modele) || famille,
    traduction,
  })
  if (depot.etat === 'indisponible') return refus(409, 'traduction_indisponible')
  if (depot.etat === 'modele_refuse') return refus(403, 'modele_non_habilite')
  if (depot.etat === 'refuse')
    return json(
      { error: 'a_corriger', points: depot.erreurs.map((e) => e.message) },
      { status: 422, headers },
    )
  notifyDeskUpdate()
  return json(
    { etat: 'en_relecture', suite: depot.suite, suivi: `/taches/${depot.tache}` },
    { status: 202, headers },
  )
}
