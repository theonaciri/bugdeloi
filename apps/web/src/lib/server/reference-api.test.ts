import { afterEach, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  buildReferenceIndex,
  clearReferenceIndexCache,
  getPublishedReferenceIndex,
  getReferenceIndex,
  isValidCodeFilter,
  isValidLegiarti,
  isValidProofLevelFilter,
  parseCatalaArticleConstants,
  refreshReferenceIndexInBackground,
} from './reference-api.ts'

const tempDirs: string[] = []

afterEach(() => {
  clearReferenceIndexCache()
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('parseCatalaArticleConstants', () => {
  test('extrait montants, taux, dates, durées et seuils avec leur citation dans les 3 lignes précédentes', () => {
    const sample = `
#### Article 197|LEGIARTI000053542636

\`\`\`catala
déclaration champ d'application Demo:
  entrée date_d_application contenu date
  résultat montant_plafond contenu argent

champ d'application Demo:
  # LEGIARTI000053542636, début de validité de la version.
  assertion date_d_application >= |2026-02-21|
  # Article 197 (LEGIARTI000053542636), I.1, tranche 1 : 11 % jusqu'à 29 579 €.
  définition taux_tranche égal à 11%
  # Article 197 (LEGIARTI000053542636), I.2, premier alinéa : 1 807 € par demi-part.
  définition montant_plafond égal à 1 807€
  # Article 197 (LEGIARTI000053542636), I.1 : seuil de tranche.
  définition dans_tranche égal à si r <= 29579,0 alors vrai sinon faux
  # Article 197 (LEGIARTI000053542636), alinéa fictif : délai de 3 mois.
  définition delai_recours égal à 3 mois

#[test]
déclaration champ d'application TestDemo:
  d champ d'application Demo

champ d'application TestDemo:
  # Cas d'essai synthétique à exclure.
  définition d.date_d_application égal à |2026-03-01|
  assertion d.montant_plafond = 999€
\`\`\`
`
    const parsed = parseCatalaArticleConstants(sample, 'cgi/livre1/article_197.catala_fr')
    expect(parsed).toHaveLength(1)
    const article = parsed[0]
    expect(article?.legiarti).toBe('LEGIARTI000053542636')
    expect(article?.code).toBe('CGI')
    expect(article?.num).toBe('197')

    const constants = article?.constants ?? []
    expect(constants.find((c) => c.kind === 'date')).toMatchObject({
      value: '2026-02-21',
      unit: 'date',
      citation: 'LEGIARTI000053542636, début de validité de la version.',
    })
    expect(constants.find((c) => c.kind === 'taux')).toMatchObject({
      value: 11,
      unit: '%',
      citation: "Article 197 (LEGIARTI000053542636), I.1, tranche 1 : 11 % jusqu'à 29 579 €.",
    })
    expect(constants.find((c) => c.kind === 'montant')).toMatchObject({
      value: 1807,
      unit: 'EUR',
      citation: 'Article 197 (LEGIARTI000053542636), I.2, premier alinéa : 1 807 € par demi-part.',
    })
    expect(constants.find((c) => c.kind === 'seuil')).toMatchObject({
      value: 29579,
      unit: 'nombre',
      citation: 'Article 197 (LEGIARTI000053542636), I.1 : seuil de tranche.',
    })
    expect(constants.find((c) => c.kind === 'duree')).toMatchObject({
      value: 3,
      unit: 'mois',
    })
    // Les constantes des scopes #[test] ne doivent jamais apparaître.
    expect(constants.some((c) => c.value === 999 || c.value === '2026-03-01')).toBe(false)
  })

  test('extrait les constantes du noyau IR réel et de l’article 278', () => {
    const corpusRoot = resolve(import.meta.dir, '../../../../../corpus')
    const irPath = 'cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr'
    const irRaw = readFileSync(join(corpusRoot, irPath), 'utf8')
    const irArticles = parseCatalaArticleConstants(irRaw, irPath)
    expect(irArticles.map((a) => a.legiarti)).toEqual([
      'LEGIARTI000054373592',
      'LEGIARTI000033817781',
      'LEGIARTI000053542636',
      'LEGIARTI000051219510',
    ])
    const art197 = irArticles.find((a) => a.legiarti === 'LEGIARTI000053542636')
    expect(art197?.constants.some((c) => c.kind === 'taux' && c.value === 45.25)).toBe(true)
    expect(art197?.constants.some((c) => c.kind === 'montant' && c.value === 1807)).toBe(true)

    const art278Path = 'cgi/livre1/partie1/titre2/chapitre1/section5/i/a/article_278.catala_fr'
    const art278Raw = readFileSync(join(corpusRoot, art278Path), 'utf8')
    const [art278] = parseCatalaArticleConstants(art278Raw, art278Path)
    expect(art278?.constants).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'date', value: '2014-01-01', unit: 'date' }),
        expect.objectContaining({ kind: 'taux', value: 20, unit: '%' }),
      ]),
    )
  })
})

