import { chmod, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { CatalaResult, Engines } from '../../packages/compare/src/engines.ts'
import { git } from '../../packages/compare/src/engines.ts'
import { imageRef, readImageLock } from '../../packages/runner/src/index.ts'
import { buildPythonHarness } from '../../scripts/lib/catala-python.ts'
import { foyerIR, PROFILS_IR } from '../c0.8-openfisca/scenarios.ts'

export const racine = resolve(import.meta.dir, '../..')
export const venv = join(racine, 'replications/c0.8-openfisca/.venv/bin/python')
const section = 'cgi/livre1/partie1/titre1/chapitre1'
export const fichierNoyau = `${section}/section5/noyau_ir.catala_fr`
export const fichierAssiette = `${section}/section5/assiette_ir.catala_fr`
export const fichier83 = `${section}/section2/sous-section1/v/2/article_83.catala_fr`

export const sha256 = (texte: string) => new Bun.CryptoHasher('sha256').update(texte).digest('hex')

/** Source du corpus à une révision : jamais la copie de travail, pour que le rejeu soit épinglé. */
export function source(revision: string, fichier: string) {
  const lu = git(['show', `${revision}:corpus/${fichier}`])
  if (lu.exitCode !== 0) throw new Error(lu.stderr.toString())
  return lu.stdout.toString()
}

/** Premier moteur de conteneurs qui possède l'image Catala épinglée, ou `null`. */
export async function moteurDisponible(): Promise<string | null> {
  const image = imageRef(await readImageLock())
  for (const nom of ['podman', 'docker']) {
    if (!Bun.which(nom)) continue
    const vu = Bun.spawnSync([nom, 'image', 'inspect', image], { stdout: 'ignore', stderr: 'ignore' })
    if (vu.exitCode === 0) return nom
  }
  return null
}

/**
 * Exécute un script Python dans l'image Catala épinglée par digest, hors réseau et en lecture seule. Le lanceur du
 * dépôt (`packages/runner`) exige Podman sans privilèges ; celui-ci accepte aussi Docker, avec les mêmes restrictions.
 */
export async function executer(fichiers: Record<string, string>): Promise<unknown> {
  const moteur = await moteurDisponible()
  if (!moteur) throw new Error('Image Catala épinglée absente de Podman et de Docker.')
  const dossier = await mkdtemp(join(tmpdir(), 'bdl-ecarts-'))
  const nom = `bdl-ecarts-${crypto.randomUUID()}`
  try {
    await chmod(dossier, 0o755)
    for (const [chemin, contenu] of Object.entries(fichiers)) {
      await mkdir(dirname(join(dossier, chemin)), { recursive: true })
      await Bun.write(join(dossier, chemin), contenu)
    }
    const processus = Bun.spawn(
      [
        moteur,
        'run',
        '--rm',
        `--name=${nom}`,
        '--pull=never',
        '--network=none',
        '--read-only',
        '--security-opt=no-new-privileges',
        '--cap-drop=ALL',
        '--user=65534:65534',
        '--tmpfs=/tmp:rw,nodev,nosuid,size=128m,mode=1777',
        '--tmpfs=/build:rw,nodev,nosuid,exec,size=1g,mode=1777',
        '--memory=1g',
        '--cpus=1',
        '--pids-limit=128',
        '--env=CLERK_BUILD_DIR=/build',
        '--env=CLERK_TARGET_DIR=/build/targets',
        '--workdir=/work',
        `--volume=${dossier}:/work:ro`,
        imageRef(await readImageLock()),
        'python3',
        '/work/run.py',
      ],
      { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
    )
    const minuteur = setTimeout(() => processus.kill('SIGKILL'), 240_000)
    const [sortie, erreur, code] = await Promise.all([
      new Response(processus.stdout).text(),
      new Response(processus.stderr).text(),
      processus.exited,
    ])
    clearTimeout(minuteur)
    if (code !== 0) throw new Error(`Catala (code ${code}) : ${erreur}\n${sortie}`)
    return JSON.parse(sortie)
  } finally {
    // Sans effet si le conteneur s'est arrêté seul (`--rm`).
    Bun.spawnSync([moteur, 'rm', '--force', nom], { stdout: 'ignore', stderr: 'ignore' })
    await rm(dossier, { recursive: true, force: true })
  }
}

// Profils du comparateur C0.9 (`packages/compare/src/engines.ts`, liste non exportée). Le test du nombre
// et des identifiants de foyers (1 794, dont ceux des certificats) détecte une dérive de cette copie.
const profils = [
  ...PROFILS_IR,
  ...[0, 1, 2, 3, 4, 5, 6, 7]
    .flatMap((enfants) =>
      (['Célibataire', 'ImpositionCommune', 'Veuf'] as const).map((situationFamiliale, i) => ({
        id: `famille-${i}-${enfants}`,
        situationFamiliale,
        enfants,
      })),
    )
    .filter(
      (p) =>
        !PROFILS_IR.some(
          (q) =>
            q.situationFamiliale === p.situationFamiliale &&
            q.enfants === p.enfants &&
            !q.domicileFiscal &&
            !q.appreciationVitSeul,
        ),
    ),
]

/** Moteur Catala au format du comparateur : mêmes harnais, adaptateur et foyers que C0.9. */
export const catala: Engines['catala'] = async (mapping, revision, scenarios) => {
  const harnais = buildPythonHarness('source.catala_fr', 'Noyau_ir', true, '/work')
  const adaptateur = await Bun.file(join(racine, 'packages/compare/src/catala_ir.py')).text()
  return (await executer({
    'source.catala_fr': source(revision, mapping.catala.file),
    'run.py': `${harnais}\n${adaptateur}\nprint(json.dumps(run(mod, rt, json.load(open('/work/input.json'))), allow_nan=False))\n`,
    'input.json': JSON.stringify({
      mapping,
      scenarios: scenarios ?? null,
      profiles: profils.map((profil) => foyerIR(profil, 0)),
      witnesses: [0, 30_000, 60_000, 120_000, 300_000],
    }),
  })) as CatalaResult[]
}
