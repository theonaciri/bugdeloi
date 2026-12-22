import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CODES, normalizeLegalText } from '@bugdeloi/core/legi'
import { articleInForce, type Db, legalArticle } from '@bugdeloi/db'
import { type Certificat, perime } from '@bugdeloi/noyau/certificat'
import { and, inArray } from 'drizzle-orm'
import { type BilanNoyau, type FicheCertificat, resumer } from '#lib/certificats.ts'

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
    perime: raison,
  }
}

/** Compare chaque certificat aux textes en vigueur en base : un texte ou un renvoi modifié le périme aussitôt. */
async function presenterTous(database: Db, liste: Certificat[]): Promise<FicheCertificat[]> {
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
    .where(and(inArray(legalArticle.num, nums), articleInForce()))
  const actuels = lignes.map(({ nota, num, ...l }) => ({
    ...l,
    num: num ?? '',
    note: normalizeLegalText(nota ?? '') !== '',
  }))
  const date = new Date().toISOString().slice(0, 10)
  return liste.map((c) => presenter(c, perime(c, actuels, date)))
}

export async function certificats(
  database: Db,
): Promise<{ fiches: FicheCertificat[]; bilan: BilanNoyau } | null> {
  const tout = charger()
  return tout && { fiches: await presenterTous(database, [...tout.certificats.values()]), bilan: tout.bilan }
}

export async function certificatDe(
  database: Db,
  legiarti: string,
): Promise<{ fiche: FicheCertificat; programme: string } | null> {
  const c = charger()?.certificats.get(legiarti)
  if (!c) return null
  const [fiche] = await presenterTous(database, [c])
  return fiche ? { fiche, programme: lire(`${legiarti}/programme.catala_fr`) } : null
}
