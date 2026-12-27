/** Cas relevés par la relecture indépendante de la PR #1680, reproduits puis corrigés. */
import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256Hex } from '../../packages/core/src/legi.ts'
import * as comparateur from './comparer.ts'
import * as legi from './legi.ts'
import * as pieces from './pieces.ts'

const { comparer } = comparateur
const ID = 'LEGIARTI000000000001'
const unite = { legiarti: ID, fichier: 'corpus/x.catala_fr' }
const DEBUT = '  assertion date_d_application >= |2010-01-01|'

const traduction = (regles: string, entrees = '  entrée date_d_application contenu date') =>
  `#### Article L10-1|${ID}

Texte.

Interface \`TestL10_1@v1\`.

\`\`\`catala
déclaration champ d'application Regle:
${entrees}
  résultat dû contenu booléen

champ d'application Regle:
${regles}
  définition dû égal à vrai
\`\`\`
`

const article = (champs: Partial<legi.ArticleLegi> = {}): legi.ArticleLegi => ({
  id: ID,
  num: 'L10-1',
  etat: 'VIGUEUR',
  debut: '2010-01-01',
  fin: '2999-01-01',
  texte: 'Texte.',
  note: '',
  provenance: 'a.tar.gz',
  ...champs,
})
const documents = (...versions: legi.ArticleLegi[]): legi.DocumentsLegi =>
  new Map([[ID, new Map(versions.map((v, i) => [`chemin${i}`, v]))]])

describe('5067853431 : date de début', () => {
  const verdict = (source: string) => comparer(unite, source, documents(article())).verdict

  test('aucune assertion de début : ni conforme, ni écart', () => {
    expect(comparer(unite, traduction(''), documents(article()))).toMatchObject({
      verdict: 'début non établi',
      motif: 'aucune assertion de début pour cet article',
      debut_traduction: '',
    })
    expect(verdict(traduction(DEBUT))).toBe('texte conforme')
  })

  test('la bonne date sur une autre variable ne prouve rien', () => {
    const entrees = '  entrée date_d_application contenu date\n  entrée date_de_naissance contenu date'
    const l = comparer(
      unite,
      traduction('  assertion date_de_naissance >= |2010-01-01|', entrees),
      documents(article()),
    )
    expect(l).toMatchObject({ verdict: 'début non établi', debut_traduction: '' })
    expect(l.motif).toContain('date_de_naissance')
  })

  test('une assertion conditionnelle, disjointe ou niée n’est pas une borne', () => {
    for (const forme of [
      'sous condition majeur conséquence date_d_application >= |2010-01-01|',
      'majeur ou date_d_application >= |2010-01-01|',
      'non (date_d_application >= |2010-01-01|)',
    ])
      expect(verdict(traduction(`  assertion ${forme}`))).toBe('début non établi')
  })

  test('une borne plus tardive l’emporte sur la bonne date', () => {
    const l = comparer(
      unite,
      traduction(`${DEBUT}\n  assertion date_d_application >= |2012-01-01|`),
      documents(article()),
    )
    expect(l).toMatchObject({ verdict: 'écart', debut_traduction: '2012-01-01' })
    expect(verdict(traduction('  assertion date_d_application > |2010-01-01|'))).toBe('écart')
  })

  test('la borne d’un article ne prouve pas celle d’un autre article du même module', () => {
    const autre = 'LEGIARTI000000000002'
    const suite = (regles: string) =>
      `#### Article L10-2|${autre}\n\nAutre.\n\n\`\`\`catala\ndéclaration champ d'application Autre:\n  entrée date_d_application contenu date\n\nchamp d'application Autre:\n${regles}\n\`\`\`\n`
    const lu = (source: string) =>
      comparer(
        { ...unite, legiarti: autre },
        source,
        new Map([[autre, new Map([['c', article({ id: autre, num: 'L10-2', texte: 'Autre.' })]])]]),
      ).verdict
    expect(lu(`${traduction(DEBUT)}\n${suite('')}`)).toBe('début non établi')
    expect(lu(`${traduction(DEBUT)}\n${suite(DEBUT)}`)).toBe('texte conforme')
  })

  test('chaque champ d’application qui reçoit la date doit la borner', () => {
    const second = `\n\`\`\`catala\ndéclaration champ d'application Autre:\n  entrée date_d_application contenu date\n\nchamp d'application Autre:\n  définition x égal à vrai\n\`\`\`\n`
    expect(verdict(traduction(DEBUT) + second)).toBe('début non établi')
  })
})

