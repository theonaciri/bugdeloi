import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { sha256Hex } from '@bugdeloi/core/legi'
import { foyerIR } from '../../../../replications/c0.8-openfisca/scenarios.ts'
import irMapping from '../../../compare/mappings/LEGIARTI000053542636.v1.json'
import { dgfipEngine } from '../../../compare/src/dgfip.ts'
import { parseMapping } from '../../../compare/src/mapping.ts'
import { lireTrajectoire, profil, type Sortie } from './chaine-revenu.ts'

const racine = resolve(import.meta.dir, '../../../..')
const clone = process.env.BUGDELOI_COMPARE_DIR ?? join(homedir(), '.local/share/bugdeloi/compare')
const postesOpenFisca = [
  'rni',
  'ir_brut',
  'ir_plaf_qf',
  'decote_gain_fiscal',
  'ip_net',
  'impot_revenu_restant_a_payer',
] as const

// Un moteur de comparaison s'exécute avec les droits du balayage. On ne lance qu'une installation dont
// chaque entrée appartient à l'utilisateur courant ou à root, n'est pas modifiable par les autres, et ne
// l'est par le groupe que s'il s'agit du groupe principal de l'utilisateur. La règle s'applique :
// - au chemin lexical, depuis la racine qui contient l'installation ;
// - à la cible résolue de chaque lien symbolique et à tous ses dossiers parents, jusqu'à `/` ;
// - à toute l'arborescence chargée (le venv entier, dont `site-packages` et les fichiers `.pth`).
type Identite = { uid: number; gid: number | undefined }

function entreeFiable(p: string, { uid, gid }: Identite, parent = false) {
  const stat = lstatSync(p, { throwIfNoEntry: false })
  if (stat === undefined || (stat.uid !== uid && stat.uid !== 0)) return false
  // Les droits d'un lien symbolique ne servent pas : son propriétaire compte, puis sa cible.
  if (stat.isSymbolicLink()) return true
  // Dossier parent à bit collant (comme /tmp) : les autres ne peuvent ni renommer ni supprimer nos entrées.
  // Jamais dans l'installation elle-même, où ils pourraient ajouter un fichier (un `.pth`, par exemple).
  if (parent && stat.isDirectory() && (stat.mode & 0o1000) !== 0) return true
  return (stat.mode & 0o002) === 0 && ((stat.mode & 0o020) === 0 || stat.gid === gid)
}

function ancetres(p: string, jusqua = '/') {
  const chemins: string[] = []
  for (let q = p; ; q = dirname(q)) {
    chemins.push(q)
    if (q === jusqua || q === dirname(q)) return chemins
  }
}

// Suit le chemin dans l'ordre du noyau : depuis `/`, composant par composant. Chaque entrée traversée est
// contrôlée. Un lien est remplacé sur place par sa cible (depuis `/` si elle est absolue), et `..` remonte
// depuis le dossier physique atteint, pas depuis le chemin écrit. Aucun dossier traversé n'échappe donc
// au contrôle, même après `..` sous un lien. Les composants de `dedans` appartiennent à l'installation et
// n'admettent pas de bit collant. Au-delà de 40 liens, le chemin est refusé, comme le fait le noyau.
function cheminFiable(p: string, id: Identite, dedans: ReadonlySet<string> = new Set()): boolean {
  if (!entreeFiable('/', id, !dedans.has('/'))) return false
  const reste = resolve(p).split('/').filter(Boolean)
  let courant = '/'
  let liens = 0
  while (reste.length > 0) {
    const composant = reste.shift() as string
    if (composant === '.') continue
    if (composant === '..') {
      courant = dirname(courant)
      continue
    }
    const q = join(courant, composant)
    if (!entreeFiable(q, id, !dedans.has(q))) return false
    if (!lstatSync(q).isSymbolicLink()) {
      courant = q
      continue
    }
    if (++liens > 40) return false
    const cible = readlinkSync(q)
    reste.unshift(...cible.split('/').filter(Boolean))
    if (cible.startsWith('/')) courant = '/'
  }
  return true
}

// Contrôle le chemin suivi dans l'ordre du noyau, puis, par redondance, la forme physique (`realpath`)
// de la cible et chacun de ses dossiers parents jusqu'à `/`. La cible elle-même n'admet pas de bit
// collant ; ses parents, si.
function cibleFiable(p: string, id: Identite) {
  let cible: string
  try {
    cible = realpathSync(p)
  } catch {
    return false
  }
  return cheminFiable(p, id) && ancetres(cible).every((q, i) => entreeFiable(q, id, i > 0))
}

