import { expect, test } from 'bun:test'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findingEvidence } from '@bugdeloi/core/finding-certificate'
import { buildCertificate, fingerprintOf } from '../certificate-builder.ts'
import { detector } from '../detectors/chaine-revenu.ts'
import { ctxOf, TEXT_B } from '../fixtures.ts'
import { installationFiable } from './chaine-comparaisons.ts'
import {
  brutsDecembre,
  chercherPaires,
  classement,
  legalUnits,
  lireTrajectoire,
  moisDuPas,
  type Sortie,
  sourceId,
} from './chaine-revenu.ts'

function synthetique(brut: number) {
  return lireTrajectoire({
    paies: Array.from({ length: 12 }, (_, i) => ({
      mois: `2025-${String(i + 1).padStart(2, '0')}`,
      salaire_de_base: i === 11 ? brut : 200_000,
      cotisations_salariales: -20_000,
      complementaire_sante_salarie: -1_000,
      csg_deductible_salaire: -10_000,
      csg_imposable_salaire: -5_000,
      crds_salaire: -1_000,
      salaire_imposable: 169_000,
      salaire_net: 163_000,
    })),
    revenuNetImposableCentimes: 1_700_000,
  })
}

test('la paire fait varier une seule paie de 1 € brut', () => {
  const avant = synthetique(230_000)
  const apres = synthetique(230_100)
  expect(moisDuPas(avant, apres)).toBe('2025-12')
  expect(() => moisDuPas(avant, synthetique(230_101))).toThrow('1 € brut')
  const janvier = apres.paies[0]
  if (!janvier) throw new Error('Paie de janvier attendue.')
  janvier.salaire_de_base += 100
  expect(() => moisDuPas(avant, apres)).toThrow('une seule paie')
})

test('une retenue absente rend le scénario incomplet', () => {
  const t = synthetique(230_000)
  const paies = t.paies.map(({ crds_salaire: _, ...paie }) => paie)
  expect(() => lireTrajectoire({ ...t, paies })).toThrow('crds_salaire')
})

test('seules les baisses donnent lieu à un candidat et les indices faibles sont conservés', () => {
  expect(classement(1)).toBeNull()
  expect(classement(0)).toBeNull()
  expect(classement(-100)).toEqual({})
  expect(classement(-101)).toEqual({ signal: 'faible' })
  expect(classement(-999)).toEqual({ signal: 'faible' })
  expect(classement(-1_000)).toEqual({ signal: 'moyen' })
  expect(classement(-9_999)).toEqual({ signal: 'moyen' })
  expect(classement(-10_000)).toEqual({ signal: 'fort' })
})

function sortieSynthetique(netApresIr: number, recouvrement: number): Sortie {
  return {
    salaireNetApresIrCentimes: netApresIr,
    salaireNetAvantIrCentimes: netApresIr + recouvrement,
    salairesFiscauxRattachesCentimes: Array(12).fill(100_000),
    salaireFiscalAnnuelCentimes: 1_200_000,
    revenuNetImposableRattacheCentimes: 1_000_000,
    parts: 1,
    impotCentimes: {
      impot_brut_sans_plafond: 7_000,
      impot_apres_plafond_qf: 7_000,
      refaction_outre_mer: 0,
      decote: 900,
      impot_net_avant_credits: 6_100,
      impot_arrondi_euro: 6_100,
      impot_mis_en_recouvrement: recouvrement,
    },
  }
}

function sortiesSynthetiques(premierBrutPositif?: number) {
  return brutsDecembre.map((brut) =>
    brut === premierBrutPositif ? sortieSynthetique(9_800, 6_100) : sortieSynthetique(10_000, 0),
  )
}