describe('5067853437 : fin exclue', () => {
  const fin = (regles: string, entrees?: string, date = '2027-01-01') =>
    comparer(
      unite,
      traduction(`${DEBUT}\n${regles}`, entrees),
      documents(article({ fin: date, etat: 'ABROGE_DIFF' })),
    ).a_lire

  test('date exacte et exclusive, sous l’une ou l’autre écriture', () => {
    expect(fin('  assertion date_d_application < |2027-01-01|')).toBe('')
    expect(fin('  assertion date_d_application <= |2026-12-31|')).toBe('')
    expect(
      fin('  assertion (date_d_application >= |2010-01-01|)\n    et (date_d_application < |2027-01-01|)'),
    ).toBe('')
  })

  test('date erronée et égalité sont signalées', () => {
    expect(fin('  assertion date_d_application < |2099-01-01|')).toContain('2099-01-01 dans le code')
    expect(fin('  assertion date_d_application <= |2027-01-01|')).toContain('2027-01-02 dans le code')
    expect(fin('  assertion date_d_application < |2020-01-01|')).toContain('2020-01-01 dans le code')
  })

  test('autre variable, définition ou essai ne bornent pas la version', () => {
    const entrees = '  entrée date_d_application contenu date\n  entrée date_du_contrat contenu date'
    expect(fin('  assertion date_du_contrat < |2027-01-01|', entrees)).toContain('non assertée')
    expect(fin('  définition ancien égal à\n    date_d_application < |2027-01-01|')).toContain('non assertée')
  })

  test('une fin absente de LEGI est signalée aussi', () => {
    expect(fin('  assertion date_d_application < |2027-01-01|', undefined, '2999-01-01')).toContain(
      'sans fin dans LEGI',
    )
  })
})

describe('5067853439 : deux chemins pour un identifiant', () => {
  const abroge = article({ fin: '2027-01-01', etat: 'ABROGE', provenance: 'b.tar.gz' })

  test('numéro, état ou fin en désaccord : abstention, dans les deux ordres', () => {
    for (const autre of [
      abroge,
      article({ num: 'L10-2' }),
      article({ etat: 'ABROGE' }),
      article({ fin: '2027-01-01' }),
    ]) {
      const [a, b] = [documents(article(), autre), documents(autre, article())].map((d) =>
        comparer(unite, traduction(DEBUT), d),
      )
      expect(a).toMatchObject({ verdict: 'abstention', etat_legi: '', fin_legi: '' })
      expect(a?.motif).toContain('deux documents')
      expect(a).toEqual(b)
    }
  })

  test('deux documents identiques : même ligne dans les deux ordres', () => {
    const copie = article({ provenance: 'b.tar.gz' })
    const [a, b] = [documents(article(), copie), documents(copie, article())].map((d) =>
      comparer(unite, traduction(DEBUT), d),
    )
    expect(a).toMatchObject({ verdict: 'texte conforme', provenance_legi: 'a.tar.gz ; b.tar.gz' })
    expect(a).toEqual(b)
  })

  test('pieces.ts ne choisit pas non plus', () => {
    expect(pieces.relever(documents(article(), abroge), [ID])).toEqual([
      { id: ID, divergences: ['etat', 'fin'] },
    ])
  })
})

