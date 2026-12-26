import { expect, setDefaultTimeout, test } from 'bun:test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { imageRef, readImageLock, readOutput, resolveSandboxImage, runInSandbox } from './index.ts'

// Le premier lancement d'une image qui n'est pas en cache dépasse le délai de 5 s de Bun.
setDefaultTimeout(60_000)

const options = {
  workdir: import.meta.dir,
  command: ['catala', '--version'],
  timeoutMs: 5000,
  memoryMb: 128,
  cpus: 1,
  network: false,
} as const
const valid = { ...options, command: [...options.command] }

test('un processus enfant qui garde la sortie ouverte ne bloque plus la lecture', async () => {
  // Le même montage que Podman : la commande finit, son enfant hérite du tuyau et survit.
  const p = Bun.spawn(['sh', '-c', 'echo début; sleep 20 & echo fin'], { stdout: 'pipe', stderr: 'ignore' })
  const debut = performance.now()
  expect(await readOutput(p.stdout, p.exited, 200)).toBe('début\nfin\n')
  expect(performance.now() - debut).toBeLessThan(5_000)
  // Une sortie qui continue après la fin de la commande est lue jusqu'au bout.
  const q = Bun.spawn(['sh', '-c', '(for i in 1 2 3 4; do sleep 0.15; echo $i; done) & echo 0'], {
    stdout: 'pipe',
    stderr: 'ignore',
  })
  expect(await readOutput(q.stdout, q.exited, 600)).toBe('0\n1\n2\n3\n4\n')
  // Un flux en erreur rend l'erreur aussitôt, et libère son lecteur.
  const casse = new ReadableStream<Uint8Array>({
    start: (c) => void setTimeout(() => c.error(new Error('coupé')), 10),
  })
  const depart = performance.now()
  expect(readOutput(casse, Promise.resolve(), 3_000)).rejects.toThrow('coupé')
  await Bun.sleep(50)
  expect(casse.locked).toBe(false)
  expect(performance.now() - depart).toBeLessThan(1_000)
})

test('refuse les arguments invalides avant de lancer Podman', async () => {
  await expect(runInSandbox({ ...valid, command: ['--privileged'] })).rejects.toThrow(TypeError)
  await expect(runInSandbox({ ...valid, timeoutMs: 0 })).rejects.toThrow(TypeError)
  await expect(runInSandbox({ ...valid, memoryMb: -1 })).rejects.toThrow(TypeError)
  await expect(runInSandbox({ ...valid, cpus: Infinity })).rejects.toThrow(TypeError)
})

const available = await resolveSandboxImage().then(
  () => true,
  () => false,
)

test.skipIf(!available)('exécute Catala et garde les sources en lecture seule', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'bugdeloi-runner-test-'))
  try {
    const source = join(temp, 'source')
    await mkdir(source, { mode: 0o755 })
    await Bun.write(
      join(source, 'Smoke.catala_en'),
      [
        '```catala',
        '#[test] declaration scope Smoke:',
        '  output result content integer',
        '',
        'scope Smoke:',
        '  definition result equals 8',
        '  assertion result = 8',
        '```',
        '',
      ].join('\n'),
    )
    const result = await runInSandbox({
      ...valid,
      workdir: source,
      command: [
        'sh',
        '-ec',
        'catala --version; clerk test --json --color=never Smoke.catala_en; touch /tmp/ok /build/ok; if touch /work/intrus; then exit 1; fi',
      ],
    })
    expect(result.exitCode).toBe(0)
    const lock = await readImageLock()
    expect(result.imageRef).toBe(imageRef(lock))
    expect(result.stdout).toContain(lock.catala)
    expect(result.stdout).toContain('"scope_name":"Smoke","success":true')
    expect(result.stderr).toContain('Read-only file system')
    expect(result.timedOut).toBe(false)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})

test.skipIf(!available)('arrête une commande qui dépasse le délai', async () => {
  const result = await runInSandbox({ ...valid, command: ['sleep', '30'], timeoutMs: 800 })
  expect(result.timedOut).toBe(true)
  expect(result.exitCode).not.toBe(0)
  expect(result.durationMs).toBeLessThan(4000)
})
