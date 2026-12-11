import { join } from 'node:path'
import { compare, type Difference, type Measurement } from '../../packages/compare/src/compare.ts'
import { dgfipEngine } from '../../packages/compare/src/dgfip.ts'
import {
  assertPythonLock,
  catalaImage,
  corpusHead,
  engines,
  git,
} from '../../packages/compare/src/engines.ts'
import { loadMapping } from '../../packages/compare/src/mapping.ts'

const historical = '2e60fb210f23c6944b92f42d64ccfa9830e62107'
const current = process.argv[2] ?? corpusHead()
const mapping = await loadMapping('LEGIARTI000053542636.v1')
const corrected = '0d725df8a4071c5cf1c760a5c91bede275d5d5c2'
const sourceBlob = (rev: string) => {
  const proc = git(['rev-parse', `${rev}:corpus/${mapping.catala.file}`])
  if (proc.exitCode !== 0) throw new Error(proc.stderr.toString())
  return proc.stdout.toString().trim()
}
const runsCorrection283 = sourceBlob(current) === sourceBlob(corrected)
const compareEngines = { ...engines, dgfip_m: dgfipEngine }

function comparableCatala(output: string, value: number) {
  // Ces deux sorties Catala sont affichées au centime. La comparaison historique
  // utilise des variables entières du code M. Les autres sorties sont comparées telles quelles.
  return output === 'bareme' || output === 'plafonnement_et_refaction' ? Math.round(value) : value
}

function classify(difference: Difference, before: Measurement, after: Measurement) {
  if (
    before.dgfip_m === undefined ||
    after.dgfip_m !== before.dgfip_m ||
    comparableCatala(difference.output, after.catala) !== after.dgfip_m
  )
    return null
  if (difference.category === 'difference_de_perimetre') return 'différence_de_périmètre'
  if (
    runsCorrection283 &&
    ['plafonnement_et_refaction', 'decote', 'cotisation_arrondie', 'recouvrement'].includes(
      difference.output,
    ) &&
    comparableCatala(difference.output, before.catala) !== before.dgfip_m
  )
    return 'erreur_traduction'
  return null
}

await assertPythonLock()
const before = await compare(compareEngines, mapping, historical, undefined, 'dgfip_m')
const after = await compare(
  compareEngines,
  mapping,
  current,
  before.households.map(({ input }) => input),
  'dgfip_m',
)
const findings = after.households.flatMap((observed, i) => {
  const original = before.households[i]
  if (!original || original.input.id !== observed.input.id) throw new Error('Foyers différents au rejeu.')
  return original.differences.map((difference) => {
    const { output } = difference
    const old = original.outputs[output]
    const now = observed.outputs[output]
    if (!old || !now) throw new Error(`Mesures manquantes pour ${original.input.id}.`)
    return {
      input: original.input,
      output,
      oldCatala: old.catala,
      newCatala: now.catala,
      dgfip: old.dgfip_m,
      category: classify(difference, old, now),
    }
  })
})
const outputs = before.tolerances.map(({ id }) => id)
const counts = outputs.map((output) => {
  const rows = findings.filter((row) => row.output === output)
  return [
    output,
    rows.length,
    rows.filter((row) => row.category === 'erreur_traduction').length,
    rows.filter((row) => row.category === 'différence_de_périmètre').length,
    rows.filter((row) => row.category === null).length,
  ]
})
const target = findings.filter(({ category }) => category === 'erreur_traduction')
const unexplained = findings.filter(({ category }) => category === null)
const remaining = after.households.reduce((total, row) => total + row.differences.length, 0)
const maxDelta = (unit: string) =>
  Math.max(
    0,
    ...findings
      .filter((r) => r.output === unit)
      .map((r) => Math.round(Math.abs(r.oldCatala - (r.dgfip ?? r.oldCatala)) * 100) / 100),
  )
