import { IMAGE_ARCHS, type ImageArch, imageArch, imageRef, readImageLock } from '@bugdeloi/runner'
import lockAmd64 from '../../../infra/mlang/image.lock.amd64.json'
import lockArm64 from '../../../infra/mlang/image.lock.json'
import presence from '../../../infra/mlang/presence.lock.json'
import { hashOf } from '../../sweep/src/certificate.ts'
import type { Certificate } from './compare.ts'

/**
 * Verrous du moteur DGFiP, un par architecture. Le fichier arm64 garde sa forme d'origine : son empreinte est
 * consignée dans les certificats C0.10.
 */
export const mlangLocks: Record<ImageArch, typeof lockArm64> = { arm64: lockArm64, amd64: lockAmd64 }

/**
 * Binaires du protocole v2, qui distingue une sortie non définie d'un zéro. Mêmes sources et mêmes règles M que ci-dessus. Verrou séparé : une
 * architecture absente n'a pas encore été construite.
 */
export const presenceLocks: Partial<Record<ImageArch, { binarySha256: string }>> = presence

export function hostArch(): ImageArch {
  const arch = imageArch()
  if (!arch) throw new Error('Aucune image ni aucun moteur DGFiP verrouillé pour cette architecture.')
  return arch
}

/** Valeurs épinglées qui dépendent de la machine : mêmes sources et mêmes versions, binaire différent. */
async function platformPins(arch: ImageArch): Promise<{ image: string; oracle: Record<string, string> }> {
  const mlang = mlangLocks[arch]
  return {
    image: imageRef(await readImageLock(arch)),
    oracle: { mlang_build_lock_sha256: hashOf(mlang), dgfip_m_binary_sha256: mlang.binarySha256 },
  }
}

/**
 * Transpose les épingles d'un certificat vers l'architecture `target`. Seules changent l'image Catala et le
 * binaire DGFiP, et seulement si toutes les épingles de plateforme viennent du verrou d'une même architecture.
 * Les autres valeurs restent celles du certificat : le rejeu exige ensuite des mesures identiques.
 */
export async function pinsForPlatform(
  pinned: Certificate['pinned'],
  target: ImageArch = hostArch(),
): Promise<{ pinned: Certificate['pinned']; from: ImageArch | null }> {
  for (const from of IMAGE_ARCHS) {
    const source = await platformPins(from)
    if (pinned.catala_image !== source.image) continue
    const known = Object.entries(source.oracle)
    if (known.some(([key, value]) => key in pinned.oracle_versions && pinned.oracle_versions[key] !== value))
      continue
    const local = await platformPins(target)
    const oracle = Object.fromEntries(
      Object.entries(pinned.oracle_versions).map(([key, value]) => [key, local.oracle[key] ?? value]),
    )
    return { pinned: { ...pinned, catala_image: local.image, oracle_versions: oracle }, from }
  }
  return { pinned, from: null }
}
