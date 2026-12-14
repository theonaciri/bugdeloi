import { expect, test } from 'bun:test'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix, win32 } from 'node:path'
import { frontendFile, routePattern } from './impeccable-stamp.ts'

const hook = (event: Record<string, unknown>, script = join(import.meta.dir, 'impeccable-hook.ts')) =>
  Bun.spawnSync([process.execPath, script], {
    stdin: Buffer.from(JSON.stringify(event)),
  }).exitCode

test('la fin de session n’est jamais bloquée, même par une configuration antérieure', () => {
  expect(hook({ hook_event_name: 'Stop', session_id: 'test' })).toBe(0)
  expect(hook({ hook_event_name: 'SessionStart', source: 'startup', session_id: 'test' })).toBe(0)
})

test('n’échoue pas si node_modules/.bin/impeccable est absent du clone', () => {
  const root = mkdtempSync(join(tmpdir(), 'bugdeloi-impeccable-hook-'))
  try {
    mkdirSync(join(root, 'scripts'), { recursive: true })
    mkdirSync(join(root, 'apps', 'web', 'src'), { recursive: true })
    for (const file of ['impeccable-hook.ts', 'impeccable-stamp.ts']) {
      copyFileSync(join(import.meta.dir, file), join(root, 'scripts', file))
    }
    const target = join(root, 'apps', 'web', 'src', 'app.css')
    writeFileSync(target, 'body { color: black; }\n')
    expect(
      hook(
        { hook_event_name: 'PostToolUse', tool_input: { file_path: target } },
        join(root, 'scripts', 'impeccable-hook.ts'),
      ),
    ).toBe(0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('reconnaît un fichier du front-end sous Linux et sous Windows', () => {
  expect(frontendFile('/depot', '/depot/apps/web/src/app.css', posix)).toBe('apps/web/src/app.css')
  expect(frontendFile('C:\\depot', 'C:\\depot\\apps\\web\\src\\app.css', win32)).toBe('apps/web/src/app.css')
  expect(frontendFile('C:\\depot', 'C:\\depot\\docs\\app.css', win32)).toBeNull()
  expect(frontendFile('/depot', '/ailleurs/apps/web/src/app.css', posix)).toBeNull()
})

test('déduit la même route avec les deux séparateurs', () => {
  for (const sep of ['/', '\\']) {
    expect(routePattern(['a', '[handle]', '+page.svelte'].join(sep))).toBe('/a/[handle]')
    expect(routePattern(['(site)', 'live', '+page.svelte'].join(sep))).toBe('/live')
  }
  expect(routePattern('+page.svelte')).toBe('/')
})
