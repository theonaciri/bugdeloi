import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { legalTextHash } from '../../core/src/legi.ts'
import { type Certificat, certifier, imprimee, perime, relue, type TexteEpingle } from './certificat.ts'
import type { Formule } from './formule.ts'
import { reconnaitre } from './grammaire.ts'
import type { Primitive, Renvoi } from './ir.ts'
import { ecrireLettres, ecrireMots, lireLettres, lireMesure } from './nombres.ts'
import { equivalence, obligations, obligationsElection } from './preuves.ts'
import { type Programme, programmer } from './semantique.ts'
import { prouver } from './solveur.ts'
import { localiser } from './subdivision.ts'

// Le solveur partage la machine avec le reste de la suite : le délai ne doit pas juger la preuve à sa place.
setDefaultTimeout(120_000)

const R224_5 =
  "Dans les dix jours qui suivent la séance, les procès-verbaux des délibérations du conseil ou du conseil d'administration sont envoyés au ministre chargé de la sécurité sociale et au ministre chargé du budget. En cas d'urgence, le ministre chargé de la sécurité sociale peut après entente avec le ministre chargé du budget viser, pour exécution immédiate, une délibération qui lui a été communiquée en application de l'article L. 224-10."
const R221_3 =
  "Le conseil élit en son sein le président et le vice-président. L'élection a lieu au scrutin secret. Aux premier et deuxième tours de scrutin, l'élection a lieu à la majorité absolue des suffrages exprimés, exclusion faite des bulletins blancs ou nuls, et, au troisième tour, à la majorité relative des suffrages exprimés et, en cas de partage des voix, au bénéfice de l'âge."
const R200_3 =
  "Sauf dans le cas prévu à l'article R. 200-4, l'avis doit être notifié au ministre chargé de la sécurité sociale dans le délai de vingt et un jours à compter de la date de réception du projet de mesure législative ou réglementaire. Toutefois, en cas d'urgence, dûment invoquée dans la lettre de saisine, ce délai est réduit à onze jours."

const primitives = (texte: string): Primitive[] => {
  const r = reconnaitre(texte)
  if (!r.ok) throw new Error(`${r.motif} : ${r.detail}`)
  return r.representation.primitives
}
const programme = (texte: string) => programmer(primitives(texte))
const echecs = async (p: Programme) =>
  (await prouver(obligations(p))).filter((x) => !x.tenue).map((x) => x.id)

describe('nombres', () => {
  test('chaque entier écrit en lettres se relit à l’identique', () => {
    for (let i = 1; i <= 20_000; i++) expect(lireLettres(ecrireLettres(i))).toBe(i)
    for (let i = 20_001; i < 1_000_000; i += 997) expect(lireLettres(ecrireLettres(i))).toBe(i)
  })
  test('une mesure est lue en entier ou refusée', () => {
    const lire = (t: string) => {
      const m = lireMesure(t, 0)
      return m && [m.valeur, m.unite]
    }
    expect(lire('3 000 euros')).toEqual([300_000, 'centime'])
    expect(lire('1 000,50 €')).toEqual([100_050, 'centime'])
    expect(lire('0,016 %')).toEqual([160, 'millionième'])
    expect(lire('vingt et un jours')).toEqual([21, 'jour'])
    expect(lire('quatre-vingt-onze ans')).toEqual([91, 'an'])
    for (const t of [
      '0,001 euro',
      '3 00 euros',
      'dix jours ouvrés',
      'dix jours francs',
      'quelques jours',
      'vingt un jours',
      'trois fois',
      'cent mille mille euros',
    ])
      expect(lireMesure(t, 0)).toBeNull()
  })
  test('la relecture attrape une constante faussée', () => {
    const texte = 'dans les vingt et un jours'
    const m = lireMesure('vingt et un jours', 9)
    if (!m) throw new Error('mesure non lue')
    expect(relue(m, texte)).toBe(true)
    expect(relue({ ...m, valeur: 20 }, texte)).toBe(false)
    expect(relue({ ...m, unite: 'mois' }, texte)).toBe(false)
    expect(ecrireMots({ ...m, valeur: 1350, unite: 'centime' })).toContain('13,50 euros')
  })
})