describe('5067853442 : inventaire du rejeu', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'bdl-inventaire-'))
  afterAll(() => rmSync(dossier, { recursive: true, force: true }))
  const STOCK = 'Freemium_legi_global_20260101-000000.tar.gz'
  const [UN, DEUX] = ['LEGI_20260102-000000.tar.gz', 'LEGI_20260103-000000.tar.gz']
  const archive = async (nom: string, contenu = nom) => {
    const octets = Bun.gzipSync(await new Bun.Archive({ 'x/lisez.txt': contenu }).bytes())
    await Bun.write(join(dossier, nom), octets)
    return { nom, sha256: new Bun.CryptoHasher('sha256').update(octets).digest('hex') }
  }

  test('archive absente ou modifiée : refus ; archive en plus : ignorée', async () => {
    const archives = [await archive(STOCK), await archive(UN), await archive(DEUX)]
    const inventaire = { arrete_au: '2026-01-03', archives }
    expect((await legi.lireSource(dossier, [ID], inventaire)).lectures).toEqual(
      archives.map((a) => `${a.nom} sha256=${a.sha256}`),
    )
    await archive('LEGI_20260104-000000.tar.gz')
    expect((await legi.lireSource(dossier, [ID], inventaire)).lectures).toHaveLength(3)
    // Sans fichier `.sha256` à côté, seule l'empreinte de l'inventaire peut voir la différence.
    await archive(UN, 'autre contenu')
    await expect(legi.lireSource(dossier, [ID], inventaire)).rejects.toThrow(
      'empreinte différente de l’inventaire',
    )
    await archive(UN)
    rmSync(join(dossier, UN))
    await expect(legi.lireSource(dossier, [ID], inventaire)).rejects.toThrow(UN)
    await expect(legi.lireSource(join(dossier, STOCK), [ID], inventaire)).rejects.toThrow('incomplet')
    expect((await legi.lireSource(dossier, [ID])).lectures).toHaveLength(3)
  })

  test('l’inventaire figé est celui des pièces publiées', () => {
    const { archives } = legi.inventaireFige()
    expect(archives).toHaveLength(53)
    expect(archives.at(-1)?.nom).toBe('LEGI_20261226-212654.tar.gz')
    const publiees = JSON.parse(readFileSync(join(import.meta.dir, 'pieces-anomalies.json'), 'utf8')).lectures
    expect(archives.map((a) => `${a.nom} sha256=${a.sha256}`)).toEqual(publiees)
  })

  test('une source refusée ou une exploration ne touche pas au bilan publié', () => {
    const bilan = () => sha256Hex(readFileSync(join(import.meta.dir, 'audit.csv'), 'utf8'))
    const avant = bilan()
    const lancer = (...options: string[]) =>
      Bun.spawnSync(['bun', join(import.meta.dir, 'comparer.ts'), ...options], { stderr: 'pipe' })
    expect(lancer('--source', dossier).exitCode).toBe(2)
    expect(lancer('--exploratoire', '--source', dossier).exitCode).not.toBe(0)
    expect(bilan()).toBe(avant)
    expect(() => comparateur.dossierDeSortie(true, import.meta.dir)).toThrow('--exploratoire')
    expect(comparateur.dossierDeSortie(true, dossier)).toBe(dossier)
  })
})

