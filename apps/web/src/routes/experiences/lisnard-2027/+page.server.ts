import contexte from '../../../../../../replications/lisnard-2027/contexte.json'
import facts from '../../../../../../replications/lisnard-2027/fact-check.json'
import programme from '../../../../../../replications/lisnard-2027/programme.json'
import { publierFiche } from '../../../../../../replications/lisnard-2027/publication.ts'
import quotient from '../../../../../../replications/lisnard-2027/scenarios/quotient.json'
import results from '../../../../../../replications/lisnard-2027/scenarios/results.json'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = () => ({
  facts: { ...facts, items: facts.items.map(publierFiche) },
  programme,
  results: { ...results, scenarios: [...results.scenarios, quotient] },
  contexte,
})
