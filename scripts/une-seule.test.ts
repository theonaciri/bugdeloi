import { expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const script = resolve(import.meta.dir, 'une-seule.sh')
const flock = Bun.which('flock')
const lancer = (dossier: string, commande: string, plus: Record<string, string> = {}) =>
  Bun.spawn(['bash', script, 'bash', '-c', commande], {
    env: {
      PATH: process.env.PATH ?? '',
      HOME: dossier,
      TMPDIR: join(dossier, 'tmp'),
      BUGDELOI_VERROU: join(dossier, 'verrou'),
      ...plus,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  })

test.skipIf(!flock)('deux vérifications ne se chevauchent pas, et le code de sortie est rendu', async () => {
  const d = mkdtempSync(join(tmpdir(), 'bdl-une-seule-'))
  mkdirSync(join(d, 'tmp'))
  const trace = join(d, 'trace')
  const pas = (n: string) => `echo "début ${n}" >> ${trace}; sleep 0.4; echo "fin ${n}" >> ${trace}`
  try {
    const l = [lancer(d, pas('a')), lancer(d, pas('b'))]
    expect(await Promise.all(l.map((p) => p.exited))).toEqual([0, 0])
    const lignes = readFileSync(trace, 'utf8').trim().split('\n')
    expect(lignes.map((x) => x.split(' ')[0])).toEqual(['début', 'fin', 'début', 'fin'])
    expect(await lancer(d, 'exit 3').exited).toBe(3)
    // Un processus laissé derrière ne garde pas le verrou.
    await lancer(d, 'sleep 5 >/dev/null 2>&1 &').exited
    expect(await lancer(d, 'true', { BUGDELOI_ATTENTE: '1' }).exited).toBe(0)
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})

test.skipIf(!flock)('seuls nos vieux dossiers temporaires partent', async () => {
  const d = mkdtempSync(join(tmpdir(), 'bdl-une-seule-'))
  const dossier = (nom: string, heures: number) => {
    const p = join(d, 'tmp', nom)
    mkdirSync(p, { recursive: true })
    const t = Date.now() / 1000 - heures * 3600
    utimesSync(p, t, t)
    return p
  }
  try {
    const [vieux, recent, autre] = [dossier('bdl-vieux', 20), dossier('bdl-recent', 1), dossier('film', 20)]
    expect(await lancer(d, 'true').exited).toBe(0)
    expect([vieux, recent, autre].map((p) => existsSync(p))).toEqual([false, true, true])
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})
