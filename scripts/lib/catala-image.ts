import { type ImageLock, imageRef, readImageLock } from '../../packages/runner/src/index.ts'

const ENGINES = ['podman', 'docker']

/** Lance une commande et rend sa sortie, ou `null` si elle échoue. */
type Run = (command: string[]) => string | null

const spawn: Run = (command) => {
  try {
    const run = Bun.spawnSync(command, { stdout: 'pipe', stderr: 'ignore' })
    return run.exitCode === 0 ? run.stdout.toString().trim() : null
  } catch {
    return null
  }
}

/** Identifiant de l'image verrouillée, ou `null`. Un tag ne suffit jamais : son digest est comparé au verrou. */
function lockedImageId(engine: string, lock: ImageLock, run: Run): string | null {
  const inspect = (format: string, reference: string) =>
    run([engine, 'image', 'inspect', '--format', format, reference])?.split(' ') ?? []
  // Désignée par digest, l'image est celle du verrou ou n'est pas trouvée.
  const [id, arch] = inspect('{{.Id}} {{.Architecture}}', imageRef(lock))
  if (id && arch === lock.arch) return id
  // Podman n'indexe parfois une construction locale que par son tag. Docker n'a pas de champ Digest.
  if (engine !== 'podman') return null
  const [localId, localArch, digest] = inspect('{{.Id}} {{.Architecture}} {{.Digest}}', lock.image)
  return localId && localArch === lock.arch && digest === lock.digest ? localId : null
}

/**
 * Moteur de conteneur et image Catala des scripts N4 : l'image du verrou de l'architecture, par son identifiant
 * immuable. Aucune image n'est téléchargée pendant un contrôle. `BDL_CONTAINER_ENGINE` choisit le moteur.
 */
export async function detectEngineAndImage(
  run: Run = spawn,
  lock?: ImageLock,
): Promise<{ engine: string; image: string }> {
  const forced = process.env.BDL_CONTAINER_ENGINE
  const engine = (forced ? [forced] : ENGINES).find((name) => run([name, 'version']) !== null)
  if (!engine) throw new Error('Aucun moteur de conteneur (podman ou docker) disponible.')
  const expected = lock ?? (await readImageLock())
  const image = lockedImageId(engine, expected, run)
  if (image) return { engine, image }
  const command = expected.image.startsWith('localhost/')
    ? `nice ${engine} build -t ${expected.image} -f infra/catala/Containerfile infra/catala`
    : `${engine} pull ${imageRef(expected)}`
  throw new Error(
    `Image Catala ${expected.catala} (${expected.arch}, ${expected.digest}) absente. Installation : ${command}`,
  )
}