describe('peines', () => {
  const FAIT = "Le fait de ne pas remettre le document prévu à l'article L. 1"
  const lire = (t: string) => {
    const r = reconnaitre(t)
    if (!r.ok) return r.motif
    const [p] = r.representation.primitives
    if (p?.genre !== 'peine') return p?.genre
    const m = (x: { valeur: number; unite: string } | null) => (x ? `${x.valeur} ${x.unite}` : '-')
    return [m(p.emprisonnement), m(p.amende), m(p.classe), ...p.faits.renvois.map((x) => x.num)].join(' | ')
  }
  test('chaque écriture admise donne la peine du texte', () => {
    const cas: [string, string][] = [
      [`${FAIT} est puni d'une amende de 3 750 euros.`, '- | 375000 centime | - | L1'],
      [`${FAIT}, est puni de 15 000 € d'amende.`, '- | 1500000 centime | - | L1'],
      [
        `${FAIT} est puni d'un emprisonnement d'un an et d'une amende de 3 750 euros.`,
        '1 an | 375000 centime | - | L1',
      ],
      [
        "La violation des interdictions prévues au II de l'article L. 2 est punie d'une peine d'emprisonnement de deux ans et d'une amende de 300 000 euros.",
        '2 an | 30000000 centime | - | L2',
      ],
      [
        `${FAIT} est puni de six mois d'emprisonnement et de 6 000 euros d'amende.`,
        '6 mois | 600000 centime | - | L1',
      ],
      [
        `${FAIT} est puni de l'amende prévue pour les contraventions de la quatrième classe.`,
        '- | - | 4 classe | L1',
      ],
      [
        `${FAIT} est puni de la peine d'amende prévue pour les contraventions de la 5 e classe.`,
        '- | - | 5 classe | L1',
      ],
      [
        "Le fait de méconnaître les dispositions des articles R. 1, R. 2-3 et D. 4 bis, sauf accord, est puni d'une amende de 10 euros.",
        '- | 1000 centime | - | R1 | R2-3 | D4bis',
      ],
    ]
    for (const [t, attendu] of cas) expect([t, lire(t)]).toEqual([t, attendu])
  })
  test('une conséquence cachée, une peine modulée ou un renvoi non lu sont refusés', () => {
    const fin = "est puni d'une amende de 10 euros."
    for (const t of [
      // La peine ne finit pas la phrase.
      `${FAIT} est puni d'une amende de 10 euros, prononcée autant de fois qu'il y a de salariés concernés.`,
      `${FAIT} est puni d'une amende de 10 euros par salarié.`,
      `${FAIT} est puni d'une amende de 10 euros. En cas de récidive, l'amende est doublée.`,
      `${FAIT} est puni d'une amende de 10 euros ou d'un emprisonnement d'un an.`,
      `${FAIT} est puni d'une amende pouvant atteindre 10 euros.`,
      `${FAIT} est puni d'un emprisonnement de dix jours et d'une amende de 10 euros.`,
      `${FAIT} est puni de l'amende prévue pour les contraventions de la sixième classe.`,
      `${FAIT} n'${fin}`,
      `${FAIT} peut être puni d'une amende de 10 euros.`,
      // Une seconde règle est glissée dans la description.
      `${FAIT} est interdit et ${fin}`,
      `${FAIT} est puni d'un blâme et ${fin}`,
      `Le fait de vendre, sans préjudice des peines encourues, ${fin}`,
      `Le fait de vendre en récidive ${fin}`,
      `En cas de récidive, le contrevenant ${fin}`,
      // Un renvoi échappe à la lecture.
      `Le fait de méconnaître les dispositions des articles L. 1 à L. 4 ${fin}`,
      `Le fait de méconnaître les articles L. 1, L. 2 et L. 3 à L. 5 ${fin}`,
      `Le fait de méconnaître les dispositions des 1° et 2° de l'article L. 1 ${fin}`,
      `Le fait de méconnaître les dispositions des I et II de l'article L. 1 ${fin}`,
      `Le fait de méconnaître le cinquième et le sixième alinéa de l'article L. 1 ${fin}`,
      `Le fait de méconnaître les dispositions des a et b de l'article L. 1 ${fin}`,
      `Le fait de méconnaître les dispositions de l'article L. 1 du code du travail ${fin}`,
      `Le fait de méconnaître les dispositions des articles L. 1 et L. 2 du code du travail ${fin}`,
      `Le fait de méconnaître l'article précédent ${fin}`,
      `Le fait de méconnaître l'article L. 1-A ${fin}`,
      `Le fait de méconnaître un décret ${fin}`,
      `Le fait de méconnaître la loi ${fin}`,
      // Revue adverse de #1222.
      `Le fait de ne pas remettre le document prévu au I bis des articles L. 1 et L. 2 ${fin}`,
      `Le fait de ne pas remettre le document prévu au a des articles L. 1 et L. 2 ${fin}`,
      `Le fait de ne pas remettre le document prévu à l'article L. 1 undecies ${fin}`,
      `Le fait de ne pas remettre le document prévu aux articles L. 1 et L. 2 et suivants ${fin}`,
      `Le fait de ne pas remettre le document prévu à l'article L. 1, II ${fin}`,
      `Le fait de ne pas remettre le document prévu à l'article L. 1, dans sa rédaction antérieure ${fin}`,
      `Le fait de méconnaître les dispositions du I ainsi que du II de l'article L. 1 ${fin}`,
      `Le fait de méconnaître les dispositions du I, et du II de l'article L. 1 ${fin}`,
      `Le fait de vendre malgré le retrait constitue l'article L. 1 ${fin}`,
      `Le fait de frauder entraîne le retrait de l'agrément et son auteur ${fin}`,
      `Le fait de vendre fait obstacle à l'agrément et l'employeur ${fin}`,
      `Le fait de vendre comporte retrait de l'agrément et l'employeur ${fin}`,
      `Le fait de vendre menace la sécurité et le conducteur ${fin}`,
      // Seconde revue adverse.
      `Le fait de vendre sans autorisation demeure illicite et le professionnel ${fin}`,
      `Le fait de diffuser des images ainsi que des messages sans autorisation fait obstacle à l'agrément et le professionnel ${fin}`,
      `Le fait de vendre des documents autres que ceux de l'employeur est illicite et le professionnel ${fin}`,
      `Le fait de vendre à une personne qui exerce est illicite et le professionnel ${fin}`,
      // Troisième revue adverse : « ne … que » n'ouvre aucune proposition.
      `Le fait de ne fournir que des renseignements inexacts fait obstacle à l'agrément et le professionnel ${fin}`,
      `Le fait de ne remettre que des documents inexacts est illicite et le professionnel ${fin}`,
      `Le fait de ne remettre que celle-ci est illicite et le professionnel ${fin}`,
      // Quatrième revue adverse : verbe oublié, « dont » sans verbe, pronom pris pour un article.
      `Le fait de fournir des renseignements inexacts fausse la concurrence et le professionnel ${fin}`,
      `Le fait de ne pas fournir les documents demandés, dont le contrat, fait obstacle à l'agrément et le professionnel ${fin}`,
      `Le fait de diffuser des images du mineur sans son accord le menace et le professionnel ${fin}`,
      `Le fait de fournir des documents inexacts fausse la concurrence dont l'employeur ${fin}`,
      `Le fait pour l'employeur ou le bailleur de vendre fausse la concurrence, et tout professionnel ${fin}`,
      `La violation des obligations fausse la concurrence et l'agence est punie d'une amende de 10 euros.`,
      `La violation des obligations ${fin}`,
      // Cinquième revue adverse : l'exception du préambule ne se déduit pas d'une absence d'infinitif.
      `Le fait de ne fournir que des renseignements inexacts fausse la concurrence et le professionnel ${fin}`,
      `Le non-respect des conditions de vente fausse la concurrence et le professionnel ${fin}`,
      `Le défaut de déclaration fausse la concurrence, et le professionnel ${fin}`,
      `Le fait d'avoir vendu fausse la concurrence et le professionnel ${fin}`,
      // Sixième revue adverse : un complément sépare « et » du second sujet.
      `Le fait de fournir des renseignements inexacts fausse la concurrence et en cas de fraude le professionnel ${fin}`,
      `Le non-respect des conditions de vente fausse la concurrence et dans ce cas le professionnel ${fin}`,
      `Le non-respect des conditions de vente fausse la concurrence et en cas de refus de vendre, le professionnel ${fin}`,
      `Le non-respect des conditions fausse la concurrence et en cas de fraude dans l'activité qu'il exerce le professionnel ${fin}`,
      `Le non-respect des conditions prévues à l'article L. 1 fausse la concurrence et en application de l'article L. 2 le professionnel ${fin}`,
      // Septième revue adverse : un seul sujet, deux verbes.
      `Le fait de fournir des renseignements inexacts fausse la concurrence et, en cas de fraude, ${fin}`,
      `Le non-respect des conditions de vente fausse la concurrence et en cas de fraude ${fin}`,
      `Le non-respect des conditions de vente fausse la concurrence et à ce titre ${fin}`,
      `Le non-respect des conditions de vente fausse la concurrence et de ce fait ${fin}`,
      `Le fait de vendre à perte ou, sans autorisation, ${fin}`,
      // Huitième revue adverse : verbes homographes trouvés en lisant tout le vocabulaire.
      `Le défaut de paiement des cotisations légitime la suspension des droits et à compter de la mise en demeure ${fin}`,
      `Le défaut de paiement des cotisations légitime la suspension des droits au terme des délais et des formalités ${fin}`,
      `Le défaut de paiement prescrit la restitution des sommes et des droits ${fin}`,
      // Neuvième revue adverse : un pronom devant un verbe homographe.
      `Le fait de diffuser des images de personnes sans leur accord les menace et à la demande de ces personnes ${fin}`,
      `Le fait de diffuser des images d'une personne sans son accord la menace et à la demande de cette personne ${fin}`,
      `Le fait § de vendre ${fin}`,
      `${FAIT} ${fin} ${FAIT.replace('L. 1', 'L. 2')} ${fin}`,
    ])
      expect([t, typeof lire(t) === 'string' && !lire(t)?.includes('|')]).toEqual([t, true])
  })
  test('la classe se relit, et une classe faussée est attrapée', () => {
    const texte = "Le fait de vendre est puni de l'amende prévue pour les contraventions de la 5e classe."
    const [p] = primitives(texte)
    if (p?.genre !== 'peine' || !p.classe) throw new Error('classe non lue')
    expect(relue(p.classe, texte)).toBe(true)
    expect(relue({ ...p.classe, valeur: 4 }, texte)).toBe(false)
  })
})

