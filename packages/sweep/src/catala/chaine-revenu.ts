import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256Hex } from '@bugdeloi/core/legi'
import { readImageLock, runInSandbox } from '@bugdeloi/runner'
import { buildPythonHarness } from '../../../../scripts/lib/catala-python.ts'
import mapping from '../../../compare/mappings/LEGIARTI000053542636.v1.json'
import { articleHeaders } from './candidates.ts'
import { DEFAULT_CORPUS } from './fuzz.ts'

const article12 =
  'cgi/livre1/partie1/titre1/chapitre1/section2/definition-generale-du-revenu-imposable/article_12.catala_fr'
export const legalUnits = ['LEGIARTI000006302214@1979-07-01', ...mapping.legalUnits]
export const sourceId = 'LEGIARTI000051219510'
export const profil = {
  revenus: 2025,
  liquidationIr: '2026-07-01',
  situation: 'Célibataire',
  enfants: 0,
  appreciationVitSeul: true,
  domicileFiscal: 'Métropole',
} as const

export const retenues = [
  'cotisations_salariales',
  'complementaire_sante_salarie',
  'csg_deductible_salaire',
  'csg_imposable_salaire',
  'crds_salaire',
] as const

const montantsPaie = ['salaire_de_base', ...retenues, 'salaire_imposable', 'salaire_net'] as const
type Paie = { mois: string } & Record<(typeof montantsPaie)[number], number>
export interface Trajectoire {
  paies: Paie[]
  revenuNetImposableCentimes: number
}

export function lireTrajectoire(valeur: unknown): Trajectoire {
  if (!valeur || typeof valeur !== 'object') throw new Error('Trajectoire incomplète.')
  const t = valeur as Partial<Trajectoire>
  if (!Array.isArray(t.paies) || t.paies.length !== 12 || !Number.isSafeInteger(t.revenuNetImposableCentimes))
    throw new Error('Trajectoire incomplète : douze paies et un RNI annuel sont requis.')
  for (const [i, paie] of t.paies.entries()) {
    if (paie?.mois !== `2025-${String(i + 1).padStart(2, '0')}`)
      throw new Error('Trajectoire incomplète : mois de paie invalide.')
    for (const champ of montantsPaie) {
      if (!Number.isSafeInteger(paie[champ]))
        throw new Error(`Trajectoire incomplète : ${champ} absent ou invalide (${paie.mois}).`)
    }
  }
  return t as Trajectoire
}

export function moisDuPas(a: Trajectoire, b: Trajectoire): string {
  const mois = a.paies.filter((paie, i) => paie.salaire_de_base !== b.paies[i]?.salaire_de_base)
  const base = mois[0]
  const hausse = base && b.paies.find((paie) => paie.mois === base.mois)
  if (mois.length !== 1 || !base || !hausse || hausse.salaire_de_base - base.salaire_de_base !== 100) {
    throw new Error('Le pas doit ajouter 1 € brut à une seule paie.')
  }
  for (const [i, paie] of a.paies.entries()) {
    if (paie.mois !== base.mois && montantsPaie.some((v) => paie[v] !== b.paies[i]?.[v]))
      throw new Error('Les autres paies doivent rester identiques.')
  }
  return base.mois
}

export function classement(delta: number) {
  if (delta >= 0) return null
  if (delta <= -10_000) return { signal: 'fort' } as const
  if (delta <= -1_000) return { signal: 'moyen' } as const
  // Une baisse jusqu'à 1 € reste un candidat, sans libellé de force.
  return delta < -100 ? ({ signal: 'faible' } as const) : {}
}

const brutDecembreMin = 2_000
const brutDecembreMax = 2_250
export const brutsDecembre = Array.from(
  { length: brutDecembreMax - brutDecembreMin + 1 },
  (_, i) => brutDecembreMin + i,
)
const temoin = { id: 'temoin', a: 2_147 - brutDecembreMin, b: 2_148 - brutDecembreMin }

export function chercherPaires(sorties: Sortie[]) {
  const recouvrements = sorties.map((sortie) => sortie.impotCentimes.impot_mis_en_recouvrement)
  const bascule = recouvrements.findIndex((impot) => impot > 0)
  const recherche = {
    brutMinEuros: brutDecembreMin,
    brutMaxEuros: brutDecembreMax,
    brutsTestes: sorties.length,
    premierBrutPositifEuros: brutsDecembre[bascule] ?? null,
  }
  const echecs = []
  if (bascule < 0) echecs.push('Aucun recouvrement positif dans les bornes du balayage.')
  if (bascule === 0) echecs.push('Recouvrement positif dès la borne basse du balayage.')
  if (recouvrements[temoin.a] !== 0 || recouvrements[temoin.b] !== 0)
    echecs.push('Les deux paies témoins doivent donner un recouvrement nul.')
  if (bascule > 0 && recouvrements[bascule - 1] !== 0)
    echecs.push('La paie précédant le premier recouvrement positif doit donner un recouvrement nul.')
  const paires = echecs.length === 0 ? [temoin, { id: 'recouvrement', a: bascule - 1, b: bascule }] : []
  return { recherche, echecs, paires }
}