const recovered61 = findings.filter(
  (r) => r.output === 'recouvrement' && Math.abs(r.oldCatala - (r.dgfip ?? r.oldCatala)) === 61,
)
const exampleRows = ['ir-gmr-celibataire-29578', 'ir-celibataire-17593'].flatMap((id) =>
  findings.filter((row) => row.input.id === id),
)
const plafRows = findings.filter((row) => row.output === 'plafonnement_et_refaction')
const plafExactAtEuro = plafRows.filter(
  (row) =>
    row.dgfip !== undefined && comparableCatala('plafonnement_et_refaction', row.newCatala) === row.dgfip,
).length
const plafComparisonSentence =
  plafExactAtEuro === plafRows.length
    ? `Leur comparaison à l’euro est exacte dans ces ${plafRows.length} cas.`
    : `Leur comparaison à l’euro coïncide dans ${plafExactAtEuro} cas sur ${plafRows.length} (${plafRows.length - plafExactAtEuro} écart(s) subsistent après arrondi à l’euro).`
const n = before.households.length
const md = `# Audit des écarts historiques C0.10 pour le N4

_Généré par \`bun replications/c0.10-dgfip/audit.ts ${current}\`._

Corpus historique \`${historical}\`, corpus rejoué \`${current}\`, Catala \`${await catalaImage()}\`.
Code M \`${before.versions.dgfip_m_commit}\` (revenus ${before.versions.dgfip_m_period}), Mlang \`${before.versions.mlang_commit}\`.
Les deux exécutions utilisent les mêmes ${n} foyers, dans l’ordre du rejeu historique.

| Sortie | Écarts historiques | \`erreur_traduction\` corrigée | \`différence_de_périmètre\` | Non classés |
| --- | ---: | ---: | ---: | ---: |
${counts.map(([output, ...values]) => `| \`${output}\` | ${values.join(' | ')} |`).join('\n')}

Sur ces ${n} foyers, ${findings.length} écarts historiques concernent ${new Set(findings.map(({ input }) => input.id)).size} foyers.
La décote différait d’au plus ${maxDelta('decote').toLocaleString('fr-FR')} €, la cotisation d’au plus ${maxDelta('cotisation_arrondie')} €.
Le seuil de recouvrement amplifiait un écart de cotisation à 61 € dans ${recovered61.length} cas.

Le classement \`erreur_traduction\` est rattaché à la correction #283 du placement des arrondis
(CGI 1657, 1 et 1 bis, \`LEGIARTI000051219510@2025-02-16\`, et CGI 197, I.3 et I.4.a,
\`LEGIARTI000053542636@2026-02-21\`). Il est retenu lorsque la valeur comparable divergeait avant la
correction et rejoint celle du code M après celle-ci, avec une valeur code M inchangée. Total
\`erreur_traduction\` corrigée : ${target.length}. Total sans classement : ${unexplained.length}.

Les sorties intermédiaires Catala du barème et du plafonnement après réfaction sont exprimées au
centime, tandis que les variables M comparées sont en euros entiers. Pour les neuf écarts
historiques du plafonnement après réfaction, l’ancienne valeur divergeait encore une fois ramenée
à l’euro. La nouvelle valeur au centime peut différer de celle du code M sur les mêmes foyers.
${plafComparisonSentence} Cette différence de périmètre des mesures
concerne la précision de la sortie intermédiaire et n’expliquait pas à elle seule l’écart d’origine.

| Foyer | Sortie (EUR) | Catala avant | Catala après | Code M |
| --- | --- | ---: | ---: | ---: |
${exampleRows.map((r) => `| \`${r.input.id}\` | \`${r.output}\` | ${r.oldCatala} | ${r.newCatala} | ${r.dgfip} |`).join('\n')}

Le rejeu sur les foyers historiques donne ${remaining} écart au-delà des tolérances de
[C0.10](REPORT.md). Les ${n} foyers restent en dessous des 10 000 entrées indépendantes requises par
AGENTS.md §4.1. Les tolérances et le périmètre du comparateur restent ceux de C0.10.
Ces résultats sont un compte, pas une probabilité.
`
await Bun.write(join(import.meta.dir, 'AUDIT-N4.md'), md)
