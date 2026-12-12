import { afterAll, beforeAll, expect, test } from 'bun:test'
import { type ImageLock, imageRef } from '../packages/runner/src/index.ts'
import { detectEngineAndImage } from './lib/catala-image.ts'

// Le moteur imposé par l'environnement du poste ne doit pas changer le résultat.
const forcedEngine = process.env.BDL_CONTAINER_ENGINE
beforeAll(() => {
  delete process.env.BDL_CONTAINER_ENGINE
})
afterAll(() => {
  if (forcedEngine !== undefined) process.env.BDL_CONTAINER_ENGINE = forcedEngine
})

const digest = `sha256:${'a'.repeat(64)}`
const lock: ImageLock = {
  catala: '1.3.2',
  image: 'localhost/bugdeloi-catala:1.3.2',
  digest,
  arch: 'arm64',
}

/** Faux moteur : réponse de `image inspect` selon la référence demandée. */
const engine =
  (name: string, images: Record<string, { id: string; arch: string; digest: string }>) =>
  (command: string[]): string | null => {
    if (command[0] !== name) return null
    if (command[1] === 'version') return ''
    const image = images[command.at(-1) ?? '']
    if (!image) return null
    return (command[4] ?? '')
      .replace('{{.Id}}', image.id)
      .replace('{{.Architecture}}', image.arch)
      .replace('{{.Digest}}', image.digest)
  }

test('l’image est lancée par son identifiant, trouvée par digest', async () => {
  for (const name of ['podman', 'docker']) {
    const run = engine(name, { [imageRef(lock)]: { id: 'bon', arch: 'arm64', digest } })
    expect(await detectEngineAndImage(run, lock)).toEqual({ engine: name, image: 'bon' })
  }
})

test('un tag local est accepté seulement si son digest et son architecture sont ceux du verrou', async () => {
  const tagged = (image: { id: string; arch: string; digest: string }) =>
    detectEngineAndImage(engine('podman', { [lock.image]: image }), lock)
  expect(await tagged({ id: 'bon', arch: 'arm64', digest })).toEqual({ engine: 'podman', image: 'bon' })
  await expect(
    tagged({ id: 'republiee', arch: 'arm64', digest: `sha256:${'b'.repeat(64)}` }),
  ).rejects.toThrow('absente')
  await expect(tagged({ id: 'autre', arch: 'amd64', digest })).rejects.toThrow('absente')
})

test('sans image ni moteur, l’erreur dit quoi faire', async () => {
  await expect(detectEngineAndImage(engine('podman', {}), lock)).rejects.toThrow('podman build -t localhost/')
  await expect(detectEngineAndImage(() => null, lock)).rejects.toThrow('Aucun moteur de conteneur')
})