describe('5068039791 : tous les champs placés sous le titre', () => {
  const AUTRE = 'LEGIARTI000000000002'
  const DATE = '  entrée date_d_application contenu date'
  const FIN = '  assertion date_d_application < |2027-01-01|'
  const bloc = (code: string) => `\n\`\`\`catala\n${code}\n\`\`\`\n`
  const titre = (num: string, id: string, texte: string) => `#### Article ${num}|${id}\n\n${texte}\n`
  const declarer = (nom: string, corps = DATE) => `déclaration champ d'application ${nom}:\n${corps}\n`
  const corps = (nom: string, regles: string) =>
    `champ d'application ${nom}:\n${regles}\n  définition y égal à vrai\n`
  const entier = (nom: string, regles: string) => bloc(`${declarer(nom)}\n${corps(nom, regles)}`)
  const lu = (source: string) =>
    comparer(unite, source, documents(article({ fin: '2027-01-01', etat: 'ABROGE_DIFF' })))
  const [BORNES, UN, DEUX] = [
    `${DEBUT}\n${FIN}`,
    titre('L10-1', ID, 'Texte.'),
    titre('L10-2', AUTRE, 'Autre.'),
  ]
  const NON_ETABLI = { verdict: 'début non établi', debut_traduction: '', fin_traduction: '' }

  test('le cas relevé : Deux n’asserte rien sous le premier de deux titres', () => {
    const l = lu(UN + entier('Un', BORNES) + entier('Deux', '') + DEUX + entier('Trois', DEBUT))
    expect(l).toMatchObject({ ...NON_ETABLI, motif: 'Deux répond sans borne de version' })
    expect(l.a_lire).toContain('non assertée')
    // Avec les mêmes bornes, ou placé sous l'autre titre, il n'empêche rien.
    for (const suite of [entier('Deux', BORNES) + DEUX + entier('Trois', DEBUT), DEUX + entier('Deux', '')])
      expect(lu(UN + entier('Un', BORNES) + suite)).toMatchObject({ verdict: 'texte conforme', a_lire: '' })
  })

  test('déclaré avant les titres, un champ se rattache par ses corps ; sans corps, à tous les articles', () => {
    const avant = bloc(declarer('Un') + declarer('Deux'))
    const premier = UN + bloc(corps('Un', BORNES))
    expect(lu(avant + premier + bloc(corps('Deux', '')) + DEUX).motif).toContain('Deux répond sans')
    expect(lu(avant + premier + DEUX + bloc(corps('Deux', ''))).verdict).toBe('texte conforme')
    expect(lu(avant + premier + DEUX).motif).toContain('Deux répond sans')
  })

  test('une borne du même champ sous un autre titre ne s’attribue pas', () => {
    const avant = bloc(declarer('Un'))
    for (const [ici, ailleurs] of [
      [BORNES, '  assertion date_d_application < |2015-01-01|'],
      ['', BORNES],
    ] as const)
      expect(lu(avant + UN + bloc(corps('Un', ici)) + DEUX + bloc(corps('Un', ailleurs)))).toMatchObject({
        ...NON_ETABLI,
        motif: 'borne écrite sous le titre d’un autre article',
      })
  })

  test('un titre répété compte tout entier', () => {
    const l = lu(UN + entier('Un', BORNES) + DEUX + entier('Trois', DEBUT) + UN + entier('Deux', ''))
    expect(l.motif).toContain('Deux répond sans')
  })

  test('un champ sans date est borné par ceux qui l’appellent, ou par rien', () => {
    const calcul = bloc(`${declarer('Deux', '  entrée x contenu entier')}\n${corps('Deux', '')}`)
    expect(lu(UN + entier('Un', BORNES) + calcul).motif).toContain('Deux répond sans')
    const appel = '  définition z égal à (résultat de Deux avec { -- x: 1 }).y'
    expect(lu(UN + entier('Un', `${BORNES}\n${appel}`) + calcul).verdict).toBe('texte conforme')
    const sousChamp = bloc(
      `${declarer('Un', `${DATE}\n  calcul champ d'application Deux`)}\n${corps('Un', BORNES)}`,
    )
    expect(lu(UN + sousChamp + calcul).verdict).toBe('texte conforme')
    // Un essai qui l'appelle ne le borne pas, un appelant sans borne non plus.
    const essai = bloc(`#[test]\ndéclaration champ d'application TestDeux:\n  c champ d'application Deux\n`)
    expect(lu(UN + entier('Un', BORNES) + calcul + essai).verdict).toBe('début non établi')
    expect(lu(UN + entier('Un', BORNES) + calcul + entier('Trois', appel)).motif).toContain('Trois répond')
  })

  test('une assertion dans un corps sous condition n’est pas une borne', () => {
    for (const tete of [' sous condition majeur:', '\n  sous condition majeur:']) {
      const conditionnel = corps('Un', BORNES).replace(':', tete)
      expect(lu(UN + bloc(`${declarer('Un')}\n${conditionnel}`)).motif).toContain('forme non reconnue')
    }
  })
})
