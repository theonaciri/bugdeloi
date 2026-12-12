import { imageRef, readImageLock } from '../../packages/runner/src/index.ts'

const ENGINES = ['podman', 'docker']

function succeeds(command: string[]): boolean {
  try {
    return Bun.spawnSync(command, { stdout: 'ignore', stderr: 'ignore' }).exitCode === 0
  } catch {
    return false
  }
}

/**
 * Moteur de conteneur et image Catala des scripts N4. `BDL_CONTAINER_ENGINE` et `BDL_CATALA_IMAGE` l'emportent.
 * Sinon, l'image est celle du verrou de l'architecture : par digest, ou par tag si Podman n'indexe la
 * construction locale que sous ce nom. Aucune image n'est téléchargée pendant un contrôle.
 */
export async function detectEngineAndImage(
  run: (command: string[]) => boolean = succeeds,
): Promise<{ engine: string; image: string }> {
  const forced = process.env.BDL_CONTAINER_ENGINE
  const engine = (forced ? [forced] : ENGINES).find((name) => run([name, 'version']))
  if (!engine) throw new Error('Aucun moteur de conteneur (podman ou docker) disponible.')

  const exists = (image: string) => run([engine, 'image', 'inspect', image])
  const preferred = process.env.BDL_CATALA_IMAGE
  if (preferred) {
    if (!exists(preferred)) throw new Error(`Image BDL_CATALA_IMAGE absente : ${preferred}.`)
    return { engine, image: preferred }
  }
  const lock = await readImageLock()
  const image = [imageRef(lock), lock.image].find(exists)
  if (!image) {
    const command = lock.image.startsWith('localhost/')
      ? `nice ${engine} build -t ${lock.image} -f infra/catala/Containerfile infra/catala`
      : `${engine} pull ${imageRef(lock)}`
    throw new Error(`Image Catala ${lock.catala} (${lock.arch}) absente. Installation : ${command}`)
  }
  return { engine, image }
}