describe('grammaire', () => {
  test('une phrase dont un seul morceau n’est pas compris est refusée', () => {
    const refus: [string, string][] = [
      ['Le taux est fixé à 20 %, sauf en cas de fraude.', 'phrase_non_reconnue'],
      ['Le montant de la prime est fixé à 10 euros par jour.', 'phrase_non_reconnue'],
      ['Le montant dû en cas de récidive est fixé à 10 euros.', 'designation_conditionnelle'],
      [
        'Le montant de la prime ou de l’allocation est fixé à 10 euros.'.replace('’', "'"),
        'designation_conditionnelle',
      ],
      ['Le montant mentionné au deuxième alinéa est fixé à 10 euros.', 'designation_conditionnelle'],
      ['Le taux de la taxe est fixé à 10 euros.', 'unite_incompatible'],
      ['Le délai prévu est fixé à dix jours ouvrables.', 'phrase_non_reconnue'],
      ['La couleur du véhicule est fixée à 3.', 'phrase_non_reconnue'],
      ['Le taux est fixé à 10 %. Le taux est fixé à 20 %.', 'contraintes_multiples'],
      [
        'Le montant ne peut être inférieur à 20 euros. Le montant ne peut excéder 10 euros.',
        'contraintes_multiples',
      ],
      ['Le montant est fixé à 20 euros. Le montant ne peut excéder 10 euros.', 'contraintes_multiples'],
      [
        "Le montant mentionné à l'article L. 213-1 est fixé à 20 euros. Le montant mentionné à l'article L.213-1 ne peut excéder 10 euros.",
        'contraintes_multiples',
      ],
      [
        "Le montant mentionné au 1° de l'article L. 213-1 est fixé à 20 euros. Le montant maximal mentionné à l'article L. 213-1 ne peut excéder 10 euros.",
        'contraintes_multiples',
      ],
      ['Le montant notifié au ministre est fixé à 10 euros.', 'mot_hors_lexique'],
      ['Le montant § est fixé à 10 euros.', 'designation_conditionnelle'],
      // Seconde revue adverse de #1214 : conditions faites de mots connus, signe avalé.
      ["Le montant en absence d'activité est fixé à 10 euros.", 'mot_hors_lexique'],
      ['Le montant à la date de réception est fixé à 10 euros.', 'mot_hors_lexique'],
      ['Le montant ≥ le plafond est fixé à 10 euros.', 'designation_conditionnelle'],
      // Phrases de la revue adverse de #1214 : la condition et la périodicité étaient avalées par le destinataire.
      [
        'Dans les dix jours qui suivent la séance, les procès-verbaux sont envoyés au ministre et au conseil uniquement sur demande.',
        'mot_hors_lexique',
      ],
      [
        'Dans les dix jours qui suivent la séance, les procès-verbaux sont envoyés au ministre et au conseil tous les deux jours.',
        'mot_hors_lexique',
      ],
      [R224_5.replace('dix jours', 'un jours'), 'unite_non_prise_en_charge'],
      ['Le taux est fixé à 20 %. Un décret précise le présent article.', 'phrase_non_reconnue'],
      ["L'élection a lieu au scrutin secret.", 'aucune_regle'],
      [R224_5.replace('dix jours', 'dix jours ouvrables'), 'phrase_non_reconnue'],
      [R200_3.replace('onze', 'trente'), 'phrase_non_reconnue'],
      [R221_3.replace('majorité relative', 'majorité'), 'phrase_non_reconnue'],
    ]
    for (const [texte, motif] of refus) {
      const r = reconnaitre(texte)
      expect([texte, r.ok ? 'reconnu' : r.motif]).toEqual([texte, motif])
    }
  })
  test('une dérogation n’est jamais séparée de la règle qu’elle écarte', () => {
    const r = reconnaitre(
      'Le taux de la taxe est fixé à 20 %. Toutefois, le taux de la surtaxe est fixé à 5 %.',
    )
    expect(r.ok).toBe(false)
  })
  test('les constantes et les passages viennent du texte', () => {
    const [a, b, visa] = primitives(R224_5)
    if (a?.genre !== 'délai' || b?.genre !== 'délai' || visa?.genre !== 'autorisation')
      throw new Error('primitives inattendues')
    expect(R224_5.slice(a.mesure.passage.debut, a.mesure.passage.fin)).toBe('dix jours')
    // Un délai par ministre : l'envoi à l'un ne dit rien de l'envoi à l'autre (#1205).
    expect([a.acte.texte, b.acte.texte].map((x) => x.split('envoyés ')[1])).toEqual([
      'au ministre chargé de la sécurité sociale',
      'au ministre chargé du budget',
    ])
    expect(visa.prealables.map((p) => R224_5.slice(p.passage.debut, p.passage.fin))).toEqual([
      'entente avec le ministre chargé du budget',
      "qui lui a été communiquée en application de l'article L. 224-10",
    ])
    expect(visa.prealables[1]?.renvois[0]?.num).toBe('L224-10')
  })
})

