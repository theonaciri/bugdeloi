import { expect, test } from 'bun:test'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { frontendFingerprint } from './impeccable-stamp.ts'

test('Stop exige le contrôle des sources courantes après un commit et lors de la reprise', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bugdeloi-impeccable-'))
  const src = join(root, 'apps', 'web', 'src')
  const stampDir = join(root, 'apps', 'web', '.impeccable')
  const style = join(src, 'app.css')
  const doctrine = join(root, 'corpus', 'doctrine')
  const doctrineIndex = join(doctrine, 'bofip-index.json')
  const git = (...args: string[]) => {
    const proc = Bun.spawnSync(['git', ...args], { cwd: root })
    if (proc.exitCode !== 0) throw new Error(proc.stderr.toString())
  }
  const hook = (event: Record<string, unknown>) =>
    Bun.spawnSync(['bun', join(root, 'scripts', 'impeccable-hook.ts')], {
      cwd: root,
      stdin: Buffer.from(JSON.stringify({ session_id: 'test-session', ...event })),
    }).exitCode

  try {
    mkdirSync(src, { recursive: true })
    mkdirSync(join(root, 'scripts'))
    for (const script of ['impeccable-hook.ts', 'impeccable-stamp.ts']) {
      copyFileSync(join(import.meta.dir, script), join(root, 'scripts', script))
    }
    git('init', '--quiet')
    writeFileSync(style, 'body { color: black; }\n')
    mkdirSync(doctrine, { recursive: true })
    writeFileSync(doctrineIndex, '{"articles":{}}\n')
    git('add', 'apps/web/src', 'corpus/doctrine')
    expect(hook({ hook_event_name: 'SessionStart', source: 'startup' })).toBe(0)
    expect(hook({ hook_event_name: 'Stop' })).toBe(0)

    writeFileSync(style, 'body { color: navy; }\n')
    const fingerprint = await frontendFingerprint(root)
    git('add', 'apps/web/src')
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '-qm', 'Modifier la couleur')
    expect(await frontendFingerprint(root)).toBe(fingerprint)
    expect(hook({ hook_event_name: 'Stop' })).toBe(2)
    expect(hook({ hook_event_name: 'Stop', stop_hook_active: true })).toBe(2)

    writeFileSync(join(stampDir, 'pages.stamp'), fingerprint)
    expect(hook({ hook_event_name: 'Stop', stop_hook_active: true })).toBe(0)

    const assets = join(root, 'apps', 'web', 'static')
    mkdirSync(assets)
    writeFileSync(join(assets, 'police.woff2'), 'Exemple synthétique')
    expect(hook({ hook_event_name: 'Stop', stop_hook_active: true })).toBe(2)
    rmSync(join(assets, 'police.woff2'))
    expect(hook({ hook_event_name: 'Stop', stop_hook_active: true })).toBe(0)

    writeFileSync(doctrineIndex, '{"articles":{"exemple":[]}}\n')
    expect(hook({ hook_event_name: 'Stop', stop_hook_active: true })).toBe(2)
    writeFileSync(doctrineIndex, '{"articles":{}}\n')
    expect(hook({ hook_event_name: 'Stop', stop_hook_active: true })).toBe(0)

    writeFileSync(join(root, 'scripts', 'smoke-web.ts'), '// Contrôle modifié\n')
    expect(hook({ hook_event_name: 'Stop', stop_hook_active: true })).toBe(2)
  } finally {
    rmSync(root, { recursive: true })
  }
})