describe('buildReferenceIndex & validation', () => {
  test('filtre uniquement les articles N2–N4 et enrichit version, empreinte et lien', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bdl-ref-'))
    tempDirs.push(dir)
    mkdirSync(join(dir, 'cgi'), { recursive: true })
    writeFileSync(
      join(dir, 'cgi/article_278.catala_fr'),
      `#### Article 278|LEGIARTI000026950057

\`\`\`catala
champ d'application TauxNormalTva:
  # CGI, article 278, alinéa unique.
  définition taux_normal égal à 20%
\`\`\`
`,
    )
    writeFileSync(
      join(dir, 'cgi/article_279.catala_fr'),
      `#### Article 279|LEGIARTI000026950099

\`\`\`catala
champ d'application TauxReduit:
  # CGI, article 279.
  définition taux_reduit égal à 10%
\`\`\`
`,
    )

    const index = await buildReferenceIndex({
      corpusRoot: dir,
      now: () => Date.parse('2026-12-09T12:00:00Z'),
      fetchMetadata: async () => [
        {
          id: 'LEGIARTI000026950057',
          code: 'CGI',
          num: '278',
          dateDebut: '2014-01-01',
          dateFin: '2999-01-01',
          textSha256: 'a'.repeat(64),
          level: 'N3',
        },
        // Absent du filtre N2-N4 : ne doit pas être retourné même si un fichier existe
      ],
    })

    expect(index.articles).toHaveLength(1)
    expect(index.articles[0]).toMatchObject({
      legiarti: 'LEGIARTI000026950057',
      code: 'CGI',
      num: '278',
      version: { date_debut: '2014-01-01', date_fin: '2999-01-01' },
      text_sha256: 'a'.repeat(64),
      level: 'N3',
      article_url: '/article/LEGIARTI000026950057',
    })
    expect(index.byId.has('LEGIARTI000026950099')).toBe(false)
  })

  test('valide les filtres de requête', () => {
    expect(isValidLegiarti('LEGIARTI000053542636')).toBe(true)
    expect(isValidLegiarti('LEGIARTI123')).toBe(false)
    expect(isValidCodeFilter('CGI')).toBe(true)
    expect(isValidCodeFilter('AUTRE')).toBe(false)
    expect(isValidProofLevelFilter('N2')).toBe(true)
    expect(isValidProofLevelFilter('N1')).toBe(false)
  })

  test('getReferenceIndex avec options personnalisées retourne un index valide (y compris via worker)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bdl-ref-cache-'))
    tempDirs.push(dir)
    const index = await getReferenceIndex({
      corpusRoot: dir,
      fetchMetadata: async () => [],
      now: () => 1_700_000_000_000,
    })
    expect(index.articles).toEqual([])
    expect(index.generatedAt).toBe(new Date(1_700_000_000_000).toISOString())
  })

  test('buildReferenceIndex via worker produit les mêmes constantes que le parcours direct', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bdl-ref-worker-'))
    tempDirs.push(dir)
    mkdirSync(join(dir, 'cgi'), { recursive: true })
    writeFileSync(
      join(dir, 'cgi/article_278.catala_fr'),
      `#### Article 278|LEGIARTI000026950057

\`\`\`catala
champ d'application TauxNormalTva:
  # CGI, article 278, alinéa unique.
  définition taux_normal égal à 20%
\`\`\`
`,
    )
    const fetchMetadata = async () => [
      {
        id: 'LEGIARTI000026950057',
        code: 'CGI',
        num: '278',
        dateDebut: '2014-01-01',
        dateFin: '2999-01-01',
        textSha256: 'b'.repeat(64),
        level: 'N3' as const,
      },
    ]
    const now = () => Date.parse('2026-12-09T12:00:00Z')
    const [viaWorker, direct] = await Promise.all([
      buildReferenceIndex({ corpusRoot: dir, fetchMetadata, now, useWorker: true }),
      buildReferenceIndex({ corpusRoot: dir, fetchMetadata, now, useWorker: false }),
    ])
    expect(viaWorker.articles).toEqual(direct.articles)
  })

  test('relance rapidement le préchauffage en arrière-plan après un échec initial', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bdl-ref-retry-'))
    tempDirs.push(dir)
    let calls = 0
    const fetchMetadata = async () => {
      calls += 1
      if (calls === 1) throw new Error('db_temporarily_down')
      return []
    }
    const first = await refreshReferenceIndexInBackground({
      corpusRoot: dir,
      fetchMetadata,
      retryDelayMs: 25,
      useWorker: false,
    })
    expect(first).toBeNull()
    expect(getPublishedReferenceIndex()).toBeNull()
    await new Promise((r) => setTimeout(r, 90))
    expect(calls).toBeGreaterThanOrEqual(2)
    expect(getPublishedReferenceIndex()).not.toBeNull()
  })
})