test('la recherche retient le premier recouvrement positif, même isolé', () => {
  const sorties = sortiesSynthetiques(2_161)
  sorties[sorties.length - 1] = sortieSynthetique(9_800, 6_100)
  const { paires, recherche, echecs } = chercherPaires(sorties)
  expect(echecs).toEqual([])
  expect(recherche).toMatchObject({ brutsTestes: 251, premierBrutPositifEuros: 2_161 })
  expect(paires.map(({ id, a, b }) => [id, brutsDecembre[a], brutsDecembre[b]])).toEqual([
    ['temoin', 2_147, 2_148],
    ['recouvrement', 2_160, 2_161],
  ])
})

test('la borne haute peut être le premier recouvrement positif', () => {
  const { recherche, echecs } = chercherPaires(sortiesSynthetiques(2_250))
  expect(recherche.premierBrutPositifEuros).toBe(2_250)
  expect(echecs).toEqual([])
})

test('un recouvrement dès la borne basse rend la recherche incomplète', () => {
  const { paires, echecs } = chercherPaires(sortiesSynthetiques(2_000))
  expect(paires).toEqual([])
  expect(echecs).toEqual(['Recouvrement positif dès la borne basse du balayage.'])
})

test('le balayage signale un recouvrement absent ou un témoin positif', () => {
  for (const [brut, motif] of [
    [undefined, 'Aucun recouvrement positif dans les bornes du balayage.'],
    [2_148, 'Les deux paies témoins doivent donner un recouvrement nul.'],
  ] as const) {
    const selection = chercherPaires(sortiesSynthetiques(brut))
    const result = detector.scan(ctxOf([]), {}, { selection })
    expect(result).toEqual({
      candidates: [],
      incomplete: [sourceId],
      stats: { paires: 0, baisses: 0, echecs: 1 },
      notes: {
        recherche: [
          {
            brutMinEuros: 2_000,
            brutMaxEuros: 2_250,
            brutsTestes: 251,
            premierBrutPositifEuros: brut ?? null,
          },
        ],
        echecs: [{ motif }],
      },
    })
  }
})

test('un témoin à delta nul et une baisse faible produisent un seul certificat', () => {
  const ctx = ctxOf(
    legalUnits.map((unit, i) => ({
      id: unit.split('@')[0] ?? '',
      num: String(i),
      debut: unit.split('@')[1] ?? '',
      etat: 'VIGUEUR',
      textId: TEXT_B,
    })),
  )
  const pins = { catala_image: 'image@sha256:synthetique', harness_sha256: 'synthetique', corpus: [] }
  const comparaisons = { openfisca: { statut: 'indisponible' } }
  const sorties = sortiesSynthetiques(2_161)
  const result = detector.scan(
    ctx,
    {},
    {
      pins,
      comparaisons,
      sorties,
      trajectoires: brutsDecembre.map((brut) => synthetique(brut * 100)),
      provenancePaie: { moteur: 'synthétique' },
      selection: chercherPaires(sorties),
    },
  )
  expect(result.stats).toEqual({ paires: 2, baisses: 1 })
  const [c] = result.candidates
  if (!c) throw new Error('Candidat attendu.')
  // L'indice est dans le champ commun, lu aussi par le rejeu (`recomputedSignal`).
  expect(c.signal).toBe('faible')
  const certificat = buildCertificate(detector, c, fingerprintOf(detector, c), ctx, null, 'F-test')
  expect(certificat).toMatchObject({
    type: 'FALAISE',
    subtype: 'chaine_revenu',
    signal: 'faible',
    proof: {
      deltaCentimes: -200,
      trajectoireA: { sorties: { salaireNetApresIrCentimes: 10_000 } },
      trajectoireB: { sorties: { salaireNetApresIrCentimes: 9_800 } },
    },
    legal_units: legalUnits,
    comparaisons,
    pinned: pins,
  })
  expect(findingEvidence(certificat).source?.id).toBe(sourceId)
  expect((certificat.proof as { versions: unknown[] }).versions).toHaveLength(legalUnits.length)
})

