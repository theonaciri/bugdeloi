import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { resolveSandboxImage } from '../../packages/runner/src/index.ts'
import cliffs from './exhaustive-cliff-report.json'
import { calculIR2026, type EntreeIR2026 } from './ir2026.ts'
import { verifyParity } from './verify-parity.ts'

const available = await resolveSandboxImage().then(
  () => true,
  () => false,
)

test.skipIf(!available)(
  'le moteur du simulateur web et le noyau Catala rendent les mêmes sorties',
  async () => {
    const result = await verifyParity()
    expect(result.catalaTestsPassed).toBe(true)
    expect(result.comparedCases).toBeGreaterThanOrEqual(12_000)
  },
  600_000,
)

describe('balayage exhaustif des baisses de revenu net', () => {
  test('porte sur le noyau Catala actuel', async () => {
    const source = await Bun.file(join(import.meta.dir, '../..', cliffs.catalaSource)).text()
    expect(new Bun.CryptoHasher('sha256').update(source).digest('hex')).toBe(cliffs.catalaSourceSha256)
  })

  test('chaque transition se rejoue avec le moteur du simulateur', () => {
    for (const p of cliffs.profiles) {
      expect(p.evaluations).toBe(cliffs.range.max - cliffs.range.min + 1)
      expect(p.transitions.length).toBe(p.transitionsTotal)
      for (const t of p.transitions) {
        const tax = (revenu: number) =>
          calculIR2026({
            dateDeCalcul: '2026-07-01',
            revenuNetImposableCentimes: revenu * 100,
            situationFamiliale: p.situationFamiliale as EntreeIR2026['situationFamiliale'],
            enfantsAChargeExclusiveOuPrincipale: p.enfants,
            appreciationVitSeul: p.appreciationVitSeul,
            domicileFiscal: p.domicileFiscal as EntreeIR2026['domicileFiscal'],
          }).impotMisEnRecouvrement / 100
        expect([tax(t.revenuAvant), tax(t.revenuApres)]).toEqual([t.impotRecouvreAvant, t.impotRecouvreApres])
        expect(t.perteRevenuNet).toBe(t.impotRecouvreApres - t.impotRecouvreAvant - 1)
        expect(t.perteRevenuNet).toBeGreaterThan(0)
      }
    }
  })
})
