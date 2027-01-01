/**
 * Exécution des programmes Catala du paquet dans l'image épinglée. Réservé aux tests : ce fichier dépend de Bun et
 * n'est pas exporté.
 */
import { resolve } from 'node:path'
import type { SituationFoyer, TrancheAF } from './engine.ts'

export const IMAGE_CATALA = 'localhost/bugdeloi-catala:1.3.2'
const dossier = resolve(import.meta.dir, '../catala')

export const imageDisponible = () =>
  Bun.which('podman') !== null &&
  Bun.spawnSync(['podman', 'image', 'exists', IMAGE_CATALA], { stdout: 'ignore', stderr: 'ignore' }).success

/** Copie les sources dans un dossier temporaire du conteneur, puis lance la commande. Hors réseau. */
async function executer(commande: string, programme = '') {
  const processus = Bun.spawn(
    [
      'podman',
      'run',
      '--rm',
      '-i',
      '--pull=never',
      '--network=none',
      '--read-only',
      '--cap-drop=ALL',
      '--security-opt=no-new-privileges',
      '--tmpfs=/tmp:rw,exec,size=1g,mode=1777',
      '--memory=2g',
      '--timeout=240',
      `--volume=${dossier}:/work:ro`,
      IMAGE_CATALA,
      'sh',
      '-c',
      `mkdir /tmp/w && cp /work/* /tmp/w && cd /tmp/w && cat > essai.catala_fr && [ -s essai.catala_fr ] || rm essai.catala_fr; ${commande}`,
    ],
    { stdin: new Blob([programme]), stdout: 'pipe', stderr: 'pipe' },
  )
  const [sortie, erreur, code] = await Promise.all([
    new Response(processus.stdout).text(),
    new Response(processus.stderr).text(),
    processus.exited,
  ])
  return { sortie, erreur, code }
}

/** Essais Catala du paquet : nombre de réussites et d'échecs annoncés par `clerk test`. */
export async function lancerClerkTest() {
  const { sortie, erreur, code } = await executer('clerk test --color=never')
  const bilan = /Interpreted\s+(\d+)\s+(\d+)\s+(\d+)/.exec(sortie)
  if (!bilan) throw new Error(`Bilan de clerk test illisible.\n${sortie}\n${erreur}`)
  return { code, echecs: Number(bilan[1]), reussites: Number(bilan[2]), total: Number(bilan[3]) }
}

const montant = (n: number) => `${n.toFixed(2).replace('.', ',')}€`
const booleen = (b: boolean | undefined) => (b ? 'vrai' : 'faux')

function litteral(s: SituationFoyer) {
  const logement = s.logement
    ? `Présent contenu (Revenu.Location { -- zone: Logement.ZoneLogement.Zone${s.logement.zone} -- loyer_mensuel: ${montant(s.logement.loyerMensuelEuros)} })`
    : 'Absent'
  const activite = s.activite
    ? `Présent contenu (Revenu.Activité {
        -- deux_revenus: ${booleen(s.activite.deuxRevenus)}
        -- appréciation_isolé_majoré: ${booleen(s.activite.appreciationIsoleMajore)}
        -- appréciation_compter_enfants_alternés: ${booleen(s.activite.appreciationCompterEnfantsAlternes)} })`
    : 'Absent'
  return `Cas {
    -- revenu: ${montant(s.revenuNetImposableEuros)}
    -- foyer: Impot.FoyerFiscal {
      -- situation_familiale: Impot.SituationFamiliale.${s.situationFamiliale}
      -- enfants_exclusifs: ${s.enfantsAChargeExclusiveOuPrincipale}
      -- enfants_alternés: ${s.enfantsEnResidenceAlternee ?? 0}
      -- appréciation_vit_seul: ${booleen(s.appreciationVitSeul)}
      -- domicile_fiscal: Impot.DomicileFiscal.${s.domicileFiscal}
      -- adultes_invalides: ${s.adultesInvalides ?? 0}
      -- ancien_combattant_plus_74: ${booleen(s.ancienCombattantPlus74)} }
    -- majorés: ${s.enfantsOuvrantMajoration ?? 0}
    -- logement: ${logement}
    -- activité: ${activite}
    -- soutien_un_parent: ${s.appreciationSoutienFamilial?.enfantsPrivesDUnParent ?? 0}
    -- soutien_deux_parents: ${s.appreciationSoutienFamilial?.enfantsPrivesDesDeuxParents ?? 0} }`
}

