import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CODES, normalizeLegalText } from '@bugdeloi/core/legi'
import { articleInForce, type Db, legalArticle } from '@bugdeloi/db'
import { type Certificat, perime } from '@bugdeloi/noyau/certificat'
import { and, inArray } from 'drizzle-orm'
import { type BilanNoyau, type Defaut, type FicheCertificat, lireDefauts, resumer } from '#lib/certificats.ts'
import { deployment } from './deployment.ts'

const DOSSIER = [resolve(process.cwd(), 'certificats'), resolve(process.cwd(), '../../certificats')].find(
  (d) => existsSync(join(d, 'bilan.json')),
)
const lire = (chemin: string) => readFileSync(join(DOSSIER ?? '', chemin), 'utf8')

let memoire: { certificats: Map<string, Certificat>; bilan: BilanNoyau } | null = null
/** Fichiers livrés avec le site : la CI les a recalculés avant la fusion, ils ne changent pas pendant l'exécution. */
function charger() {
  if (!DOSSIER) return null
  memoire ??= {
    certificats: new Map(
      readdirSync(DOSSIER)
        .filter((f) => /^LEGIARTI\d{12}$/.test(f))
        .sort()
        .map((id) => [id, JSON.parse(lire(`${id}/certificat.json`)) as Certificat]),
    ),
    bilan: JSON.parse(lire('bilan.json')) as BilanNoyau,
  }
  return memoire
}

const DEFAUTS = ['docs/noyau-defauts.json', '../../docs/noyau-defauts.json']
  .map((f) => resolve(process.cwd(), f))
  .find((f) => existsSync(f))
/** `null` : registre absent ou illisible, à ne pas confondre avec un registre vide. */
export function defautsEchappes(fichier = DEFAUTS): Defaut[] | null {
  try {
    return fichier ? lireDefauts(JSON.parse(readFileSync(fichier, 'utf8'))) : null
  } catch (error) {
    console.error('[certificats] registre des défauts illisible', error)
    return null
  }
}

const nomDuCode = (id: string) => Object.values(CODES).find((c) => c.id === id)?.title ?? id

function presenter(c: Certificat, raison: string | null): FicheCertificat {
  const enonces = new Map<string, number>()
  for (const x of c.controles) enonces.set(x, (enonces.get(x) ?? 0) + 1)
  for (const p of c.preuves) enonces.set(p.enonce, (enonces.get(p.enonce) ?? 0) + 1)
  return {
    legiarti: c.article.legiarti,
    num: c.article.num,
    code: nomDuCode(c.article.code),
    statut: c.statut,
    resumes: c.representation.primitives.flatMap((p) => {
      const r = resumer(p)
      return r ? [r.charAt(0).toUpperCase() + r.slice(1)] : []
    }),
    perimetre: c.perimetre,
    enonces: [...enonces].map(([texte, nombre]) => ({ texte, nombre })),
    preuves: c.preuves.length,
    validite: c.validite,
    dependances: [
      ...new Map(c.dependances.map((d) => [d.legiarti, { num: d.num, legiarti: d.legiarti }])).values(),
    ],
    nature: !c.preuves.length
      ? 'transcription'
      : c.representation.primitives.some((p) => p.genre === 'élection')
        ? 'propriétés'
        : 'règles',
    perime: raison,
  }
}

/** Jour civil en France : c'est lui qui décide de la version applicable. */
export const jourFrance = (maintenant = new Date()) =>
  new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(maintenant)

/**
 * Compare chaque certificat aux textes en base. La même date sert à choisir les versions et à juger le certificat : la date
 * de projection de chaque code peut être en retard d'un jour et cacher une version déjà applicable.
 */
async function presenterTous(database: Db, liste: Certificat[], date: string): Promise<FicheCertificat[]> {
  if (!liste.length) return []
  const nums = [...new Set(liste.flatMap((c) => [c.article.num, ...c.dependances.map((d) => d.num)]))]
  const lignes = await database
    .select({
      legiarti: legalArticle.id,
      code: legalArticle.textId,
      num: legalArticle.num,
      text_sha256: legalArticle.textSha256,
      nota: legalArticle.notaHtml,
    })
    .from(legalArticle)
    .where(and(inArray(legalArticle.num, nums), articleInForce(date)))
  const actuels = lignes.map(({ nota, num, ...l }) => ({
    ...l,
    num: num ?? '',
    note: normalizeLegalText(nota ?? '') !== '',
  }))
  return liste.map((c) => presenter(c, perime(c, actuels, date)))
}

export interface Controle {
  /** Heure de la comparaison à LEGI, en ISO. */
  controleLe: string
  /** Révision du dépôt servie, pour citer exactement le certificat affiché. `null` hors production. */
  revision: string | null
}
const controle = (): Controle => ({
  controleLe: new Date().toISOString(),
  revision: deployment()?.served ?? null,
})

export async function certificats(
  database: Db,
  date = jourFrance(),
): Promise<({ fiches: FicheCertificat[]; bilan: BilanNoyau; defauts: Defaut[] | null } & Controle) | null> {
  const tout = charger()
  // Une hypothèse n'est jamais listée parmi les articles certifiés, même si toutes ses preuves tiennent.
  const publies = [...(tout?.certificats.values() ?? [])].filter((c) => c.statut === 'certifié')
  return (
    tout && {
      fiches: await presenterTous(database, publies, date),
      bilan: tout.bilan,
      defauts: defautsEchappes(),
      ...controle(),
    }
  )
}

export async function certificatDe(
  database: Db,
  legiarti: string,
  date = jourFrance(),
): Promise<({ fiche: FicheCertificat; programme: string } & Controle) | null> {
  const c = charger()?.certificats.get(legiarti)
  if (c?.statut !== 'certifié') return null
  const [fiche] = await presenterTous(database, [c], date)
  return fiche ? { fiche, programme: lire(`${legiarti}/programme.catala_fr`), ...controle() } : null
}
export const presqueDuNoyau = () => charger()?.bilan.presque ?? []
