import { readFile } from 'node:fs/promises'
import { arch as hostArch } from 'node:os'

/** Architectures pour lesquelles une image Catala est verrouillée. */
export const IMAGE_ARCHS = ['arm64', 'amd64'] as const
export type ImageArch = (typeof IMAGE_ARCHS)[number]

export interface ImageLock {
  catala: string
  /** Dépôt et tag lisibles. Les exécutions et les certificats utilisent `imageRef`, jamais le tag. */
  image: string
  digest: string
  arch: ImageArch
}

/**
 * Un fichier par architecture : `image.lock.json` (arm64, référence historique des certificats) et
 * `image.lock.amd64.json` (image publique, la même que la CI).
 */
export const LOCK_FILES: Record<ImageArch, string> = {
  arm64: 'image.lock.json',
  amd64: 'image.lock.amd64.json',
}

const digestPattern = /^sha256:[a-f0-9]{64}$/
const repositories = ['localhost/bugdeloi-catala', 'ghcr.io/theonaciri/bugdeloi-catala']

/** Nom Podman de l'architecture (`x64` pour Node devient `amd64`) ; `null` si aucune image n'est verrouillée. */
export function imageArch(node: string = hostArch()): ImageArch | null {
  const name = node === 'x64' ? 'amd64' : node
  return IMAGE_ARCHS.find((known) => known === name) ?? null
}

export function parseImageLock(value: unknown, expected: ImageArch): ImageLock {
  const lock = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const { catala, image, digest, arch } = lock
  if (
    typeof catala !== 'string' ||
    !/^\d+\.\d+\.\d+$/.test(catala) ||
    typeof image !== 'string' ||
    !repositories.some((repository) => image === `${repository}:${catala}`) ||
    typeof digest !== 'string' ||
    !digestPattern.test(digest) ||
    arch !== expected
  ) {
    throw new Error('Verrou de l’image Catala invalide.')
  }
  return { catala, image, digest, arch: expected }
}

/** Référence immuable `dépôt@sha256:…`, consignée dans les certificats. */
export function imageRef({ image, digest }: Pick<ImageLock, 'image' | 'digest'>): string {
  return `${image.slice(0, image.lastIndexOf(':'))}@${digest}`
}

/** Commande qui installe l'image manquante : récupération par digest, ou construction locale. */
export function installHint(lock: ImageLock): string {
  return lock.image.startsWith('localhost/')
    ? `nice podman build -t ${lock.image} infra/catala`
    : `podman pull ${imageRef(lock)}`
}

/** Lit le verrou de l'architecture demandée (celle de l'hôte par défaut) dans `directory` (`infra/catala`). */
export async function loadImageLock(
  directory: string | URL,
  arch: ImageArch | null = imageArch(),
): Promise<ImageLock> {
  if (!arch) throw new Error(`Aucune image Catala verrouillée pour l’architecture ${hostArch()}.`)
  const path =
    directory instanceof URL ? new URL(LOCK_FILES[arch], directory) : `${directory}/${LOCK_FILES[arch]}`
  return parseImageLock(JSON.parse(await readFile(path, 'utf8')), arch)
}
