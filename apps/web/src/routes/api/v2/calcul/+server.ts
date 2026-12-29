import {
  enveloppeCommune,
  executerSimulation,
  executerTransition,
  repondre,
  schemas,
  traiterPost,
} from '#lib/server/sociofiscal-api.ts'
import type { RequestHandler } from './$types'
export const GET: RequestHandler = () =>
  repondre(() => ({
    ...enveloppeCommune(),
    methode: 'POST /api/v2/calcul',
    description:
      'Revenu annuel en euros. Ajoutez deltaEuros pour comparer deux revenus. Logement et activité en métropole uniquement.',
    schema: schemas.transition,
    exemple: {
      situation: {
        revenuNetImposableEuros: 12191,
        situationFamiliale: 'ImpositionCommune',
        enfantsAChargeExclusiveOuPrincipale: 2,
        appreciationVitSeul: false,
        domicileFiscal: 'Métropole',
        logement: { zone: 2, loyerMensuelEuros: 750 },
        activite: {},
      },
      deltaEuros: 1,
    },
  }))
export const POST: RequestHandler = (event) =>
  traiterPost(event, (payload) =>
    payload && typeof payload === 'object' && Object.hasOwn(payload, 'deltaEuros')
      ? executerTransition(payload)
      : executerSimulation(payload),
  )
