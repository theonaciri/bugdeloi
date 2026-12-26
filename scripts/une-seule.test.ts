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

test.skipIf(!flock)('le nettoyage ne vise que notre dossier, une fois le verrou pris', async () => {
  const d = mkdtempSync(join(tmpdir(), 'bdl-une-seule-'))
  const dossier = (parent: string, nom: string, heures: number) => {
    const p = join(d, parent, nom)
    mkdirSync(p, { recursive: true })
    const t = Date.now() / 1000 - heures * 3600
    utimesSync(p, t, t)
    return p
  }
  const existe = (l: string[]) => l.map((p) => existsSync(p))
  const sansTmpdir = { TMPDIR: '', BUGDELOI_SUR_DISQUE: '1' }
  try {
    const nous = [dossier('bugdeloi-tmp', 'vieux', 20), dossier('bugdeloi-tmp', 'recent', 1)]
    const ailleurs = [dossier('tmp', 'bdl-archives', 20), dossier('.', 'film', 20)]
    // Verrou pris par une autre vérification : rien ne part.
    const autre = lancer(d, 'sleep 2')
    await Bun.sleep(300)
    expect(await lancer(d, 'true', { ...sansTmpdir, BUGDELOI_ATTENTE: '0' }).exited).toBe(75)
    expect(existe(nous)).toEqual([true, true])
    await autre.exited
    // TMPDIR choisi par l'appelant : on n'y supprime rien.
    expect(await lancer(d, 'true').exited).toBe(0)
    expect(existe([...nous, ...ailleurs])).toEqual([true, true, true, true])
    const p = lancer(d, 'echo "$TMPDIR"', sansTmpdir)
    expect((await new Response(p.stdout).text()).trim()).toBe(join(d, 'bugdeloi-tmp'))
    expect(existe([...nous, ...ailleurs])).toEqual([false, true, true, true])
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})
