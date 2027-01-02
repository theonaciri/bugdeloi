/** Compare le moteur à OpenFisca-France sur des parents seuls qui perçoivent l'allocation de soutien familial. */
import { resolve } from 'node:path'
import { calculerSituation, type SituationFoyer } from '../../packages/sociofiscal/src/engine.ts'

const NOMBRE = 1000
const CLES = ['soutienFamilial', 'allocationsFamiliales', 'aideLogement', 'rsa', 'primeActivite'] as const

/** Tirage reproductible (mulberry32). */
function parentsSeuls(): SituationFoyer[] {
  let etat = 20260701
  const alea = () => {
    etat = (etat + 0x6d2b79f5) | 0
    let t = Math.imul(etat ^ (etat >>> 15), 1 | etat)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const entier = (max: number) => Math.floor(alea() * (max + 1))
  return Array.from({ length: NOMBRE }, () => {
    const enfants = 1 + entier(3)
    return {
      revenuNetImposableEuros: alea() < 0.75 ? entier(30_000) : entier(90_000),
      situationFamiliale: alea() < 0.6 ? 'Célibataire' : alea() < 0.5 ? 'Divorcé' : 'Veuf',
      enfantsAChargeExclusiveOuPrincipale: enfants,
      appreciationVitSeul: true,
      domicileFiscal: 'Métropole',
      enfantsOuvrantMajoration: entier(enfants),
      logement:
        alea() < 0.8
          ? { zone: (1 + entier(2)) as 1 | 2 | 3, loyerMensuelEuros: Math.round(alea() * 150_000) / 100 }
          : undefined,
      activite: alea() < 0.85 ? { appreciationIsoleMajore: alea() < 0.3 } : undefined,
      appreciationSoutienFamilial: { enfantsPrivesDUnParent: enfants },
    }
  })
}

const foyers = parentsSeuls()
const python = Bun.spawnSync(
  [
    process.env.BDL_PYTHON ?? resolve(import.meta.dir, '.venv/bin/python'),
    resolve(import.meta.dir, 'openfisca_asf.py'),
  ],
  { stdin: new Blob([JSON.stringify({ foyers })]), stdout: 'pipe', stderr: 'inherit' },
)
if (!python.success) throw new Error('OpenFisca a échoué.')
const { versions, resultats } = JSON.parse(python.stdout.toString()) as {
  versions: Record<string, string>
  resultats: Record<(typeof CLES)[number], number>[]
}

const postes = Object.fromEntries(
  CLES.map((cle) => {
    // Sans revenu d'activité déclaré, le moteur ne calcule ni RSA ni prime : rien à comparer.
    const compares = cle === 'rsa' || cle === 'primeActivite'
    const ecarts = foyers.flatMap((foyer, i) => {
      if (compares && !foyer.activite) return []
      const moteur = calculerSituation(foyer)[cle]
      const openfisca = (resultats[i] as Record<string, number>)[cle] as number
      // OpenFisca calcule en flottants 32 bits : deux montants à moins de 13 centimes par an sont égaux.
      return Math.abs(moteur - openfisca) <= 0.13
        ? []
        : [{ ecart: moteur - openfisca, moteur, openfisca, foyer }]
    })
    const verses = foyers.filter((f) => calculerSituation(f)[cle] > 0).length
    ecarts.sort((a, b) => Math.abs(b.ecart) - Math.abs(a.ecart))
    return [cle, { foyersServis: verses, ecarts: ecarts.length, exemples: ecarts.slice(0, 3) }]
  }),
)

const rapport = { foyers: NOMBRE, versions, postes }
await Bun.write(resolve(import.meta.dir, 'resultats.json'), `${JSON.stringify(rapport, null, 2)}\n`)
for (const [cle, { foyersServis, ecarts }] of Object.entries(postes)) {
  console.log(`${cle}: ${foyersServis} foyers servis, ${ecarts} écarts`)
}