describe('preuves', () => {
  test('les articles réels passent toutes leurs obligations', async () => {
    for (const t of [
      R224_5,
      R221_3,
      R200_3,
      "Le capital initial d'une SICAV ne peut être inférieur à 300 000 €.",
    ])
      expect(await echecs(programme(t))).toEqual([])
  })

  test('#1204 : l’âge en années révolues élit deux candidats, la preuve le refuse', async () => {
    // Règle de la fiche refusée : « au moins autant de voix et au moins le même âge ».
    const fautive = '(or (> va vb) (and (= va vb) (<= na nb)))'
    const r = await prouver(obligationsElection('x', fautive))
    expect(r.filter((x) => !x.tenue).map((x) => x.id)).toContain('x.unicité.relative')
  })

  test('un départage qui favorise le plus jeune est refusé', async () => {
    const r = await prouver(obligationsElection('x', '(or (> va vb) (and (= va vb) (> na nb)))'))
    expect(r.filter((x) => !x.tenue).map((x) => x.id)).toEqual(['x.âge'])
  })

  test('l’auteur du visa et le destinataire de la communication restent dans les données demandées', () => {
    const sens = programme(R224_5).entrees.map((e) => e.sens)
    expect(
      sens.some((x) => x.includes('viser') && x.includes('par le ministre chargé de la sécurité sociale')),
    ).toBe(true)
    expect(sens.some((x) => x.includes('au ministre chargé de la sécurité sociale en application'))).toBe(
      true,
    )
  })

  test('chaque borne porte sur un cas possible, même pour un délai long', async () => {
    expect(await echecs(programme(R224_5.replace('dix jours', 'quatre-vingt-dix jours')))).toEqual([])
  })

  test('#1205 : un préalable postérieur au visa ne peut pas l’autoriser', async () => {
    const p = programme(R224_5)
    const s = p.sorties.at(-1)
    if (!s) throw new Error('autorisation absente')
    const autorise = s.internes[0]
    const [visa = '', entente = '', communication = ''] = s.contrat.faits
    if (!autorise) throw new Error('règle absente')
    // Règle de la fiche refusée : urgence, entente et communication vraies, sans comparer aucune date.
    autorise.formule = {
      f: 'et',
      l: [visa, entente, communication].map(
        (x): Formule => ({ f: 'non', a: { f: 'var', nom: `${x}_non_accompli` } }),
      ),
    }
    const rates = await echecs(p)
    expect(rates.some((x) => x.includes('borne'))).toBe(true)
    expect(rates.length).toBeGreaterThan(1)
  })

  test('une donnée inconnue traitée comme un non est refusée', async () => {
    const p = programme(R200_3)
    // « Urgence inconnue » devient « pas d'urgence » dans toutes les règles.
    for (const i of p.sorties[0]?.internes ?? [])
      i.formule = JSON.parse(
        JSON.stringify(i.formule).replace(
          /\{"f":"var","nom":"(circonstance[^"]*)_peut_être_vrai"\}/g,
          '{"f":"non","a":{"f":"var","nom":"$1_peut_être_faux"}}',
        ),
      ) as Formule
    expect((await echecs(p)).some((x) => x.includes('solidité'))).toBe(true)
  })

  test('chaque altération d’une règle fait échouer une preuve, ou est prouvée sans effet', async () => {
    // Une altération sur onze par défaut ; `NOYAU_MUTATIONS=toutes` les essaie toutes (environ trois minutes).
    const pas = process.env.NOYAU_MUTATIONS === 'toutes' ? 1 : 11
    let refusees = 0
    const manquees: string[] = []
    const file = [
      R224_5,
      R200_3,
      "Le capital initial d'une SICAV ne peut être inférieur à 300 000 €.",
    ].flatMap((texte) => {
      const total = programme(texte).sorties.flatMap((s) =>
        s.internes.flatMap((i) => alterations(i.formule)),
      ).length
      return Array.from({ length: Math.ceil(total / pas) }, (_, k) => ({ texte, k: k * pas }))
    })
    await Promise.all(
      [0, 1, 2].map(async () => {
        for (let x = file.shift(); x; x = file.shift()) {
          const p = programme(x.texte)
          const { rang, nom } = alterer(p, x.k)
          const [origine, change] = [programme(x.texte).sorties[rang], p.sorties[rang]]
          if (!origine || !change) throw new Error('sortie absente')
          const siennes = obligations(p).filter((o) => o.id.startsWith(`${change.nom}.`))
          const r = await prouver([equivalence(p, origine, change), ...siennes])
          const sansEffet = r[0]?.tenue
          if (r.slice(1).some((y) => !y.tenue)) refusees++
          else if (!sansEffet) manquees.push(nom)
        }
      }),
    )
    expect(manquees).toEqual([])
    expect(refusees).toBeGreaterThan(8)
  }, 300_000)

  test('une réponse inconnue du solveur n’est jamais un succès', async () => {
    const dur =
      '(declare-const x Int)(declare-const y Int)(declare-const z Int)(assert (and (> x 1) (> y 1) (> z 1) (= (+ (* x x x) (* y y y)) (* z z z))))'
    const [r] = await prouver([
      { id: 'dur', enonce: '', attendu: 'unsat', smt: `(set-option :rlimit 20000)\n${dur}` },
    ])
    expect(r).toMatchObject({ reponse: 'unknown', tenue: false })
  }, 60_000)
})