// Chemins qu'un fichier `.pth` ajoute au `sys.path` (Python les lit même avec `-I`), ou null si le fichier
// est refusé. La marque UTF-8 initiale est retirée, et les lignes sont découpées comme `str.splitlines()`
// (CPython 3.13 et suivants : `\r\n`, `\r`, `\n`, `\v`, `\f`, `\x1c` à `\x1e`, `\x85`, `\u2028`, `\u2029`) ;
// les commentaires et lignes vides sont ignorés. Sont refusés :
// - une ligne `import`, que Python exécute au démarrage : aucun code n'est admis hors des fichiers contrôlés ;
// - un composant `..` : Python le normalise depuis le chemin lexical de `site-packages`, qui peut différer
//   du dossier physique parcouru ici quand un dossier parent est un lien.
// - une ligne contenant U+FEFF ou U+001F : `trim` de JavaScript et `strip` de Python les traitent
//   différemment, si bien que le dossier contrôlé pourrait ne pas être celui que Python charge.
// Les autres chemins relatifs sont résolus depuis le dossier du fichier, comme le fait `site`.
// Séparateurs de `str.splitlines()` hors `\r\n` (traité à part).
const SEPARATEURS_LIGNE = new Set(
  [0x0a, 0x0b, 0x0c, 0x0d, 0x1c, 0x1d, 0x1e, 0x85, 0x2028, 0x2029].map((c) => String.fromCharCode(c)),
)

export function cheminsPth(fichier: string): string[] | null {
  const lignes = readFileSync(fichier, 'utf8')
    .replace(/^\uFEFF/, '')
    .replaceAll('\r\n', '\n')
    .split('')
    .map((c) => (SEPARATEURS_LIGNE.has(c) ? '\n' : c))
    .join('')
    .split('\n')
  if (lignes.some((l) => l.includes('\uFEFF') || l.includes(String.fromCharCode(0x1f)))) return null
  const chemins = lignes.map((l) => l.trimEnd()).filter((l) => l.trim() !== '' && !l.startsWith('#'))
  if (chemins.some((l) => /^import[ \t]/.test(l) || l.split(/[\\/]/).includes('..'))) return null
  return chemins.map((l) => resolve(dirname(fichier), l))
}

// Parcourt l'arborescence, y compris le contenu des dossiers atteints par un lien symbolique et des
// chemins listés dans les fichiers `.pth`. Un chemin `.pth` absent est refusé : un tiers pourrait le créer
// après le contrôle. Les dossiers sont repérés par leur chemin réel, ce qui évite les cycles.
function arborescenceFiable(racine: string, id: Identite): boolean {
  if (!entreeFiable(racine, id) || !cibleFiable(racine, id)) return false
  const vus = new Set<string>()
  const pile = [realpathSync(racine)]
  while (pile.length > 0) {
    const dossier = pile.pop() as string
    if (vus.has(dossier)) continue
    vus.add(dossier)
    for (const entree of readdirSync(dossier, { withFileTypes: true })) {
      const p = join(dossier, entree.name)
      if (!entreeFiable(p, id)) return false
      if (entree.isSymbolicLink()) {
        if (!cibleFiable(p, id)) return false
        const cible = realpathSync(p)
        if (lstatSync(cible).isDirectory()) pile.push(cible)
      } else if (entree.isDirectory()) pile.push(p)
      if (entree.name.endsWith('.pth')) {
        // Python résout les chemins relatifs depuis le dossier qui contient le `.pth`, pas depuis la cible
        // d'un lien : un `.pth` symbolique est refusé, plutôt que de deviner le dossier retenu par `site`.
        if (entree.isSymbolicLink()) return false
        if (!entree.isFile()) continue
        const ajoutes = cheminsPth(p)
        if (ajoutes === null) return false
        for (const ajoute of ajoutes) {
          if (!cibleFiable(ajoute, id)) return false
          const cible = realpathSync(ajoute)
          if (lstatSync(cible).isDirectory()) pile.push(cible)
        }
      }
    }
  }
  return true
}