const sortiesIr = [
  'impot_brut_sans_plafond',
  'impot_apres_plafond_qf',
  'refaction_outre_mer',
  'decote',
  'impot_net_avant_credits',
  'impot_arrondi_euro',
  'impot_mis_en_recouvrement',
] as const

export interface Sortie {
  salairesFiscauxRattachesCentimes: number[]
  salaireFiscalAnnuelCentimes: number
  revenuNetImposableRattacheCentimes: number
  salaireNetAvantIrCentimes: number
  parts: number
  impotCentimes: Record<(typeof sortiesIr)[number], number>
  salaireNetApresIrCentimes: number
}

export async function rejouerChaine(trajectoires: Trajectoire[]) {
  const sources = await Promise.all(
    [article12, mapping.catala.file].map(async (path) => {
      const source = await Bun.file(join(DEFAULT_CORPUS, path)).text()
      return {
        path,
        source,
        sha256: sha256Hex(source),
        articles: articleHeaders(source).map((a) => a.legiarti),
      }
    }),
  )
  const ids = sources.flatMap(({ articles }) => articles)
  if (legalUnits.some((unit) => !ids.includes(unit.split('@')[0] ?? '')))
    throw new Error('Une unité légale attendue est absente des sources Catala.')
  const { image, digest } = await readImageLock()
  const compilation = buildPythonHarness(mapping.catala.file, mapping.catala.module, true, '/work', [
    { path: article12, name: 'Rattachement_chain' },
  ])
  const adapter = await Bun.file(new URL('./chaine_revenu.py', import.meta.url)).text()
  const script = `${compilation}\n${adapter}`
  const workdir = await mkdtemp(join(tmpdir(), 'bdl-chaine-revenu-'))
  try {
    await chmod(workdir, 0o755)
    await Promise.all([
      ...sources.map(({ path, source }) => Bun.write(join(workdir, path), source)),
      Bun.write(join(workdir, 'run.py'), script),
      Bun.write(join(workdir, 'input.json'), JSON.stringify(trajectoires)),
    ])
    const run = await runInSandbox({
      workdir,
      command: ['python3', '/work/run.py'],
      network: false,
      timeoutMs: 120_000,
      memoryMb: 768,
      cpus: 1,
    })
    if (run.timedOut || run.exitCode !== 0)
      throw new Error(`Scénario incomplet (Catala) : ${run.stderr || run.stdout}`)
    const sorties = JSON.parse(run.stdout) as Sortie[]
    if (
      !Array.isArray(sorties) ||
      sorties.length !== trajectoires.length ||
      sorties.some(
        (s) =>
          !Array.isArray(s.salairesFiscauxRattachesCentimes) ||
          s.salairesFiscauxRattachesCentimes.length !== 12 ||
          !s.salairesFiscauxRattachesCentimes.every(Number.isSafeInteger) ||
          !Number.isFinite(s.parts) ||
          ![
            s.salaireFiscalAnnuelCentimes,
            s.revenuNetImposableRattacheCentimes,
            s.salaireNetAvantIrCentimes,
            s.salaireNetApresIrCentimes,
            ...sortiesIr.map((field) => s.impotCentimes?.[field]),
          ].every(Number.isSafeInteger),
      )
    )
      throw new Error('Scénario incomplet : sorties Catala incomplètes.')
    const revision = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: DEFAULT_CORPUS })
    const head = revision.stdout.toString().trim()
    // Pour une exécution depuis un arbre modifié, les empreintes des fichiers restent la référence.
    const corpusCommit =
      revision.exitCode === 0 &&
      sources.every(({ path, source }) => {
        const blob = Bun.spawnSync(['git', 'show', `${head}:corpus/${path}`], { cwd: DEFAULT_CORPUS })
        return blob.exitCode === 0 && blob.stdout.toString() === source
      })
        ? head
        : undefined
    return {
      pins: {
        catala_image: `${image.split(':')[0]}@${digest}`,
        harness_sha256: sha256Hex(script),
        corpus: sources.map(({ path, sha256 }) => ({ path, sha256 })),
      },
      corpusCommit,
      sorties,
    }
  } finally {
    await rm(workdir, { recursive: true, force: true })
  }
}