const programme = (situations: SituationFoyer[]) => `> Usage de Impot_revenu_2026 en tant que Impot
> Usage de Aide_logement en tant que Logement
> Usage de Revenu_disponible en tant que Revenu

\`\`\`catala
déclaration structure Cas:
  donnée revenu contenu argent
  donnée foyer contenu Impot.FoyerFiscal
  donnée majorés contenu entier
  donnée logement contenu optionnel de Revenu.Location
  donnée activité contenu optionnel de Revenu.Activité
  donnée soutien_un_parent contenu entier
  donnée soutien_deux_parents contenu entier

déclaration champ d'application Différentiel:
  résultat lignes contenu liste de Revenu.RevenuDisponible

champ d'application Différentiel:
  définition lignes égal à
    transforme chaque c parmi [
${situations.map(litteral).join(';\n')}
    ] en (résultat de Revenu.RevenuDisponible avec {
      -- revenu: c.revenu
      -- foyer: c.foyer
      -- enfants_ouvrant_majoration: c.majorés
      -- logement: c.logement
      -- activité: c.activité
      -- appréciation_soutien_un_parent: c.soutien_un_parent
      -- appréciation_soutien_deux_parents: c.soutien_deux_parents })
\`\`\`
`

/** Mêmes champs que `ResultatSituation`, lus dans la sortie de Catala. */
export interface ResultatCatala {
  impot: number
  impotBrutAvant1657: number
  allocationsFamiliales: number
  aideLogement: number
  primeActivite: number
  rsa: number
  soutienFamilial: number
  revenuDisponible: number
  nombreDeParts: number
  trancheAF: TrancheAF
  rsaAplIndetermine: boolean
}

const TRANCHES: Record<string, TrancheAF> = {
  NonÉligible: 'non_eligible',
  TauxPlein: 'taux_plein',
  TauxRéduit50: 'taux_reduit_50',
  TauxRéduit25: 'taux_reduit_25',
  HorsPérimètre: 'hors_perimetre',
}

/** Un résultat par situation, dans le même ordre. Échoue si Catala refuse une entrée. */
export async function calculerAvecCatala(situations: SituationFoyer[]): Promise<ResultatCatala[]> {
  const { sortie, erreur, code } = await executer(
    'clerk run essai.catala_fr --scope=Différentiel --color=never -c--output-format=json',
    programme(situations),
  )
  if (code !== 0) throw new Error(`Catala (code ${code}) :\n${erreur}\n${sortie}`)
  const { lignes } = JSON.parse(sortie) as { lignes: Record<string, string | boolean>[] }
  return lignes.map((ligne) => {
    // Une fraction exacte s'écrit « 9/4 ».
    const lire = (cle: string) => {
      const [n, d = '1'] = String(ligne[cle]).split('/')
      const valeur = Number(n) / Number(d)
      if (Number.isNaN(valeur)) throw new Error(`Sortie Catala illisible : ${cle} = ${ligne[cle]}`)
      return valeur
    }
    const tranche = TRANCHES[String(ligne.tranche_allocations)]
    if (!tranche) throw new Error(`Tranche inconnue : ${ligne.tranche_allocations}`)
    return {
      impot: lire('impôt_mis_en_recouvrement'),
      impotBrutAvant1657: lire('impôt_avant_recouvrement'),
      allocationsFamiliales: lire('allocations_familiales'),
      aideLogement: lire('aide_logement'),
      primeActivite: lire('prime_activité'),
      rsa: lire('rsa'),
      soutienFamilial: lire('allocation_soutien_familial'),
      revenuDisponible: lire('revenu_disponible'),
      nombreDeParts: lire('nombre_de_parts'),
      trancheAF: tranche,
      rsaAplIndetermine: ligne.rsa_apl_indéterminé === true,
    }
  })
}
