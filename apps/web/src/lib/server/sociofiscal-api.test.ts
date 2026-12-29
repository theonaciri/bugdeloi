import { expect, test } from 'bun:test'
import * as calcul from '../../routes/api/v2/calcul/+server.ts'
import * as enquetes from '../../routes/api/v2/enquetes/+server.ts'
import * as falaises from '../../routes/api/v2/falaises/+server.ts'
import * as reforme from '../../routes/api/v2/reforme/+server.ts'
import { handleMcpPost } from './mcp.ts'
import {
  catalogue,
  executerChasseFalaises,
  executerSimulation,
  executerSimulationReforme,
  executerTransition,
} from './sociofiscal-api.ts'

const situation = {
  revenuNetImposableEuros: 12191,
  situationFamiliale: 'ImpositionCommune',
  enfantsAChargeExclusiveOuPrincipale: 2,
  appreciationVitSeul: false,
  domicileFiscal: 'Métropole',
  logement: { zone: 2, loyerMensuelEuros: 750 },
  activite: {},
}
const chasse = { situation, options: { min: 12190, max: 12193 } }
const projet = { situation, reformeId: catalogue.reformes[0]?.id }
const origin = 'https://example.test'
function requete(body: string) {
  return new Request(origin, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
}
async function rpc(method: string, params: object = {}) {
  const response = await handleMcpPost(
    requete(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })),
    origin,
  )
  return response.json()
}
test('champs requis, montants, objets imbriqués et limites du moteur', () => {
  for (const patch of [
    { revenuNetImposableEuros: -1 },
    { revenuNetImposableEuros: NaN },
    { revenuNetImposableEuros: Infinity },
    { revenuNetImposableEuros: 10000001 },
    { appreciationVitSeul: 0 },
    { adultesInvalides: 3 },
    { enfantsEnResidenceAlternee: 1.5 },
    { inconnu: true },
    { activite: { deuxRevenus: 'oui' } },
    { activite: { autre: true } },
    { logement: null },
    { logement: { zone: 4, loyerMensuelEuros: 5 } },
    { logement: { zone: 2, loyerMensuelEuros: -1 } },
    { domicileFiscal: 'GuyaneMayotte' },
  ]) {
    expect(() => executerSimulation({ situation: { ...situation, ...patch } })).toThrow(RangeError)
  }
  for (const payload of [null, [], { situation: {} }, { situation, autre: false }])
    expect(() => executerSimulation(payload)).toThrow()
  for (const deltaEuros of [0, NaN, -13000, null, '1'])
    expect(() => executerTransition({ situation, deltaEuros })).toThrow()
  for (const options of [
    { min: -1 },
    { max: 200001 },
    { pas: 0 },
    { pas: 1.1 },
    { max: 10, min: 10 },
    { pas: 3, max: 2 },
  ]) {
    expect(() => executerChasseFalaises({ situation, options })).toThrow()
  }
  expect(() => executerSimulationReforme({ situation, reformeId: 'absente' })).toThrow()
})
test('sortie du RSA et seuil du recouvrement', () => {
  const transition = executerTransition({ situation })
  expect(transition.ecarts.revenuDisponible).toBe(-1055.96)
  expect(transition.estFalaise).toBeTrue()
  expect(transition.etapesBasculees.length).toBeGreaterThan(0)
  const seuil = executerTransition({
    situation: {
      revenuNetImposableEuros: 17595,
      situationFamiliale: 'Célibataire',
      enfantsAChargeExclusiveOuPrincipale: 0,
      appreciationVitSeul: true,
      domicileFiscal: 'Métropole',
    },
  })
  expect([seuil.avant.impot, seuil.apres.impot]).toEqual([0, 62])
})
test('MCP publie et exécute les cinq outils', async () => {
  const liste = await rpc('tools/list')
  const appeler = async (name: string, args: object) => {
    expect(liste.result.tools.some((t: { name: string }) => t.name === name)).toBeTrue()
    return (await rpc('tools/call', { name, arguments: args })).result.structuredContent
  }
  expect((await appeler('simuler_situation', { situation })).trace[0].legiarti).toStartWith('LEGIARTI')
  expect((await appeler('comparer_transition', { situation })).ecarts.revenuDisponible).toBe(-1055.96)
  expect((await appeler('chasser_falaises', chasse)).falaises[0].delta).toBe(-1055.96)
  expect((await appeler('simuler_reforme', projet)).foyersTypes).toHaveLength(5)
  expect((await appeler('lister_enquetes', {})).enquetes).toHaveLength(6)
  expect((await appeler('lister_enquetes', { slug: 'falaise-rsa-apl' })).histoire.length).toBeGreaterThan(0)
  expect((await rpc('tools/call', { name: 'simuler_situation', arguments: {} })).error.code).toBe(-32602)
})
test('ressources MCP', async () => {
  for (const [nom, n] of [
    ['enquetes', 6],
    ['reformes', catalogue.reformes.length],
  ] as const) {
    const uri = `bugdeloi://${nom}`
    const result = await rpc('resources/read', { uri })
    expect(JSON.parse(result.result.contents[0].text)[nom]).toHaveLength(n)
  }
})
const post = (payload: unknown) => ({ request: requete(JSON.stringify(payload)) }) as never
test('HTTP rejoue l’exemple, les calculs privés et le catalogue', async () => {
  const doc = await (await calcul.GET({} as never)).json()
  const transition = await calcul.POST(post(doc.exemple))
  expect(transition.headers.get('cache-control')).toBe('no-store')
  expect((await transition.json()).ecarts.revenuDisponible).toBe(-1055.96)
  expect((await (await calcul.POST(post({ situation }))).json()).trace.length).toBeGreaterThan(0)
  expect((await (await falaises.POST(post(chasse))).json()).falaises[0].revenuAvant).toBe(12191)
  expect(await (await reforme.GET({} as never)).json()).toEqual(catalogue)
  expect((await (await reforme.POST(post(projet))).json()).foyersTypes).toHaveLength(5)
})
test('HTTP refuse les requêtes invalides sans trace interne', async () => {
  for (const response of [
    await calcul.POST({ request: requete('{') } as never),
    await calcul.POST(post({ situation, deltaEuros: null })),
    await calcul.POST(post('a'.repeat(17000))),
    await falaises.POST(post({ situation, options: { pas: 0 } })),
    await reforme.POST(post({ situation, reformeId: 'absente' })),
  ]) {
    expect(response.status).toBe(400)
    expect(Object.keys(await response.json())).toEqual(['error'])
  }
})
test('HTTP distingue liste, détail, dossier absent et paramètres invalides', async () => {
  const get = async (query: string) => enquetes.GET({ url: new URL(query, origin) } as never)
  expect((await (await get('')).json()).enquetes).toHaveLength(6)
  expect((await (await get('?slug=falaise-rsa-apl')).json()).slug).toBe('falaise-rsa-apl')
  expect((await get('?slug=inconnu')).status).toBe(404)
  for (const q of ['?slug=', '?slug=x&slug=y', '?autre=a', '?slug=../'])
    expect((await get(q)).status).toBe(400)
})
