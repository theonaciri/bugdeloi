import { expect, test } from 'bun:test'
import { join, posix, win32 } from 'node:path'
import { frontendFile, routePattern } from './impeccable-stamp.ts'

const hook = (event: Record<string, unknown>) =>
  Bun.spawnSync([process.execPath, join(import.meta.dir, 'impeccable-hook.ts')], {
    stdin: Buffer.from(JSON.stringify(event)),
  }).exitCode

test('la fin de session n’est jamais bloquée, même par une configuration antérieure', () => {
  expect(hook({ hook_event_name: 'Stop', session_id: 'test' })).toBe(0)
  expect(hook({ hook_event_name: 'SessionStart', source: 'startup', session_id: 'test' })).toBe(0)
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
