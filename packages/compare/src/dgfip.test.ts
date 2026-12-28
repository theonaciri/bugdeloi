import { afterAll, expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lireSortiesM } from './dgfip.ts'

test('sorties M : la forme exacte du pont, rien de plus', () => {
  const lire = (s: string, protocole: 1 | 2 = 2) => lireSortiesM(s, 1, ['RNG', 'RNI'], protocole)
  for (const p of [1, 2] as const) {
    expect(lire('0\t5\n', p)).toEqual([{ RNG: 0, RNI: 5 }])
    expect(lire('0\t5', p)).toEqual([{ RNG: 0, RNI: 5 }])
    expect(lire('0\t5\r\n', p)).toEqual([{ RNG: 0, RNI: 5 }])
    expect(lire('-1.5\t1e+20\n', p)).toEqual([{ RNG: -1.5, RNI: 1e20 }])
    expect(lire('2.4999999999999999e-07\t0.10000000000000001\n', p)).toEqual([{ RNG: 2.5e-7, RNI: 0.1 }])
    expect(lire('-0\t4.9406564584124654e-324\n', p)[0]?.RNI).toBeGreaterThan(0)
    // Colonne vide en trop, au premier ou au dernier bord ; formes que le pont n'écrit jamais.
    for (const s of ['\t0\t5\n', '0\t5\t\n', '0\t\n', '0\t0x10\n', '0\t 5\n', '0\t+5\n', '0\t.5\n'])
      expect(() => lire(s, p)).toThrow('Sorties DGFiP invalides')
    for (const s of ['0\tnan\n', '0\t-inf\n', '0\t1e+999\n', '0\t1e-999\n', '0\t-0.5e-400\n', '0\tNA \n'])
      expect(() => lire(s, p)).toThrow('Sorties DGFiP invalides')
    for (const s of ['\n0\t5\n', '0\t5\n\n']) expect(() => lire(s, p)).toThrow('Nombre de sorties')
  }
  expect(lire('NA\t0\n')).toEqual([{ RNG: null, RNI: 0 }])
  expect(() => lire('NA\t0\n', 1)).toThrow('Sorties DGFiP invalides')
})

const dossier = mkdtempSync(join(tmpdir(), 'installer-'))
afterAll(() => rmSync(dossier, { recursive: true, force: true }))

test('build.sh : un incident d’écriture n’écrase pas le binaire en place et n’est pas un succès', () => {
  const script = readFileSync(join(import.meta.dir, '../../../infra/mlang/build.sh'), 'utf8')
  const installer = /^installer\(\) \{\n[\s\S]*?^\}$/m.exec(script)?.[0]
  if (!installer) throw new Error('fonction installer introuvable')
  const sha = new Bun.CryptoHasher('sha256').update('neuf').digest('hex')
  const prepare = (nom: string) => {
    const d = join(dossier, nom)
    for (const x of ['build', 'output', 'attente']) mkdirSync(join(d, x), { recursive: true })
    writeFileSync(join(d, 'build/m'), 'neuf')
    writeFileSync(join(d, 'output/m'), 'ancien')
    return d
  }
  const suite = (panne: string) => `build=$1/build output=$1/output attente=$1/attente status=0
${installer}
${panne}
installer m "$2" || status=1
exit "$status"`
  const essai = (nom: string, panne: string, attendu = sha) => {
    const d = prepare(nom)
    const { exitCode } = Bun.spawnSync(['bash', '-euo', 'pipefail', '-c', suite(panne), 'bash', d, attendu])
    expect(existsSync(join(d, 'output/m'))).toBe(true)
    return [exitCode, readFileSync(join(d, 'output/m'), 'utf8')]
  }
  expect(essai('normal', '')).toEqual([0, 'neuf'])
  expect(essai('verrou', '', 'f'.repeat(64))).toEqual([1, 'ancien'])
  expect(essai('copie', 'install() { return 1; }')).toEqual([1, 'ancien'])
  // Copie tronquée mais annoncée comme réussie : l'empreinte est prise sur la copie.
  expect(essai('tronquee', 'install() { : > "$4"; }')).toEqual([1, 'ancien'])
  expect(essai('empreinte', 'sha256sum() { return 1; }')).toEqual([1, 'ancien'])
  // Un dossier occupe la place, réel ou par un lien : jamais un succès qui rangerait le binaire dedans.
  const place = 'rm "$output/m"; mkdir "$output/m"'
  const pris = Bun.spawnSync([
    'bash',
    '-euo',
    'pipefail',
    '-c',
    suite(place),
    'bash',
    prepare('dossier'),
    sha,
  ])
  expect(pris.exitCode).toBe(1)
  expect(existsSync(join(dossier, 'dossier/output/m/m'))).toBe(false)
  expect(essai('lien', 'rm "$output/m"; mkdir "$1/ailleurs"; ln -s "$1/ailleurs" "$output/m"')).toEqual([
    0,
    'neuf',
  ])
  expect(existsSync(join(dossier, 'lien/ailleurs/m'))).toBe(false)
  expect(essai('renommage', 'mv() { return 1; }')).toEqual([1, 'ancien'])
})
