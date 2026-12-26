import { expect, test } from 'bun:test'
import { normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import {
  createDb,
  createSql,
  kernelProposal,
  legalArticle,
  legalText,
  schema,
  workReceipt,
} from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { eq, inArray } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { presqueDuNoyau } from './certificats.ts'
import { classement } from './classement-propositions.ts'
import { deposerTravail, lireIdentite, prendreTravail, rendreTravail } from './travail.ts'
import { examinerProposition } from './travail-proposition.ts'
import { requeteDepot, statutRecu } from './travail-recu.ts'

const texte = 'Le montant du test est fixé à 120 euros en cas de test.'
const article = {
  legiarti: 'TEST',
  num: '1',
  code: 'TEST',
  date_debut: '2020-01-01',
  date_fin: null,
  note: false,
  alineas: [texte],
  text_sha256: sha256Hex(texte),
}
const form = {
  genre: 'valeur_fixée',
  grandeur: 'Le montant',
  mesure: '120 euros',
  conditions: ['en cas de test'],
}
test('les deux primitives passent par le noyau et restent des hypothèses', async () => {
  for (const f of [form, ...['minimum', 'maximum'].map((sens) => ({ ...form, genre: 'limite', sens }))]) {
    expect(await examinerProposition(article, f, 'test')).toEqual({ issue: 'hypothèse' })
  }
}, 30000)
test('aucune constante déclarée, citation tronquée ou ambiguë, ni statut imposé', async () => {
  for (const diff of [
    { valeur: 120 },
    { statut: 'certifié' },
    { catala: 'code' },
    { mesure: '20 euros' },
    { mesure: '120' },
    { mesure: '121 euros' },
    { conditions: ['test'] },
    { genre: 'limite' },
    { genre: 'aucune', raison: 'ambiguïté' },
  ]) {
    expect((await examinerProposition(article, { ...form, ...diff }, 'test')).erreur).toBeTruthy()
  }
  expect((await examinerProposition({ ...article, alineas: ['autre'] }, form, 'test')).erreur).toBeTruthy()
})

test('une citation ne peut pas omettre le signe négatif', async () => {
  for (const signe of ['-', '−', '− ', '–']) {
    const ligne = normalizeLegalText(texte.replace('120', `${signe}120`))
    expect(
      (
        await examinerProposition(
          { ...article, alineas: [ligne], text_sha256: sha256Hex(ligne) },
          form,
          'test',
        )
      ).erreur,
    ).toContain('mesure')
  }
})

test.skipIf(!(await testDatabaseReachable()))(
  'baux isolés, reprise, refus du changement de texte, deux familles au plus',
  async () => {
    const { db: fixtures, sql } = createDb(TEST_DATABASE_URL)
    const client = createSql(TEST_DATABASE_URL, { connection: { default_transaction_read_only: true } })
    const db = drizzle(client, { schema })
    const id = presqueDuNoyau()[0]?.legiarti
    if (!id) throw new Error('Bilan absent')
    const textId = 'TEST-PROPOSER'
    const recus: string[] = []
    const prendre = (modele: string) => prendreTravail(db, lireIdentite({ modele, role: 'proposer' }))
    try {
      await fixtures.insert(legalText).values({ id: textId, title: 'Test' })
      await fixtures.insert(legalArticle).values({
        id,
        textId,
        num: '1',
        dateDebut: '2020-01-01',
        contentText: texte,
        contentHtml: texte,
        textSha256: article.text_sha256,
      })
      const i = lireIdentite({ modele: 'muse', role: 'proposer' })
      const initial = await prendreTravail(db, i)
      const reprise = await prendreTravail(db, i)
      if (initial.etat !== 'tache' || reprise.etat !== 'tache') throw new Error('Bail absent')
      expect((await deposerTravail(db, initial.bail, form)).etat).toBe('bail_clos')
      expect((await rendreTravail(db, reprise.bail, 'test')).etat).toBe('abandonne')
      const change = await prendre('muse')
      if (change.etat !== 'tache') throw new Error('Pas de reprise')
      await fixtures.update(legalArticle).set({ contentText: 'autre' }).where(eq(legalArticle.id, id))
      expect((await deposerTravail(db, change.bail, form)).etat).toBe('texte_change')
      await fixtures.update(legalArticle).set({ contentText: texte }).where(eq(legalArticle.id, id))
      const [x, y] = await Promise.all([prendre('muse'), prendre('muse')])
      const t = x.etat === 'tache' ? x : y
      if (t.etat !== 'tache') throw new Error('Bail absent')
      expect([x.etat, y.etat].sort()).toEqual(['tache', 'vide'])
      expect((await deposerTravail(db, t.bail, form)).etat).toBe('accepte')
      expect((await deposerTravail(db, t.bail, form)).etat).toBe('deja_accepte')
      const autre = await prendre('claude-duet')
      if (autre.etat !== 'tache') throw new Error('Deuxième famille absente')
      expect((await deposerTravail(db, autre.bail, { genre: 'aucune', raison: 'ambiguïté' })).etat).toBe(
        'accepte',
      )
      expect((await prendre('gemini-pro')).etat).toBe('vide')
      expect(Array.from(await classement(db))).toEqual([{ construction: 'en cas de test', articles: 1 }])
      expect(await classement(db, [])).toHaveLength(0)
      expect(await classement(db, [{ legiarti: id, num: '1', motif: 'autre', detail: '' }])).toHaveLength(0)
      const nouveau = texte.replace('120', '125')
      await fixtures
        .update(legalArticle)
        .set({ contentText: nouveau, contentHtml: nouveau, textSha256: sha256Hex(nouveau) })
        .where(eq(legalArticle.id, id))
      expect(await classement(db)).toHaveLength(0)
      const suivant = await prendreTravail(db, i)
      if (suivant.etat !== 'tache') throw new Error('Une nouvelle empreinte doit rouvrir les places')
      const forme = { ...form, mesure: '125 euros' }
      const req = requeteDepot(suivant.bail, 'proposition-test', { formulaire: forme })
      if (!req) throw new Error('Clé de proposition absente')
      recus.push(req.id)
      const [r1, r2] = await Promise.all([
        deposerTravail(db, suivant.bail, forme, undefined, req),
        deposerTravail(db, suivant.bail, forme, undefined, req),
      ])
      expect(r1.etat).toBe('accepte')
      expect(r2).toEqual(r1)
      expect(await statutRecu(db, suivant.bail, 'proposition-test')).toMatchObject({
        etat: 'accepte',
        suite: 'hypothese',
        proposition: 'hypothèse',
      })
      const autreReq = requeteDepot(suivant.bail, 'proposition-test', { formulaire: form })
      if (!autreReq) throw new Error('Clé de proposition absente')
      expect((await deposerTravail(db, suivant.bail, form, undefined, autreReq)).etat).toBe('conflit_depot')
      expect((await prendre('claude-duet')).etat).toBe('tache')
      expect((await prendre('gemini-pro')).etat).toBe('vide')
      const lignes = await fixtures.select().from(kernelProposal).where(eq(kernelProposal.article, id))
      expect(lignes.filter((r) => r.form && r.hash === article.text_sha256)).toHaveLength(2)
      expect(await classement(db)).toHaveLength(1)
      await fixtures
        .update(legalArticle)
        .set({ etat: 'ABROGE', dateFin: '2021-01-01' })
        .where(eq(legalArticle.id, id))
      expect(await classement(db)).toHaveLength(0)
    } finally {
      await fixtures.delete(workReceipt).where(inArray(workReceipt.id, recus))
      await fixtures.delete(kernelProposal).where(eq(kernelProposal.article, id))
      await fixtures.delete(legalArticle).where(eq(legalArticle.textId, textId))
      await fixtures.delete(legalText).where(eq(legalText.id, textId))
      await client.end()
      await sql.end()
    }
  },
  30000,
)