// Un venv qui active les paquets système charge des dossiers hors de l'arborescence contrôlée. Lecture
// alignée sur `site.venv` (CPython 3.14, `Lib/site.py`) : `bin/pyvenv.cfg` prime s'il existe ; la dernière
// valeur de `include-system-site-packages` l'emporte ; sans cette clé, Python active les paquets système.
// Seul un `false` explicite est admis ; une configuration absente ou qui n'est pas un fichier ordinaire est
// refusée. À n'appeler qu'après le contrôle de l'arborescence : aucun tiers ne peut alors la modifier.
export function paquetsSystemeExclus(venv: string, python: string): boolean {
  const candidats = [join(dirname(python), 'pyvenv.cfg'), join(venv, 'pyvenv.cfg')]
  const cfg = candidats.find((f) => existsSync(f))
  if (cfg === undefined || !lstatSync(cfg).isFile()) return false
  let valeur = 'true'
  for (const ligne of readFileSync(cfg, 'utf8').split(/\r\n|\r|\n/)) {
    const i = ligne.indexOf('=')
    if (i < 0) continue
    if (ligne.slice(0, i).trim().toLowerCase() === 'include-system-site-packages')
      valeur = ligne
        .slice(i + 1)
        .trim()
        .toLowerCase()
  }
  return valeur === 'false'
}

export function installationFiable(
  dir: string,
  path: string,
  {
    arbre,
    venv = false,
    uid = process.getuid?.(),
    gid = process.getgid?.(),
  }: { arbre?: string; venv?: boolean; uid?: number; gid?: number } = {},
) {
  if (uid === undefined || relative(dir, path).startsWith('..')) return false
  if (arbre !== undefined && relative(dir, arbre).startsWith('..')) return false
  const id = { uid, gid }
  return (
    cheminFiable(path, id, new Set(ancetres(path, dir))) &&
    cibleFiable(path, id) &&
    (arbre === undefined || (arborescenceFiable(arbre, id) && (!venv || paquetsSystemeExclus(arbre, path))))
  )
}

// `venv` : l'arbre est un venv Python, dont la configuration doit exclure les paquets système.
async function disponible(chemin: string, arbre: string, venv = false) {
  for (const dir of [racine, clone]) {
    const path = resolve(dir, chemin)
    if (!(await Bun.file(path).exists())) continue
    if (!installationFiable(dir, path, { arbre: resolve(dir, arbre), venv }))
      throw new Error(`Installation non fiable (propriétaire ou droits d'écriture) : ${path}`)
    return path
  }
  return undefined
}

