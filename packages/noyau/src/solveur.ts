/** Z3 épinglé : l'archive officielle et le programme extrait sont comparés à `solveur.lock.json` avant tout usage. */
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Obligation } from './preuves.ts'
import verrou from './solveur.lock.json'

export const SOLVEUR = { nom: 'z3', version: verrou.version }
/** Effort maximal par obligation. Compté en opérations, donc le même sur toutes les machines, au contraire d'un délai. */
export const EFFORT = 50_000_000

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

export async function installerSolveur(): Promise<string> {
  const cible = (verrou.binaires as Record<string, { url: string; archive: string; binaire: string }>)[
    process.arch
  ]
  if (process.platform !== 'linux' || !cible)
    throw new Error(`Aucun ${SOLVEUR.nom} épinglé pour ${process.platform}/${process.arch}`)
  const dossier = join(
    process.env.BUGDELOI_CACHE ?? join(homedir(), '.cache/bugdeloi'),
    `z3-${verrou.version}`,
  )
  const chemin = join(dossier, cible.binaire.slice(0, 16))
  if (existsSync(chemin) && sha(readFileSync(chemin)) === cible.binaire) return chemin
  mkdirSync(dossier, { recursive: true })
  const reponse = await fetch(cible.url)
  if (!reponse.ok) throw new Error(`Téléchargement de Z3 refusé : ${reponse.status}`)
  const archive = new Uint8Array(await reponse.arrayBuffer())
  if (sha(archive) !== cible.archive) throw new Error('Archive Z3 différente de celle qui est épinglée')
  const provisoire = join(dossier, `${process.pid}.zip`)
  writeFileSync(provisoire, archive)
  try {
    const p = Bun.spawnSync(['unzip', '-p', provisoire, '*/bin/z3'])
    if (p.exitCode !== 0 || sha(p.stdout) !== cible.binaire)
      throw new Error('Programme Z3 différent de celui qui est épinglé')
    writeFileSync(`${chemin}.${process.pid}`, p.stdout)
    chmodSync(`${chemin}.${process.pid}`, 0o755)
    renameSync(`${chemin}.${process.pid}`, chemin)
  } finally {
    rmSync(provisoire, { force: true })
  }
  return chemin
}

export interface Resultat {
  id: string
  tenue: boolean
  reponse: string
}

/** Pose toutes les obligations. Chacune part d'un état vierge : aucune ne peut profiter des hypothèses d'une autre. */
export async function prouver(liste: readonly Obligation[]): Promise<Resultat[]> {
  if (!liste.length) return []
  const z3 = await installerSolveur()
  const script = liste.map((o) => `(reset)\n(set-option :rlimit ${EFFORT})\n${o.smt}\n(check-sat)\n`).join('')
  const p = Bun.spawn([z3, '-in', '-smt2'], { stdin: new Blob([script]), stdout: 'pipe', stderr: 'pipe' })
  const [sortie, erreur] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
  const code = await p.exited
  const lignes = sortie.trim().split('\n')
  if (code !== 0 || lignes.length !== liste.length || lignes.some((l) => !/^(?:sat|unsat|unknown)$/.test(l)))
    throw new Error(
      `Réponse inattendue de Z3 : ${(lignes.find((l) => l.startsWith('(error')) ?? sortie + erreur).slice(0, 600)}`,
    )
  return liste.map((o, i) => ({ id: o.id, reponse: lignes[i] as string, tenue: lignes[i] === o.attendu }))
}