test('une installation de comparaison modifiable par un tiers n’est pas lancée', () => {
  const dir = mkdtempSync(join(tmpdir(), 'chaine-'))
  const venv = join(dir, 'venv')
  const bin = join(venv, 'bin')
  const site = join(venv, 'lib/site-packages')
  mkdirSync(bin, { recursive: true, mode: 0o755 })
  mkdirSync(site, { recursive: true, mode: 0o755 })
  const python = join(bin, 'python')
  writeFileSync(python, '', { mode: 0o755 })
  const pth = join(site, 'outil.pth')
  writeFileSync(pth, '', { mode: 0o644 })
  const cfg = join(venv, 'pyvenv.cfg')
  writeFileSync(cfg, 'home = /usr/bin\ninclude-system-site-packages = false\n', { mode: 0o644 })
  const fiable = (options = {}) => installationFiable(dir, python, { arbre: venv, venv: true, ...options })
  expect(fiable()).toBe(true)
  // Dossier du chemin modifiable par les autres.
  chmodSync(bin, 0o777)
  expect(fiable()).toBe(false)
  // Groupe autorisé seulement s'il s'agit du groupe principal.
  chmodSync(bin, 0o775)
  expect(fiable()).toBe(true)
  expect(fiable({ gid: 123_456 })).toBe(false)
  chmodSync(bin, 0o755)
  // Sous root, les entrées de la fixture appartiennent à root, toujours admis : le refus d'un autre
  // propriétaire ne se teste qu'avec une fixture d'un utilisateur ordinaire.
  if (process.getuid?.() !== 0) expect(fiable({ uid: 123_456 })).toBe(false)
  // Fichier .pth de site-packages modifiable par les autres.
  chmodSync(pth, 0o666)
  expect(fiable()).toBe(false)
  chmodSync(pth, 0o644)
  // Chemin listé dans un .pth : contrôlé comme l'installation, contenu compris.
  const extPth = join(dir, 'extPth-pth')
  mkdirSync(extPth, { mode: 0o755 })
  writeFileSync(join(extPth, 'mod.py'), '', { mode: 0o644 })
  writeFileSync(pth, `# commentaire\n\n${extPth}\n`, { mode: 0o644 })
  expect(fiable()).toBe(true)
  // Une ligne `import` est du code exécuté au démarrage : refusée.
  writeFileSync(pth, `import os\n${extPth}\n`, { mode: 0o644 })
  expect(fiable()).toBe(false)
  // Fins de ligne `\r` : le chemin après le commentaire est lu et contrôlé, comme Python le lit.
  writeFileSync(pth, `# commentaire\r${extPth}\r`, { mode: 0o644 })
  expect(fiable()).toBe(true)
  chmodSync(extPth, 0o777)
  expect(fiable()).toBe(false)
  chmodSync(extPth, 0o755)
  chmodSync(join(extPth, 'mod.py'), 0o666)
  expect(fiable()).toBe(false)
  chmodSync(join(extPth, 'mod.py'), 0o644)
  // Fins de ligne `\r` vers un dossier modifiable : refusé.
  chmodSync(extPth, 0o777)
  writeFileSync(pth, `# commentaire\r${extPth}\r`, { mode: 0o644 })
  expect(fiable()).toBe(false)
  chmodSync(extPth, 0o755)
  // Chemin relatif sans `..` (dans site-packages), chemin avec `..` refusé, chemin absent refusé.
  mkdirSync(join(site, 'sous'), { mode: 0o755 })
  writeFileSync(pth, 'sous\n', { mode: 0o644 })
  expect(fiable()).toBe(true)
  writeFileSync(pth, '../../../extPth-pth\n', { mode: 0o644 })
  expect(fiable()).toBe(false)
  // Marque UTF-8 initiale retirée, comme le fait `site`.
  writeFileSync(pth, `\uFEFF${extPth}\n`, { mode: 0o644 })
  expect(fiable()).toBe(true)
  // Séparateurs de `str.splitlines()` : la ligne après U+2028 est lue et contrôlée.
  chmodSync(extPth, 0o777)
  writeFileSync(pth, `# c\u2028${extPth}\n`, { mode: 0o644 })
  expect(fiable()).toBe(false)
  chmodSync(extPth, 0o755)
  writeFileSync(pth, `x\u2028import os\n`, { mode: 0o644 })
  expect(fiable()).toBe(false)
  // U+FEFF ou U+001F hors du début : `trim` et `rstrip` divergent, ligne refusée.
  writeFileSync(pth, `${extPth}\uFEFF\n`, { mode: 0o644 })
  expect(fiable()).toBe(false)
  writeFileSync(pth, `${extPth}${String.fromCharCode(0x1f)}\n`, { mode: 0o644 })
  expect(fiable()).toBe(false)
  // Paquets système : seul un `false` explicite, dans la configuration lue par Python, est admis.
  writeFileSync(pth, '', { mode: 0o644 })
  writeFileSync(cfg, 'include-system-site-packages = true\n', { mode: 0o644 })
  expect(fiable()).toBe(false)
  writeFileSync(cfg, 'home = /usr/bin\n', { mode: 0o644 })
  expect(fiable()).toBe(false)
  writeFileSync(cfg, 'include-system-site-packages = false\ninclude-system-site-packages = TRUE\n', {
    mode: 0o644,
  })
  expect(fiable()).toBe(false)
  writeFileSync(cfg, 'Include-System-Site-Packages = False\n', { mode: 0o644 })
  expect(fiable()).toBe(true)
  // `bin/pyvenv.cfg` prime sur celui du venv.
  writeFileSync(join(bin, 'pyvenv.cfg'), 'include-system-site-packages = true\n', { mode: 0o644 })
  expect(fiable()).toBe(false)
  rmSync(join(bin, 'pyvenv.cfg'))
  rmSync(cfg)
  expect(fiable()).toBe(false)
  // Un arbre qui n'est pas un venv (binaire Mlang) n'a pas de `pyvenv.cfg` : il n'est pas exigé.
  expect(fiable({ venv: false })).toBe(true)
  writeFileSync(cfg, 'include-system-site-packages = false\n', { mode: 0o644 })
  expect(fiable()).toBe(true)
  writeFileSync(pth, `${join(dir, 'absent')}\n`, { mode: 0o644 })
  expect(fiable()).toBe(false)
  writeFileSync(pth, '', { mode: 0o644 })
  // Un .pth symbolique est refusé : Python résout ses chemins depuis le dossier du lien, pas de la cible.
  const ciblePth = join(extPth, 'ciblePth.pth')
  writeFileSync(ciblePth, '', { mode: 0o644 })
  symlinkSync(ciblePth, join(site, 'lien.pth'))
  expect(fiable()).toBe(false)
  rmSync(join(site, 'lien.pth'))
  expect(fiable()).toBe(true)
  // Bit collant accepté pour un parent, jamais dans l'installation.
  chmodSync(site, 0o1777)
  expect(fiable()).toBe(false)
  chmodSync(site, 0o755)
  // Lien symbolique vers une cible modifiable par les autres.
  const ouvert = join(dir, 'ouvert')
  mkdirSync(ouvert, { mode: 0o755 })
  chmodSync(ouvert, 0o777)
  const cible = join(ouvert, 'python3')
  writeFileSync(cible, '', { mode: 0o755 })
  rmSync(python)
  symlinkSync(cible, python)
  expect(fiable()).toBe(false)
  chmodSync(ouvert, 0o755)
  expect(fiable()).toBe(true)
  // Lien vers un dossier : son contenu est parcouru (sans boucler sur un cycle).
  const partage = join(dir, 'partage')
  mkdirSync(partage, { mode: 0o755 })
  const module = join(partage, 'module.py')
  writeFileSync(module, '', { mode: 0o644 })
  symlinkSync(partage, join(site, 'partage'))
  symlinkSync(venv, join(partage, 'boucle'))
  expect(fiable()).toBe(true)
  chmodSync(module, 0o666)
  expect(fiable()).toBe(false)
  chmodSync(module, 0o644)
  // Lien intermédiaire du chemin lancé, placé dans un dossier modifiable par les autres.
  const public_ = join(dir, 'public')
  mkdirSync(public_, { mode: 0o755 })
  symlinkSync(venv, join(public_, 'venv'))
  const parLien = join(public_, 'venv/bin/python')
  expect(installationFiable(dir, parLien, { arbre: venv })).toBe(true)
  chmodSync(public_, 0o777)
  expect(installationFiable(dir, parLien, { arbre: venv })).toBe(false)
  chmodSync(public_, 0o755)
  // Chaîne de liens : python → lien placé dans un dossier modifiable par les autres → interpréteur sûr.
  const relais = join(dir, 'relais')
  mkdirSync(relais, { mode: 0o755 })
  const vrai = join(dir, 'vrai-python')
  writeFileSync(vrai, '', { mode: 0o755 })
  symlinkSync(vrai, join(relais, 'python'))
  rmSync(python)
  symlinkSync(join(relais, 'python'), python)
  expect(fiable()).toBe(true)
  chmodSync(relais, 0o777)
  expect(fiable()).toBe(false)
  chmodSync(relais, 0o755)
  // `..` après un lien : le noyau suit `d` avant de remonter, `resolve` non. python → d/../b/prog,
  // avec d → dehors/d sûr : le lancement exécute dehors/b/prog, pas bin/b/prog.
  const dehors = join(dir, 'dehors')
  mkdirSync(join(dehors, 'd'), { recursive: true, mode: 0o755 })
  mkdirSync(join(dehors, 'b'), { mode: 0o755 })
  writeFileSync(join(dehors, 'b/prog'), '', { mode: 0o755 })
  mkdirSync(join(bin, 'b'), { mode: 0o755 })
  writeFileSync(join(bin, 'b/prog'), '', { mode: 0o755 })
  symlinkSync(join(dehors, 'd'), join(bin, 'd'))
  rmSync(python)
  symlinkSync('d/../b/prog', python)
  expect(fiable()).toBe(true)
  chmodSync(join(dehors, 'b'), 0o777)
  expect(fiable()).toBe(false)
  chmodSync(join(dehors, 'b'), 0o755)
  // `..` sous un lien hors de l'installation qui passe par un dossier modifiable par les autres :
  // python → ../../ext/x/../y, ext/x → pub/l, pub/l → sur/d. Le chemin physique (sur/y) et le chemin écrit
  // (ext/y) sont sûrs, mais le noyau traverse pub, où un tiers peut remplacer l.
  const pub = join(dir, 'pub')
  const sur = join(dir, 'sur')
  const ext = join(dir, 'ext')
  mkdirSync(join(sur, 'd'), { recursive: true, mode: 0o755 })
  writeFileSync(join(sur, 'y'), '', { mode: 0o755 })
  mkdirSync(ext, { mode: 0o755 })
  writeFileSync(join(ext, 'y'), '', { mode: 0o755 })
  mkdirSync(pub, { mode: 0o755 })
  symlinkSync(join(sur, 'd'), join(pub, 'l'))
  symlinkSync(join(pub, 'l'), join(ext, 'x'))
  rmSync(python)
  symlinkSync('../../ext/x/../y', python)
  expect(fiable()).toBe(true)
  chmodSync(pub, 0o777)
  expect(fiable()).toBe(false)
  chmodSync(pub, 0o755)
  expect(installationFiable(join(dir, 'venv'), join(dir, 'autre'))).toBe(false)
  rmSync(dir, { recursive: true })
})
