import { expect, test } from 'bun:test'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256Hex } from '../../packages/core/src/legi.ts'
import type { Certificat } from '../../packages/noyau/src/certificat.ts'
import { obligations } from '../../packages/noyau/src/preuves.ts'
import { programmer } from '../../packages/noyau/src/semantique.ts'
import { verifier } from '../../scripts/noyau.ts'
import { empreintes, tenir } from './controles-conservation.ts'

const DOSSIER = join(import.meta.dir, '../../certificats')
const ID = 'LEGIARTI000027775550'
const lire = () => ({
  c: JSON.parse(readFileSync(join(DOSSIER, ID, 'certificat.json'), 'utf8')) as Certificat,
  source: readFileSync(join(DOSSIER, ID, 'programme.catala_fr'), 'utf8'),
})
/** Relecture de #1638 : 300 000 € devient 200 000 €. */
const changer = (c: Certificat) => {
  const texte = JSON.stringify(c.representation)
  const change = texte.replace(/"valeur":30000000/, '"valeur":20000000')
  expect(change).not.toBe(texte)
  c.representation = JSON.parse(change)
}

test('une constante modifiée ne passe pas, même si son empreinte est réécrite', async () => {
  const { c, source } = lire()
  expect(empreintes(c, source).programme).toBe(sha256Hex(source))
  changer(c)
  expect(() => empreintes(c, source)).toThrow('representation différent')
  // Empreintes réécrites pour s'accorder : seul le recalcul depuis le texte de loi voit encore la fraude.
  c.empreintes.representation = sha256Hex(JSON.stringify(c.representation))
  c.empreintes.obligations = sha256Hex(JSON.stringify(obligations(programmer(c.representation.primitives))))
  expect(() => empreintes(c, source)).not.toThrow()
  const d = mkdtempSync(join(tmpdir(), 'certificats-'))
  try {
    for (const f of ['textes', 'bilan.json', ID]) cpSync(join(DOSSIER, f), join(d, f), { recursive: true })
    writeFileSync(join(d, ID, 'certificat.json'), `${JSON.stringify(c, null, 2)}\n`)
    const { erreurs } = await verifier(d)
    expect(erreurs.some((e) => e.startsWith(ID))).toBe(true)
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
}, 60_000)

test('une obligation devenue fausse arrête la référence', async () => {
  const liste = obligations(programmer(lire().c.representation.primitives))
  const tenues = await tenir(liste)
  expect(tenues).toHaveLength(liste.length)
  const fausse = liste.find((o) => o.attendu === 'unsat')
  if (!fausse) throw new Error('obligation attendue')
  // La question n'interdit plus rien : le solveur trouve un contre-exemple.
  const vide = { ...fausse, smt: '(declare-const x Bool)\n(assert x)' }
  await expect(tenir([vide])).rejects.toThrow('Obligation non tenue')
  // Une question changée qui tient encore change la référence.
  const [autre] = await tenir([{ ...fausse, smt: `${fausse.smt}\n(assert true)` }])
  expect(autre?.question).not.toBe(tenues.find((t) => t.id === fausse.id)?.question)
}, 60_000)