/** Altérations d'une formule : opérateur, borne décalée d'un jour ou d'un centime, membre oublié. */
function alterations(f: Formule): Formule[] {
  if (f.f === 'cmp') {
    const autre = { '<': '<=', '<=': '<', '>': '>=', '>=': '>', '=': '<=' } as const
    return [{ ...f, op: autre[f.op] }]
  }
  if (f.f === 'non') return alterations(f.a).map((a) => ({ f: 'non', a }))
  if (f.f === 'var') return []
  return [
    ...f.l.map((_, i): Formule => ({ f: f.f, l: f.l.filter((__, k) => k !== i) })),
    ...f.l.flatMap((x, i) =>
      alterations(x).map((y): Formule => ({ f: f.f, l: f.l.map((z, k) => (k === i ? y : z)) })),
    ),
  ]
}
function alterer(p: Programme, k: number): { rang: number; nom: string } {
  let reste = k
  for (const [rang, s] of p.sorties.entries())
    for (const i of s.internes) {
      const liste = alterations(i.formule)
      if (reste < liste.length) {
        i.formule = liste[reste] as Formule
        return { rang, nom: `${i.nom} #${reste}` }
      }
      reste -= liste.length
    }
  throw new Error('altération absente')
}

describe('certificat', () => {
  const epingler = (num: string, alineas: string[], plus: Partial<TexteEpingle> = {}): TexteEpingle => ({
    legiarti: `LEGIARTI${`${num.charCodeAt(0)}${num.replace(/\D/g, '')}`.padStart(12, '0')}`,
    num,
    code: 'C',
    date_debut: '2020-01-01',
    date_fin: null,
    note: false,
    text_sha256: legalTextHash(alineas.join('\n')),
    alineas,
    ...plus,
  })
  const outils = { noyau: 'n', catala: '1.3.2' }
  const article = epingler('D213-1', [
    "Le montant mentionné au 2° de l'article L. 213-1 est fixé à 120 euros.",
  ])
  const loi = epingler(
    'L213-1',
    [
      'Le professionnel remet le contrat :',
      '1° Sur demande ;',
      '2° Si le montant dépasse un seuil fixé par décret.',
    ],
    { date_debut: '2022-01-01', date_fin: '2028-01-01' },
  )
  const vers = (t: TexteEpingle | null) => (_: Renvoi) => t

  test('il épingle le renvoi et ne vaut que pour la période commune', async () => {
    const r = await certifier(article, vers(loi), outils)
    if (!r.ok) throw new Error(r.detail)
    expect(r.certificat).toMatchObject({
      statut: 'certifié',
      validite: { debut: '2022-01-01', fin: '2028-01-01' },
    })
    expect(r.programme).toContain('égal à 120 €')
    const actuels = [article, loi].map(({ legiarti, code, num, text_sha256, note }) => ({
      legiarti,
      code,
      num,
      text_sha256,
      note,
    }))
    const [a, l] = actuels
    if (!a || !l) throw new Error('versions absentes')
    const c: Certificat = r.certificat
    expect(perime(c, actuels, '2026-12-22')).toBeNull()
    expect(perime(c, actuels, '2021-06-01')).toContain('hors de la période')
    expect(perime(c, [a, { ...l, text_sha256: 'autre' }], '2026-12-22')).toContain('le texte de L213-1')
    expect(perime(c, [a], '2026-12-22')).toContain("n'est plus la version")
    // Une note ou une seconde version applicable, sans que le texte change.
    expect(perime(c, [{ ...a, note: true }, l], '2026-12-22')).toContain('la note')
    expect(perime(c, [...actuels, { ...l, legiarti: 'LEGIARTI000000000009' }], '2026-12-22')).toContain(
      'plusieurs versions',
    )
  })

  test('un renvoi sans version, sans la subdivision citée ou sans la grandeur nommée empêche le certificat', async () => {
    const motif = async (t: TexteEpingle | null) => {
      const r = await certifier(article, vers(t), outils)
      return r.ok ? 'certifié' : r.motif
    }
    expect(await motif(null)).toBe('renvoi_non_resolu')
    expect(await motif(epingler('L213-1', ['Le montant est fixé par décret.']))).toBe('renvoi_non_resolu')
    expect(await motif(epingler('L213-1', ['1° Le taux ;', '2° Le délai.']))).toBe(
      'grandeur_absente_du_renvoi',
    )
    // #1665 : le montant n'est que dans le « b) » extérieur au 2°.
    const hors = 'b) Le montant est fixé par décret.'
    for (const l of [
      ['a) Les catégories :', '1° La première ;', '2° La seconde.', hors],
      ['a) Les catégories :', '1° La première ;', '2° Les personnes :', 'a) Adultes ;', 'b) Mineurs.', hors],
      ['a) Les catégories :', '1° La première ;', '2° La seconde.', hors.replace('b)', 'aa)')],
      ['1° La première ;', '2° La seconde.', hors.replace('b)', 'aa)')],
      ['1° La première ;', '2° Les suivantes :', 'a) Adultes.', hors.replace('b)', 'aa)')],
      // Une liste qui recommence sans nouveau numéro : rien ne dit que la seconde appartient au 2°.
      ['1° La première ;', '2° La seconde.', 'a) Adultes ;', 'b) Mineurs.', hors.replace('b)', 'a)')],
      // D331-41 : l'alinéa commun aux 1° et 2° est placé avant le 3°.
      [
        '1° Adultes.',
        '2° Mineurs.',
        'Pour ces deux catégories, le montant est fixé par décret.',
        '3° Autres.',
      ],
      // Le « a) » est ouvert dans le II ; la liste du I ne doit pas le cacher.
      [
        'I. Un :',
        '1° Agir.',
        'II. Deux :',
        'a) Définir :',
        '1° Le délai ;',
        '2° Personnes :',
        'a) Adultes.',
        hors,
      ],
    ])
      expect(await motif(epingler('L213-1', l))).toBe('renvoi_non_resolu')
    const dedans = ['1° La première ;', '2° Les suivantes :', 'a) Le délai ;', 'b) Le montant.']
    expect(await motif(epingler('L213-1', dedans))).toBe('certifié')
    expect(await motif({ ...loi, date_debut: '2010-01-01', date_fin: '2015-01-01' })).toBe(
      'renvoi_non_resolu',
    )
  })

  test('L224-70 : un alinéa général après le dernier numéro n’est pas rattaché à ce numéro', () => {
    const liste = [
      'Est qualifié de :',
      '3° Contrat de revente, un service ;',
      "4° Contrat d'échange, un système.",
    ]
    const general =
      'Pour les contrats visés aux 1° et 2°, la durée minimale tient compte de toute reconduction.'
    const ok = (renvoi: string, l: string[]) => localiser(`${renvoi} l'article L. 224-70`, l).ok
    expect(ok('prévu au 4° de', liste)).toBe(true)
    expect(ok('prévu au 4° de', [...liste, general])).toBe(false)
    expect(ok('prévu au 3° de', [...liste, general])).toBe(true)
    // La fin peut aussi venir d'un titre de rang supérieur, et la liste être faite de lettres.
    expect(ok('prévu au 1° du I de', ['I.- Sont fixés :', '1° Le montant.', general, 'II.- Le taux.'])).toBe(
      false,
    )
    expect(ok('prévu au b de', ['a) Le montant ;', 'b) Le taux.', 'Un décret les fixe.'])).toBe(false)
    expect(
      ok('prévu au b du 1° de', ['1° Fixer :', 'a) Un ;', 'b) Deux.', 'Un décret les fixe.', '2° Agir.']),
    ).toBe(false)
    // Revue de #1664, réel dans R3243-1 : le « b) » qui suit continue la liste du « a) », pas le 2°.
    const imbriquee = ['a) Fixer :', '1° Le montant ;', '2° Le taux ;', 'b) Verser la somme.']
    expect(ok('prévu au 1° de', imbriquee)).toBe(true)
    expect(ok('prévu au 2° de', imbriquee)).toBe(false)
    // Revue de #1666 : la sous-liste recommence à « a », ou un chiffre romain est placé sous un numéro.
    const double = ['a) Fixer :', '1° Un ;', '2° Deux :', 'a) Sous-un ;', 'b) Sous-deux ;', 'b) Verser.']
    expect(ok('prévu au 2° de', double)).toBe(false)
    expect(
      ok(
        'prévu au 2° de',
        double.filter((l) => l !== 'b) Sous-deux ;'),
      ),
    ).toBe(false)
    expect(ok('prévu au 1° de', double)).toBe(true)
    expect(ok('prévu au II de', ['1° Fixer :', 'I. Un ;', 'II. Deux ;', '2° Verser.'])).toBe(false)
    expect(ok('prévu au I de', ['I. Liste :', '2° Un ;', '3° Deux.', 'II. Suite.'])).toBe(true)
    expect(ok('prévu au I de', ['I. Liste :', '2° Un ;', '4° Deux.', 'II. Suite.'])).toBe(false)
    expect(ok('prévu au I de', ['I. Un :', '1° A ;', '2° B.', '1° C.', 'II. Deux.'])).toBe(false)
    expect(ok('prévu au I de', ['I. Un :', '1° A :', 'a) B ;', 'b) C.', '1° D.', 'II. Deux.'])).toBe(false)
    expect(ok('prévu au I de', ['I. Liste :', '9° Un.', 'II. Suite.'])).toBe(false)
    expect(ok('prévu au 2° de', ['1° Un :', 'a) A ;', 'b) B ;', '2° Deux :', 'a) C ;', 'b) D.'])).toBe(true)
    expect(
      ok('prévu au I de', ['I.- Un :', '1° A :', 'a) B ;', '2° C :', 'a) D ;', 'b) E.', 'II.- Deux.']),
    ).toBe(true)
    // Des sous-titres ou des tirets appartiennent bien au dernier numéro.
    expect(ok('prévu au 2° de', ['1° Un ;', '2° Les enfants :', 'a) Mineurs ;', 'b) Infirmes.'])).toBe(true)
  })

  test('D2135-34 : un renvoi à une subdivision abrogée ou incertaine n’est pas résolu', () => {
    const loi = [
      'I. - Les ressources sont constituées par :',
      '1° Une subvention ;',
      '2° Une aide.',
      'Un décret fixe leur liste.',
      'II. - (Abrogé) ;',
      'III. - Le taux est fixé :',
      '1° Pour les uns ;',
      '2° Pour les autres.',
    ]
    const lire = (renvoi: string) => {
      const c = localiser(`${renvoi} l'article L. 2135-10`, loi)
      return c.ok ? c.lignes.join(' ') : c.raison
    }
    expect(lire('prévue au II de')).toBe('subdivision abrogée')
    // L'alinéa sans titre qui suit le dernier numéro peut valoir pour les deux : le noyau ne le rattache pas au 2°.
    expect(lire('prévue au 2° du I de')).toContain('incertain')
    expect(lire('prévue au 1° du I de')).toStartWith('1° ')
    expect(lire('prévue au 2° du III de')).toBe('2° Pour les autres.')
    expect(lire('prévue au 2° de')).toContain('incertain')
    expect(lire('prévue au 3° du I de')).toContain('introuvable')
    expect(lire('prévue au dernier alinéa du I de')).toBe('Un décret fixe leur liste.')
    expect(lire('prévue au quatrième alinéa du I de')).toContain('incertain')
    expect(lire('prévue au dernier alinéa de')).toContain('incertain')
    expect(lire('prévue au IV de')).toContain('introuvable')
    // Seconde revue : phrase, lettre sans parenthèse, titre inconnu qui clôt le bloc.
    expect(lire('prévue à la dixième phrase de')).toBe('chemin non compris')
    const autre = (renvoi: string, lignes: string[]) => {
      const c = localiser(`${renvoi} l'article L. 1`, lignes)
      return c.ok ? c.lignes.join(' ') : c.raison
    }
    expect(autre('mentionné au b de', ['a) Le montant.', 'b) (Abrogé).'])).toBe('subdivision abrogée')
    expect(autre('mentionné au I de', ['I.- Le taux.', 'I quinquies.- Le montant.'])).toContain('incertain')
    expect(autre('mentionné au I de', ['I.- Le taux. II.- Le montant.'])).toContain('incertain')
    expect(autre('mentionné à', ['Le montant.'])).toBe('Le montant.')
    expect(autre('mentionné au I de', ['I. Un ; II. Deux.'])).toContain('incertain')
    expect(autre('mentionné au I de', ['I. Un, II. Deux.'])).toContain('incertain')
    expect(autre('mentionné au 1° de', ['1° Un, visé au 2° et aux 3° et 4° ;'])).toContain('Un')
    // Revue adverse de #1222 : titres collés à la ponctuation.
    for (const suite of [
      ';2°) Deux.',
      ' ; 2 °) Deux.',
      ', 2°) Deux.',
      ';2° Deux.',
      '. 2°) Deux.',
      ', 2° Deux.',
      ' 2° Deux.',
    ])
      expect(autre('mentionné au 1° de', [`1° Un${suite}`])).toContain('incertain')
    // L3142-88 : LEGI coupe une phrase en deux lignes.
    const coupe = [
      "Le salarié informe l'employeur, prévu aux articles L. 2123-9,",
      'L. 3123-7 et L. 4135-7.',
      'Le délai est de deux mois.',
      'Il est public.',
    ]
    expect(autre('mentionné au premier alinéa de', coupe)).toContain('incertain')
    expect(autre('mentionné au troisième alinéa de', coupe)).toContain('incertain')
    expect(autre('mentionné au dernier alinéa de', coupe)).toBe('Il est public.')
    expect(autre('mentionné au dernier alinéa de', coupe.slice(0, 2))).toContain('incertain')
    // Quatrième revue : formulations réelles de LEGI (L227-1, L422-8, 661, R416-8, 238 bis C), et « a) » suivi de « 1° ».
    for (const vide of [
      '(Paragraphe abrogé)',
      'Paragraphe abrogé',
      '(Alinéa abrogé).',
      '(Dispositions abrogées)',
      '(Sans objet)',
      '(Sans objet) ;',
    ])
      expect([vide, autre('mentionné au II de', ['I. - Un.', `II. - ${vide}`])]).toEqual([
        vide,
        'subdivision abrogée',
      ])
    expect(
      autre('mentionné au a) de', ['a) Opérations au crédit :', '1° Un ;', '2° Deux.', 'b) Autres.']),
    ).toContain('incertain')
    // Cinquième revue : tirets (157 bis, L313-12-2), « a) » suivi de « 1° », abréviation en fin de ligne, contenu parti ailleurs.
    expect(
      autre('mentionné au deuxième alinéa de', ['Sont exonérés :', '- le montant ;', '- le taux.']),
    ).toContain('incertain')
    expect(autre('mentionné au a de', ['a) Règles.', '1° Un.', '2° Deux.', 'b) Autres.'])).toContain(
      'incertain',
    )
    expect(
      autre('mentionné au deuxième alinéa de', [
        "Il est fixé selon l'art.",
        'premier du code.',
        'Un plafond.',
      ]),
    ).toContain('incertain')
    expect(
      autre('mentionné au 2° de', ['1° Un ;', '2° (Dispositions codifiées sous les articles 81 et 82) ;']),
    ).toBe('subdivision abrogée')
    expect(
      autre('mentionné au deuxième alinéa de', [
        'La disposition précisée (cf.)',
        'par le règlement.',
        'Un plafond.',
      ]),
    ).toContain('incertain')
    expect(autre('mentionné au deuxième alinéa de', ['Il fixe « un taux. »', 'Un plafond.'])).toBe(
      'Un plafond.',
    )
    expect(autre('mentionné au a de', ['a) 1° Un.', '2° Deux.', 'b) Autres.'])).toContain('incertain')
    expect(autre('mentionné au 2° de', ['1° Un ;', "2° (Codifié sous l'article 81)."])).toBe(
      'subdivision abrogée',
    )
    // Troisième revue : L422-4 (« 1°) » puis « 1° bis) ») et 50-0 (« 2. » qui suit un « 2° »).
    expect(autre('mentionné au 1° de', ['1°) Un avis ;', '1° bis) Un délai ;', '2°) Un taux.'])).toContain(
      'incertain',
    )
    expect(autre('mentionné au 1° de', ['1° Un avis ;', '1° bis Un délai ;'])).toContain('incertain')
    expect(
      autre('mentionné au 2° de', [
        '1. Le régime :',
        '1° Un seuil ;',
        '2° Un montant.',
        '2. Autre chose.',
        '4. Un délai.',
      ]),
    ).toContain('incertain')
    expect(
      autre('mentionné au I de', ['I. - Le taux :', 'A. - Un ;', 'B. - Deux.', 'II. - Autre.']),
    ).toContain('incertain')
    expect(autre('mentionné au deuxième alinéa de', ['Le taux.', 'A. - Le délai.'])).toContain('incertain')
    expect(autre('mentionné au 2° de', ['Le taux :', '1° Un ;', '2° Deux.'])).toBe('2° Deux.')
  })

  test('deux contraintes sur le même passage de LEGI sont refusées, quelle que soit l’écriture du renvoi', async () => {
    // Quatrième revue de #1214 : code implicite ou nommé, passage contenu dans un autre.
    const cible = epingler('L213-1', [
      'I. - Le montant est fixé par décret :',
      '1° Pour le montant initial ;',
      '2° Pour le montant final.',
      'II. - Le montant maximal est révisé.',
    ])
    const essai = async (a: string, b: string) => {
      const source = epingler('D213-1', [
        `Le montant ${a} est fixé à 20 euros.`,
        `Le montant maximal ${b} ne peut excéder 10 euros.`,
      ])
      const r = await certifier(source, vers(cible), outils)
      return r.ok ? 'certifié' : r.motif
    }
    expect(
      await essai(
        "mentionné au I de l'article L. 213-1",
        "mentionné au I de l'article L. 213-1 du code de la consommation",
      ),
    ).toBe('contraintes_multiples')
    expect(
      await essai("mentionné au 1° du I de l'article L. 213-1", "mentionné au I de l'article L. 213-1"),
    ).toBe('contraintes_multiples')
    expect(
      await essai(
        "mentionné au I de l'article L. 213-1",
        "mentionné à l'article L. 213-1 du code de la consommation",
      ),
    ).toBe('contraintes_multiples')
    expect(await essai("mentionné au I de l'article L. 213-1", "mentionné au II de l'article L. 213-1")).toBe(
      'certifié',
    )
  })

  test('le littéral Catala relu redonne la constante', () => {
    for (const t of ['120 euros', '1 000,50 euros', '0,016 %', '20 %', 'vingt et un jours', '12,5 %']) {
      const m = lireMesure(t, 0)
      expect([t, m && imprimee(m)]).toEqual([t, true])
    }
  })

  test('un texte retouché ne passe pas, une proposition d’agent reste une hypothèse', async () => {
    await expect(
      certifier(
        { ...article, alineas: [article.alineas[0]?.replace('120', '130') ?? ''] },
        vers(loi),
        outils,
      ),
    ).rejects.toThrow('empreinte')
    // Deux alinéas regroupés : même empreinte, autre rang.
    const groupe = { ...loi, alineas: [loi.alineas.slice(0, 2).join('\n'), loi.alineas[2] ?? ''] }
    await expect(certifier(article, vers(groupe), outils)).rejects.toThrow('empreinte')
    const lu = reconnaitre(article.alineas[0] ?? '')
    if (!lu.ok) throw new Error(lu.detail)
    const r = await certifier(article, vers(loi), outils, {
      ...lu.representation,
      // Une proposition ne peut pas se faire passer pour la grammaire.
      origine: lu.representation.origine,
    })
    const vide = await certifier(article, vers(loi), outils, {
      origine: lu.representation.origine,
      primitives: [],
    })
    expect(vide.ok).toBe(false)
    expect(r.ok && r.certificat.statut).toBe('hypothèse')
  })
})