export async function simulerPaie(bruts: number[][]) {
  const python = await disponible(
    'replications/c0.8-openfisca/.venv/bin/python',
    'replications/c0.8-openfisca/.venv',
    true,
  )
  if (!python) throw new Error('Environnement Python C0.9 absent.')
  // Le script est lu une fois : les octets exécutés sont ceux dont l'empreinte est consignée.
  const adaptateur = await Bun.file(join(import.meta.dir, 'chaine_openfisca.py')).text()
  const execution = Bun.spawn([python, '-I', '-B', '-c', adaptateur], {
    stdin: Buffer.from(JSON.stringify(bruts)),
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 240_000,
    env: { LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' },
  })
  const [code, stdout, stderr] = await Promise.all([
    execution.exited,
    new Response(execution.stdout).text(),
    new Response(execution.stderr).text(),
  ])
  if (code !== 0) throw new Error(`Simulation OpenFisca incomplète (${code}) : ${stderr.trim().slice(-800)}`)
  const sortie = JSON.parse(stdout) as {
    versions: Record<string, string>
    resultats: Array<{ paies: unknown; ir: Record<(typeof postesOpenFisca)[number], number>; parts: number }>
  }
  if (sortie.resultats.length !== bruts.length) throw new Error('Nombre de sorties OpenFisca incohérent.')
  const lignes = bruts.map((brutsCentimes, i) => {
    const row = sortie.resultats[i]
    if (
      !row ||
      !Number.isFinite(row.parts) ||
      !postesOpenFisca.every((poste) => Number.isSafeInteger(row.ir?.[poste]))
    )
      throw new Error('Sortie OpenFisca incomplète.')
    const trajectoire = lireTrajectoire({ paies: row.paies, revenuNetImposableCentimes: row.ir.rni })
    if (trajectoire.paies.some((paie, j) => paie.salaire_de_base !== brutsCentimes[j]))
      throw new Error('Brut simulé par OpenFisca différent du brut demandé.')
    return { brutsCentimes, trajectoire, ir: row.ir, parts: row.parts }
  })
  return {
    provenancePaie: {
      moteur: 'OpenFisca-France',
      versions: sortie.versions,
      periode: profil.revenus,
      adaptateur_sha256: sha256Hex(adaptateur),
    },
    lignes,
  }
}

type LignePaie = Awaited<ReturnType<typeof simulerPaie>>['lignes'][number]

function comparerOpenFisca(
  lignes: LignePaie[],
  sorties: Sortie[],
  provenance: Awaited<ReturnType<typeof simulerPaie>>['provenancePaie'],
) {
  return {
    statut: 'compare',
    versions: provenance.versions,
    adaptateur_sha256: provenance.adaptateur_sha256,
    lignes: sorties.map((catala, i) => {
      const row = lignes[i]
      if (!row) throw new Error('Sortie OpenFisca absente.')
      const of = row.trajectoire
      const netAvantIr = of.paies.reduce((sum, p) => sum + p.salaire_net, 0)
      const irDu = -row.ir.impot_revenu_restant_a_payer
      const netApresIr = netAvantIr - irDu
      return {
        brutsCentimes: row.brutsCentimes,
        valeurs: { ...row.ir, parts: row.parts, salaireNetApresIrCentimes: netApresIr },
        ecarts: {
          rni: of.revenuNetImposableCentimes - catala.revenuNetImposableRattacheCentimes,
          parts: row.parts - catala.parts,
          bareme: row.ir.ir_brut - catala.impotCentimes.impot_brut_sans_plafond,
          plafonnement: row.ir.ir_plaf_qf - catala.impotCentimes.impot_apres_plafond_qf,
          decote: row.ir.decote_gain_fiscal - catala.impotCentimes.decote,
          cotisationArrondie: row.ir.ip_net - catala.impotCentimes.impot_arrondi_euro,
          recouvrement: irDu - catala.impotCentimes.impot_mis_en_recouvrement,
          salaireNetApresIr: netApresIr - catala.salaireNetApresIrCentimes,
        },
      }
    }),
  }
}

async function comparerMlang(lignes: LignePaie[], sorties: Sortie[]) {
  const binaire = await disponible('.compare/mlang/dgfip-m', '.compare/mlang')
  if (!binaire) return { statut: 'indisponible', motif: 'Binaire Mlang C0.10 absent.' }
  const scenarios = sorties.map((s, i) =>
    foyerIR(
      {
        id: `chaine-revenu-${i}`,
        situationFamiliale: profil.situation,
        enfants: profil.enfants,
        appreciationVitSeul: profil.appreciationVitSeul,
      },
      // Le pont C0.10 reçoit une déclaration en euros entiers (CGI 193, LEGIARTI000054373592).
      Math.round(s.revenuNetImposableRattacheCentimes / 100),
    ),
  )
  const mesure = await dgfipEngine.run(parseMapping(irMapping), scenarios, binaire)
  const { outputs } = dgfipEngine.mapping
  return {
    statut: 'compare',
    versions: mesure.versions,
    lignes: scenarios.map((scenario, i) => {
      const brut = mesure.results.get(scenario.id)
      const catala = sorties[i]
      if (!brut || !catala) throw new Error('Sortie Mlang absente.')
      const ir = catala.impotCentimes
      const postes = {
        parts: catala.parts,
        bareme: ir.impot_brut_sans_plafond / 100,
        plafonnement_et_refaction: ir.impot_apres_plafond_qf / 100,
        decote: ir.decote / 100,
        cotisation_arrondie: ir.impot_arrondi_euro / 100,
        recouvrement: ir.impot_mis_en_recouvrement / 100,
      }
      return {
        brutsCentimes: lignes[i]?.brutsCentimes,
        revenuNetImposableEuros: scenario.revenuEuros,
        valeurs: brut,
        ecartsHorsTolerance: Object.entries(postes).flatMap(([poste, valeur]) => {
          const spec = outputs[poste]
          const v = spec && brut[spec.variable]
          if (!spec || v === undefined) throw new Error(`Poste Mlang absent : ${poste}`)
          return Math.abs(v - valeur) > spec.tolerance ? [{ poste, mlang: v, catala: valeur }] : []
        }),
      }
    }),
  }
}

export async function comparerChaine(
  simulation: Awaited<ReturnType<typeof simulerPaie>>,
  sorties: Sortie[],
  indices: number[],
) {
  const lignes = indices.map((i) => {
    const ligne = simulation.lignes[i]
    if (!ligne) throw new Error('Sortie OpenFisca absente.')
    return ligne
  })
  const sortiesCatala = indices.map((i) => {
    const sortie = sorties[i]
    if (!sortie) throw new Error('Sortie Catala absente.')
    return sortie
  })
  const openfisca = comparerOpenFisca(lignes, sortiesCatala, simulation.provenancePaie)
  const mlang = await comparerMlang(lignes, sortiesCatala).catch((error: unknown) => ({
    statut: 'echec',
    motif: String(error),
  }))
  return { openfisca, mlang }
}
