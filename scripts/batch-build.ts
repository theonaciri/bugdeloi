#!/usr/bin/env bun
/** Barrière locale : le coordinateur fournit les identifiants prêts du même clone.
 * Le coordinateur maintient les baux pendant le contrôle par chemins (bdl.sh beat --all).
 * --submit délègue contrôle et publication ensemble, sans recompilation préalable. */
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const MAX_BATCH = 30
const usage = `bun scripts/batch-build.ts [--dry-run] [--submit] <task_id>… (1 à ${MAX_BATCH})`

/** git.exe se trouve dans cmd, bin ou mingw64/bin selon le terminal qui lance Bun. */
export function gitBash(git: string | null) {
  const roots = [
    git && join(dirname(git), '..'),
    git && join(dirname(git), '../..'),
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'Git'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'Git'),
  ]
  for (const root of roots) {
    if (root && existsSync(join(root, 'bin', 'bash.exe'))) return join(root, 'bin', 'bash.exe')
  }
  throw new Error('Git Bash introuvable. Installer Git pour Windows ou lancer Bun depuis WSL 2.')
}

export function batchShell() {
  if (process.platform !== 'win32') return 'bash'
  // Le bash.exe de System32 lance WSL sans les outils du PATH de Git Bash.
  return gitBash(Bun.which('git.exe'))
}

export function readLease(id: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)) throw Error(usage)
  const file = `.bdl/leases/${id}.json`
  try {
    if (
      lstatSync('.bdl').isSymbolicLink() ||
      lstatSync('.bdl/leases').isSymbolicLink() ||
      !lstatSync(file).isFile()
    )
      throw new Error()
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    // Une erreur de JSON peut contenir une partie du jeton privé.
    throw new Error(`Bail local absent ou illisible pour ${id}.`)
  }
}

/** `max` borne le nombre d'identifiants : la limite de dépôt par défaut, mais l'atelier s'en sert
 *  aussi pour valider l'homogénéité d'un lot plus grand avant de le découper. */
export function planBuild(
  ids: string[],
  submit: boolean,
  load = readLease,
  max = MAX_BATCH,
): string[][] {
  if (!ids.length || ids.length > max || ids.some((id) => !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id))) {
    throw new Error(usage)
  }
  if (new Set(ids).size !== ids.length) throw new Error('Tâche répétée dans le lot.')
  const paths = new Set<string>()
  const groups = new Set<string>()
  let oracle = false
  for (const id of ids) {
    const { task, origin, family, model } = load(id) ?? {}
    if (
      task?.id !== id ||
      !['analyst', 'translate', 'oracle'].includes(task.role) ||
      !Array.isArray(task.allowed_paths) ||
      !task.allowed_paths.length ||
      ![origin, family, model].every((v) => typeof v === 'string' && v.length > 0) ||
      !/^(?:https:\/\/(?:[a-zA-Z0-9.-]+|\[[a-fA-F0-9:]+\])|http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]))(?::\d+)?$/.test(
        origin,
      )
    )
      throw new Error(`Bail local invalide pour ${id}.`)
    oracle = task.role === 'oracle'
    groups.add(JSON.stringify([origin, task.role, ...(submit ? [family, model] : [])]))
    if (groups.size !== 1)
      throw new Error('Séparer les guichets et les rôles, ainsi que les modèles et familles pour publier.')
    if (!oracle && task.blind_to != null && (!Array.isArray(task.blind_to) || task.blind_to.length)) {
      throw new Error(`Lecture du corpus interdite pour ${id}.`)
    }
    for (const raw of task.allowed_paths) {
      if (
        typeof raw !== 'string' ||
        !raw.split('/').every((part) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part))
      ) {
        throw new Error(`Chemin invalide pour ${id}.`)
      }
      const path = raw.startsWith('corpus/') ? raw : `corpus/${raw}`
      const format = oracle
        ? /^corpus\/oracles\/.+\.yaml$/
        : task.role === 'analyst'
          ? /^corpus\/analyses\/[^/]+\.md$/
          : /^corpus\/.+\.catala_fr$/
      if (!format.test(path) || paths.has(path)) throw new Error(`Chemin incompatible ou répété pour ${id}.`)
      paths.add(path)
    }
  }
  if (submit) return [[ids.length === 1 ? 'submit' : 'submit-batch', ...ids]]
  // Le contrôle de l'oracle doit conserver la signature publique de son bail.
  if (oracle || ids.length === 1) return ids.map((id) => ['check', id])
  return [['check', ...paths]]
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  if (args.includes('--help')) {
    console.log(usage)
    process.exit(0)
  }
  try {
    const ids = args.filter((arg) => arg !== '--submit' && arg !== '--dry-run')
    // Le contrôle par chemins ne charge pas les baux lui-même. Conserver leur guichet
    // même si le contributeur a modifié sa configuration depuis la réservation.
    let origin: string | undefined
    const commands = planBuild(ids, args.includes('--submit'), (id) => {
      const lease = readLease(id)
      origin = lease?.origin
      return lease
    })
    console.log(`${ids.length} tâche(s), ${commands.length} commande(s) du client officiel.`)
    for (const command of commands) {
      console.log('tools/bdl.sh', ...command)
      if (args.includes('--dry-run')) continue
      const child = Bun.spawn([batchShell(), 'tools/bdl.sh', ...command], {
        env: { ...process.env, BDL_ORIGIN: origin },
        stdout: 'inherit',
        stderr: 'inherit',
        stdin: 'inherit',
      })
      const status = await child.exited
      if (status !== 0) process.exit(status)
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : usage)
    process.exitCode = 1
  }
}
