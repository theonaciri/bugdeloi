import { expect, test } from 'bun:test'
import { readdir } from 'node:fs/promises'
import {
  IMAGE_ARCHS,
  imageArch,
  imageRef,
  installHint,
  LOCK_FILES,
  loadImageLock,
  parseImageLock,
} from './image-lock.ts'

const directory = new URL('../../../infra/catala/', import.meta.url)
const repo = (path: string) => Bun.file(new URL(`../../../${path}`, import.meta.url))

test('chaque architecture a son verrou, avec la même version de Catala', async () => {
  const locks = await Promise.all(IMAGE_ARCHS.map((arch) => loadImageLock(directory, arch)))
  expect(locks.map((lock) => lock.arch)).toEqual([...IMAGE_ARCHS])
  expect(new Set(locks.map((lock) => lock.catala)).size).toBe(1)
  expect(new Set(locks.map((lock) => lock.digest)).size).toBe(locks.length)
  const files = (await readdir(directory)).filter((name) => name.startsWith('image.lock'))
  expect(files.sort()).toEqual(Object.values(LOCK_FILES).sort())
})

test('les moteurs DGFiP partent de l’image Catala verrouillée de leur architecture', async () => {
  for (const arch of IMAGE_ARCHS) {
    const catala = await loadImageLock(directory, arch)
    const mlang = await repo(`infra/mlang/${LOCK_FILES[arch]}`).json()
    expect([mlang.arch, mlang.baseImage, mlang.baseDigest]).toEqual([arch, catala.image, catala.digest])
  }
})

test('la CI contrôle le corpus avec l’image du verrou amd64', async () => {
  const workflow = await repo('.github/workflows/corpus-check.yml').text()
  const { digest } = await loadImageLock(directory, 'amd64')
  expect(workflow.match(/bugdeloi-catala@(sha256:[a-f0-9]{64})/)?.[1]).toBe(digest)
})

test('l’architecture de Node est traduite, une architecture sans image est refusée', async () => {
  expect(imageArch('x64')).toBe('amd64')
  expect(imageArch('arm64')).toBe('arm64')
  expect(imageArch('riscv64')).toBeNull()
  await expect(loadImageLock(directory, null)).rejects.toThrow('Aucune image Catala verrouillée')
})

test('un verrou d’une autre architecture, d’un autre dépôt ou sans digest est refusé', async () => {
  const lock = await loadImageLock(directory, 'amd64')
  expect(parseImageLock(lock, 'amd64')).toEqual(lock)
  expect(() => parseImageLock(lock, 'arm64')).toThrow('invalide')
  expect(() => parseImageLock({ ...lock, image: 'docker.io/autre/catala:1.3.2' }, 'amd64')).toThrow(
    'invalide',
  )
  expect(() => parseImageLock({ ...lock, digest: 'latest' }, 'amd64')).toThrow('invalide')
  expect(() => parseImageLock(null, 'amd64')).toThrow('invalide')
})

test('la référence est immuable et la commande d’installation suit la provenance', async () => {
  const [arm64, amd64] = await Promise.all(IMAGE_ARCHS.map((arch) => loadImageLock(directory, arch)))
  if (!arm64 || !amd64) throw new Error('Verrous attendus.')
  expect(imageRef(amd64)).toBe(`ghcr.io/theonaciri/bugdeloi-catala@${amd64.digest}`)
  expect(imageRef(arm64)).toBe(`localhost/bugdeloi-catala@${arm64.digest}`)
  expect(installHint(amd64)).toBe(`podman pull ${imageRef(amd64)}`)
  expect(installHint(arm64)).toContain('podman build -t localhost/bugdeloi-catala:1.3.2')
})
