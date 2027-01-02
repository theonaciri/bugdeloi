import { expect, test } from 'bun:test'
import * as calcul from '../../routes/api/v2/calcul/+server.ts'
import * as enquetes from '../../routes/api/v2/enquetes/+server.ts'
import * as falaises from '../../routes/api/v2/falaises/+server.ts'
import * as reforme from '../../routes/api/v2/reforme/+server.ts'
import { handleMcpPost } from './mcp.ts'
import {
  API_V2_MAX_REQUESTS,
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
    const data = (await rpc('tools/call', { name, arguments: args })).result.structuredContent
    verifierEnveloppe(data)
    return data
  }
  expect((await appeler('simuler_situation', { situation })).trace[0].legiarti).toStartWith('LEGIARTI')
  expect((await appeler('comparer_transition', { situation })).ecarts.revenuDisponible).toBe(-1055.96)
  expect((await appeler('chasser_falaises', chasse)).falaises[0].delta).toBe(-1055.96)
  expect((await appeler('simuler_reforme', projet)).foyersTypes).toHaveLength(5)
  expect((await appeler('lister_enquetes', {})).enquetes).toHaveLength(6)
  expect((await appeler('lister_enquetes', { slug: 'falaise-rsa-apl' })).histoire.length).toBeGreaterThan(0)
  expect((await rpc('tools/call', { name: 'simuler_situation', arguments: {} })).result.isError).toBeTrue()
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
const post = (payload: unknown) =>
  ({ getClientAddress: () => '192.0.2.1', request: requete(JSON.stringify(payload)) }) as never
test('HTTP rejoue l’exemple, les calculs privés et le catalogue', async () => {
  const doc = await (await calcul.GET({} as never)).json()
  const transition = await calcul.POST(post(doc.exemple))
  expect(transition.headers.get('cache-control')).toBe('no-store')
  for (const response of [
    transition.clone(),
    await falaises.POST(post(chasse)),
    await reforme.GET({} as never),
    await enquetes.GET({ url: new URL(origin) } as never),
  ])
    verifierEnveloppe(await response.json())
  expect((await transition.json()).ecarts.revenuDisponible).toBe(-1055.96)
  expect((await (await calcul.POST(post({ situation }))).json()).trace.length).toBeGreaterThan(0)
  expect((await (await falaises.POST(post(chasse))).json()).falaises[0].revenuAvant).toBe(12191)
  expect(await (await reforme.GET({} as never)).json()).toEqual(catalogue)
  const resultat = await (await reforme.POST(post(projet))).json()
  verifierEnveloppe(resultat)
  expect(resultat.foyersTypes).toHaveLength(5)
})
test('HTTP refuse les requêtes invalides sans trace interne', async () => {
  for (const response of [
    await calcul.POST({ getClientAddress: () => '192.0.2.1', request: requete('{') } as never),
    await calcul.POST(post({ situation, deltaEuros: null })),
    await falaises.POST(post({ situation, options: { max: 60001 } })),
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
function verifierEnveloppe(data: unknown) {
  expect(data).toMatchObject({
    moteur: { execution: 'miroir-typescript', paquet: '@bugdeloi/sociofiscal', referenceCatala: '1.3.2' },
    dateDeCalcul: expect.any(String),
    hypotheses: expect.anything(),
    sourcesParametres: expect.anything(),
    reserves: expect.arrayContaining([expect.stringContaining('CAF'), expect.stringContaining('Outre-mer')]),
  })
}
test('Mayotte avec deux enfants distingue les prestations inconnues du zéro', async () => {
  const { logement, activite, ...base } = situation
  const foyer = { ...base, domicileFiscal: 'GuyaneMayotte' }
  const args = { situation: foyer }
  const nul = {
    allocationsFamiliales: null,
    aideLogement: null,
    rsa: null,
    primeActivite: null,
    soutienFamilial: null,
  }
  const t = executerTransition(args)
  const r = executerSimulationReforme({ ...projet, ...args })
  const mcp = await rpc('tools/call', { name: 'simuler_situation', arguments: args })
  for (const data of [t, r, t.avant, t.apres, r.avant, r.apres, mcp.result.structuredContent]) {
    expect(data.revenuDisponiblePartiel).toBeTrue()
    expect(data.horsPerimetre.sort()).toEqual(Object.keys(nul).sort())
    expect(data.statutsPostes.allocationsFamiliales).toBe('hors_perimetre')
  }
  for (const data of [t.ecarts, t.avant, t.apres, r.avant, r.apres, mcp.result.structuredContent])
    expect(data).toMatchObject(nul)
  for (const patch of [{ logement }, { activite }]) {
    const result = await rpc('tools/call', {
      name: 'simuler_situation',
      arguments: { situation: { ...foyer, ...patch } },
    })
    expect(result.result).toEqual({
      isError: true,
      content: [
        { type: 'text', text: 'Outre-mer, seul l’impôt est modélisé : retirer le logement et l’activité.' },
      ],
    })
  }
})
test('le soutien familial est demandé par les deux transports', async () => {
  const foyer = {
    ...situation,
    situationFamiliale: 'Célibataire',
    appreciationVitSeul: true,
    enfantsAChargeExclusiveOuPrincipale: 1,
    enfantsEnResidenceAlternee: 0,
    enfantsOuvrantMajoration: 0,
    appreciationSoutienFamilial: { enfantsPrivesDUnParent: 1 },
  }
  const args = { situation: foyer }
  const mcp = await rpc('tools/call', { name: 'simuler_situation', arguments: args })
  for (const data of [executerSimulation(args), mcp.result.structuredContent])
    expect(data.soutienFamilial).toBe(2421.36)
})
test('plafond inclusif de la chasse', () => {
  expect(() => executerChasseFalaises({ situation, options: { max: 60001 } })).toThrow('Augmentez le pas')
  const resultat = executerChasseFalaises({ situation, options: { max: 120001, pas: 2 } })
  expect(resultat.revenusCompares).toBe(60001)
  expect(resultat.falaises.length).toBe(Math.min(100, resultat.falaisesTotal))
  expect(resultat.falaisesTronquees).toBe(resultat.falaisesTotal > 100)
})
test('les trois POST bornent les octets et le débit par IP', async () => {
  for (const [i, route] of [calcul, falaises, reforme].entries()) {
    const envoyer = (request: Request) =>
      route.POST({ request, getClientAddress: () => `192.0.2.${10 + i}` } as never)
    const annonce = requete('{}')
    annonce.headers.set('content-length', '16385')
    const reel = requete('é'.repeat(8193))
    reel.headers.set('content-length', '1')
    expect((await envoyer(annonce)).status).toBe(413)
    expect((await envoyer(reel)).status).toBe(413)
    for (let n = 2; n < API_V2_MAX_REQUESTS; n++)
      expect((await envoyer(new Request(origin, { method: 'POST', body: '{}' }))).status).toBe(415)
    const refus = await envoyer(requete('{}'))
    expect(refus.status).toBe(429)
    expect(Number(refus.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(refus.headers.get('cache-control')).toBe('no-store')
  }
})
test('traiterPost tolère une absence d’adresse client sans erreur 500', async () => {
  const res = await calcul.POST({
    request: requete(JSON.stringify({ situation })),
    getClientAddress: () => {
      throw new Error('no ip')
    },
  } as never)
  expect(res.status).toBe(200)
})
