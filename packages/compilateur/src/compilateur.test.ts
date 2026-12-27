import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256Hex } from '@bugdeloi/core/legi'
import { groupeNominal, groupeVerbal, phrase } from './acte.ts'
import { programme } from './catala.ts'
import { dependants, rejeter, transposer } from './chaine.ts'
import { PROPOSER } from './consignes.ts'
import {
  type Citation,
  type Fait,
  lireProposition,
  type Proposition,
  type Regle,
  VERSION,
} from './contrat.ts'
import { controler as controlerRegles } from './controle.ts'
import { confronter as confronterEssais, type Essai, lireEssais } from './essais.ts'
import { juger } from './etats.ts'
import { analyser, appliquer, decaler, lireDonnee, monde, situations } from './logique.ts'
import { verifierLot } from './lot.ts'
import { empreinte } from './magasin.ts'
import { lireConstante, memeCode, noteALire, ouvertures, type Source, segmenter } from './source.ts'

const source = (html: string, plus: Partial<Source> = {}): Source => ({
  legiarti: 'LEGIARTI000000000001',
  num: 'T1',
  code: 'LEGITEXT000000000001',
  date_debut: '2020-01-01',
  date_fin: null,
  html,
  sha256: sha256Hex(html),
  note: false,
  renvois: [],
  ...plus,
})
const TEXTE =
  "L'employeur verse une prime de 100 euros au salarié lorsque la formation a une durée de 200 heures au moins, sauf en cas de faute grave."
const fait = (id: string, t: string, nature: Fait['nature'], unite?: string): Fait => ({
  id,
  cite: { s: 'A1', t },
  nature,
  ...(unite ? { unite } : {}),
})
const prime: Regle = {
  cle: 'prime',
  genre: 'valeur',
  effet: { s: 'A1', t: 'verse une prime de 100 euros au salarié' },
  destinataire: { s: 'A1', t: "L'employeur" },
  si: { cmp: '>=', a: { fait: 'duree' }, b: { mesure: { s: 'A1', t: '200 heures' } } },
  sauf: [{ cite: { s: 'A1', t: 'faute grave' }, si: { vrai: 'faute' } }],
  calcul: { mesure: { s: 'A1', t: '100 euros' } },
  incertitudes: [],
}
const base: Proposition = {
  segments: [{ s: 'A1', statut: 'regle', motif: '' }],
  faits: [
    fait('duree', 'la formation a une durée', 'nombre', 'heures'),
    fait('faute', 'faute grave', 'oui_non'),
  ],
  regles: [prime],
}
const essai = (
  duree: string | null,
  faute: boolean | null,
  attendu: Essai['attendu'],
  resultat: string | null = null,
): Essai => ({
  effet: { s: 'A1', t: 'prime de 100 euros' },
  situation: [
    { cite: { s: 'A1', t: 'la formation a une durée de 200 heures' }, valeur: duree },
    { cite: { s: 'A1', t: 'en cas de faute grave' }, valeur: faute },
  ],
  attendu,
  resultat,
  genre: 'valeur',
  borne: 'exacte',
  personne: { s: 'A1', t: "L'employeur" },
  pourquoi: '',
})
/** Ces tests décrivent l'effet d'un trait. Verbe, objet et reste s'en déduisent, comme un auteur les donnerait. */
const acter = (r: Regle): Regle => {
  if (r.genre === 'valeur' || r.acte !== undefined) return r
  const t = r.effet.t
  const v =
    /(?:sont réputés|est assimilé|(?:est|sont|doit|doivent|peut|peuvent)\s+\p{L}+|verse|perçoit|interdit|sanctionner|suspendre|agir)/u.exec(
      t,
    )
  if (!v) return r
  const cite = (x: string) => ({ ...r.effet, t: x.trim() })
  const [avant, apres] = [t.slice(0, v.index).trim(), t.slice(v.index + v[0].length).trim()]
  const dit =
    r.destinataire && apres.includes(r.destinataire.t)
      ? apres.slice(apres.indexOf(r.destinataire.t) + r.destinataire.t.length).trim()
      : apres
  const sujet = avant && avant !== r.destinataire?.t && v[0] !== 'verse' ? avant : null
  const objet = sujet ?? (dit || null)
  const acteur = !sujet && avant && avant !== r.destinataire?.t ? { acteur: cite(avant) } : {}
  return {
    ...r,
    acte: {
      verbe: cite(v[0]),
      objet: objet ? cite(objet) : null,
      ...acteur,
      ...(sujet && dit ? { maniere: cite(dit) } : {}),
    },
  }
}
const controler = (p: Proposition, s: Source, g: ReturnType<typeof segmenter>) =>
  controlerRegles({ ...p, regles: p.regles.map(acter) }, s, g)
/** Les anciens essais ne lisent pas l'acte : ils reçoivent celui de la règle dont ils citent l'effet. */
const confronter = (p: Proposition, l: Essai[], g: ReturnType<typeof segmenter>) => {
  const regles = p.regles.map(acter)
  const lus = l.map((e): Essai => {
    if (e.acte !== undefined) return e
    const r = regles.find((x) => x.effet.t.includes(e.effet.t) || e.effet.t.includes(x.effet.t))
    const a = r?.acte
    return a ? { ...e, acte: { verbe: a.verbe, objet: a.objet, beneficiaire: a.beneficiaire ?? null } } : e
  })
  return confronterEssais({ ...p, regles }, lus, g)
}
const src = source(TEXTE)
const seg = segmenter(src)
const codes = (p: Proposition, s = src) => controler(p, s, segmenter(s)).map((d) => d.code)
const etatDe = async (p: Proposition, essais: Essai[], t: Source) => {
  const g = segmenter(t)
  return juger(p.regles[0] as Regle, {
    proposition: p,
    diagnostics: controler(p, t, g),
    analyse: await analyser(p),
    resultats: confronter(p, essais, g),
    catala: new Set(p.regles.map((r) => r.cle)),
    rejete: rejeter(p, essais, g, []),
  }).etat
}
const etat = async (p: Proposition, essais: Essai[]) =>
  juger(p.regles[0] as Regle, {
    proposition: p,
    diagnostics: controler(p, src, seg),
    analyse: await analyser(p),
    resultats: confronter(p, essais, seg),
    catala: new Set(p.regles.map((r) => r.cle)),
    rejete: rejeter(p, essais, seg, []),
  }).etat

describe('contrôles', () => {
  test('une proposition complète passe', () => expect(codes(base)).toEqual([]))
  test('un texte différent de son empreinte est refusé', () =>
    expect(() => segmenter({ ...src, html: `${TEXTE} ajout` })).toThrow('empreinte'))
  test('une citation inventée est refusée', () =>
    expect(
      codes({ ...base, regles: [{ ...prime, effet: { s: 'A1', t: 'verse une indemnité' } }] }),
    ).toContain('CITATION'))
  test('un seuil caché dans un oui ou non est relevé', () => {
    const p = {
      ...base,
      faits: [
        fait('duree', 'durée de 200 heures au moins', 'oui_non'),
        fait('faute', 'faute grave', 'oui_non'),
      ],
      regles: [{ ...prime, si: { vrai: 'duree' } }],
    }
    expect(codes(p as Proposition)).toContain('CONSTANTE_OUBLIEE')
  })
  test('une exception oubliée est relevée', () =>
    expect(codes({ ...base, regles: [{ ...prime, sauf: [] }] })).toContain('CONDITION_OUBLIEE'))
  test('un segment sans lecture reste visible', () =>
    expect(codes({ segments: [], faits: [], regles: [] })).toEqual(['NON_LU']))
  test('une règle classée sans effet est signalée', () =>
    expect(
      codes({ segments: [{ s: 'A1', statut: 'sans_effet', motif: '' }], faits: [], regles: [] }),
    ).toEqual(['EXCLUSION']))
  test('des heures ne se comparent pas à des jours', () =>
    expect(
      codes({ ...base, faits: [fait('duree', 'durée', 'nombre', 'jours'), base.faits[1] as Fait] }),
    ).toContain('TYPE'))
  test('un renvoi non résolu est relevé', () =>
    expect(codes(base, source(TEXTE, { renvois: [{ segment: 'A1', texte: 'L. 1', cibles: [] }] }))).toContain(
      'RENVOI',
    ))
  test('« cinq jours ouvrables » ne devient pas « cinq jours »', () => {
    const p = (t: string): string[] =>
      codes(
        {
          segments: [{ s: 'A1', statut: 'regle', motif: '' }],
          faits: [],
          regles: [
            {
              ...prime,
              effet: { s: 'A1', t: t.slice(0, -1) },
              destinataire: null,
              si: null,
              sauf: [],
              calcul: { mesure: { s: 'A1', t: 'cinq jours' } },
            },
          ],
        },
        source(t),
      )
    expect(p("La convocation est faite cinq jours ouvrables à l'avance.")).toEqual(['UNITE'])
    expect(p("La convocation est faite cinq jours à l'avance.")).toEqual([])
    expect(p("La convocation est faite cinq jours au moins à l'avance.")).toEqual(['BORNE'])
  })
  test('une faculté n’est pas un fait, et « après » ne se perd pas', () => {
    const p = (t: string, effet: string, f: string | null) =>
      codes(
        {
          segments: [{ s: 'A1', statut: 'regle', motif: '' }],
          faits: f ? [fait('x', f, 'oui_non')] : [],
          regles: [
            {
              ...prime,
              genre: 'statut',
              effet: { s: 'A1', t: effet },
              destinataire: null,
              si: f ? { vrai: 'x' } : null,
              sauf: [],
              calcul: null,
            },
          ],
        },
        source(t),
      )
    expect(
      p(
        'Le règlement peut prévoir que les absents sont réputés présents.',
        'les absents sont réputés présents',
        'Le règlement peut prévoir',
      ),
    ).toEqual(['FACULTE', 'NON_CALCULE'])
    expect(
      p(
        "Pour l'application du présent titre, le débiteur est assimilé à un employeur.",
        'le débiteur est assimilé à un employeur',
        null,
      ),
    ).toEqual(['NON_CALCULE', 'NON_CALCULE', 'NUANCE_OUBLIEE'])
    expect(p('Les statuts sont modifiés après agrément.', 'Les statuts sont modifiés', null)).toEqual([
      'NON_CALCULE',
      'NUANCE_OUBLIEE',
      'MOT_OUBLIE',
    ])
    expect(
      p('Les statuts sont modifiés après agrément.', 'Les statuts sont modifiés après agrément', null),
    ).toEqual(['NON_CALCULE'])
  })
  test('une note de LEGI non lue bloque', () =>
    expect(codes(base, source(TEXTE, { note: true }))).toEqual(['RENVOI']))
  test('seule une note vide, ou qui redit la date d’effet, est sans conséquence', () => {
    const n = (t: string) => noteALire(t, '2023-01-01')
    const tete = "Conformément à l'article 48 du décret n° 2021-300 du 18 mars 2021, ces dispositions"
    expect([n(' <p><br/></p> '), n(`${tete} entrent en vigueur le 1er janvier 2023.`)]).toEqual([
      false,
      false,
    ])
    for (const t of [
      `${tete} entrent en vigueur le 1er janvier 2024.`,
      `${tete} s'appliquent aux contrats conclus à compter du 1er janvier 2023.`,
      `${tete} entrent en vigueur le 1er janvier 2023 à Mayotte.`,
      `${tete} entrent en vigueur le 1er janvier 2023. Les contrats en cours restent régis par l'ancien texte.`,
      `${tete} entrent en vigueur au plus tard le 1er janvier 2023.`,
    ])
      expect(n(t)).toBe(true)
  })
  test('« du même code » reprend le seul code nommé avant, sinon rien', () => {
    expect(memeCode('au I de l’article L. 1 du code du travail et à l’article L. 2 du même code.')).toContain(
      'L. 2 du code du travail.',
    )
    const deux =
      'l’article L. 1 du code du travail, l’article L. 3 du code civil et l’article L. 2 du même code.'
    expect(memeCode(deux)).toBe(deux)
    expect(memeCode('l’article L. 2 du même code.')).toBe('l’article L. 2 du même code.')
  })
  test('un champ inconnu est refusé', () =>
    expect(lireProposition({ ...base, statut: 'certifié' }).ok).toBe(false))
})

describe('sens', () => {
  const dire = (duree: string | null, faute: boolean | null) =>
    appliquer(prime, monde(base.faits, { duree, faute })).issue
  test('la borne est incluse, l’exception écarte, une donnée manquante n’est jamais « non »', () => {
    expect([dire('199', false), dire('200', false), dire('200', true)]).toEqual([
      'non_applicable',
      'applicable',
      'non_applicable',
    ])
    expect([dire(null, false), dire(null, true), dire('100', null)]).toEqual([
      'indeterminee',
      'non_applicable',
      'non_applicable',
    ])
  })
  test('constantes et fins de mois', () => {
    expect(lireConstante('dix-huit mois')).toEqual({ unite: 'mois', n: 18n, d: 1n })
    expect(lireConstante('trois semaines')).toEqual({ unite: 'jour', n: 21n, d: 1n })
    expect(lireConstante('200 heures au minimum')).toBeNull()
    expect(lireConstante("500 millions d'euros")?.n).toBe(50_000_000_000n)
    expect(lireConstante('1er janvier 2019')?.unite).toBe('date')
    const j = (s: string) => Date.parse(s) / 86_400_000
    expect(decaler(j('2025-01-31'), 1)).toBe(j('2025-02-28'))
  })
  test('le solveur trouve une règle morte et une condition sans effet', async () => {
    const f = { vrai: 'faute' }
    const a = await analyser({
      ...base,
      regles: [
        { ...prime, cle: 'morte', si: { et: [f, { non: f }] }, sauf: [] },
        { ...prime, cle: 'libre', si: { ou: [f, { non: f }] }, sauf: [] },
      ],
    })
    expect([a.mortes, a.sans_frein]).toEqual([['morte'], ['libre']])
  })
  test('deux valeurs pour la même grandeur : conflit et cas oublié, avec témoins rejoués', async () => {
    const autre: Regle = {
      ...prime,
      cle: 'autre',
      calcul: { mesure: { s: 'A1', t: '200 heures' } },
      si: { cmp: '>', a: { fait: 'duree' }, b: { mesure: { s: 'A1', t: '200 heures' } } },
    }
    const a = await analyser({
      ...base,
      regles: [
        { ...prime, calcul: { mesure: { s: 'A1', t: '100 euros' } } },
        {
          ...autre,
          calcul: {
            plus: [{ mesure: { s: 'A1', t: '100 euros' } }, { mesure: { s: 'A1', t: '100 euros' } }],
          },
        },
      ],
    })
    expect(a.anomalies.map((x) => x.type)).toEqual(['CONFLIT', 'VIDE'])
  })
  test('deux amendes d’alinéas différents ne sont pas une contradiction', async () => {
    const amende = (s: string, t: string): Regle => ({
      ...prime,
      cle: `r_${s.toLowerCase()}`,
      effet: { s, t: 'une amende' },
      si: null,
      sauf: [],
      calcul: { mesure: { s, t } },
    })
    const p = { ...base, regles: [amende('A1', '100 euros'), amende('A2', '200 euros')] }
    expect((await analyser(p)).anomalies).toEqual([])
  })
  test('les essais engendrés touchent le seuil, l’avant et l’après, et chaque inconnue', async () => {
    const t = (await analyser(base)).temoins.get('prime')
    const l = situations(
      prime,
      base.faits,
      [t?.oui, t?.non].filter((x) => x !== undefined),
    )
    expect(new Set(l.map((d) => d.duree))).toEqual(new Set([...l.map((d) => d.duree)]))
    for (const v of ['199', '200', '201', null]) expect(l.some((d) => d.duree === v)).toBe(true)
  })
  test('même représentation, même programme', () => {
    const cas = new Map([['prime', [{ duree: '200', faute: false }]]])
    expect(programme(src, [prime], base.faits, cas)).toBe(
      programme(src, [structuredClone(prime)], base.faits, cas),
    )
  })
})

describe('essais à l’aveugle et états', () => {
  const verdicts = (p: Proposition, l: Essai[]) => confronter(p, l, seg).map((r) => r.verdict)
  test('deux lectures qui concordent', () =>
    expect(
      verdicts(base, [
        essai('200', false, 'applicable', '100 €'),
        essai('199', false, 'non_applicable'),
        essai('300', true, 'non_applicable'),
      ]),
    ).toEqual(['accord', 'accord', 'accord']))
  test('une borne exclue à tort est contredite', () => {
    const p = { ...base, regles: [{ ...prime, si: { ...(prime.si as object), cmp: '>' } as Regle['si'] }] }
    expect(verdicts(p, [essai('200', false, 'applicable')])).toEqual(['contraire'])
  })
  test('une exception oubliée est une condition absente', () =>
    expect(
      verdicts({ ...base, faits: [base.faits[0] as Fait], regles: [{ ...prime, sauf: [] }] }, [
        essai('300', true, 'non_applicable'),
      ]),
    ).toEqual(['condition_absente']))
  test('un montant différent est contredit', () =>
    expect(verdicts(base, [essai('200', false, 'applicable', '150')])).toEqual(['contraire']))
  test('une donnée que l’essai tait ne vaut ni accord ni désaccord', () =>
    expect(verdicts(base, [essai('200', null, 'applicable')])).toEqual(['non_concluant']))
  test('nier la personne visée ne révèle pas une condition oubliée', () => {
    const p = { ...base, regles: [{ ...prime, destinataire: { s: 'A1', t: "L'employeur" } }] }
    const e = essai('300', false, 'non_applicable')
    expect(
      verdicts(p, [
        { ...e, situation: [...e.situation, { cite: { s: 'A1', t: "L'employeur" }, valeur: false }] },
      ]),
    ).toEqual(['non_concluant'])
  })
  test('une condition cachée dans l’effet d’une règle « sans condition » est relevée', () => {
    const s = source("L'aide est versée après avis du préfet.")
    const g = segmenter(s)
    const p: Proposition = {
      segments: [{ s: 'A1', statut: 'regle', motif: '' }],
      faits: [],
      regles: [
        {
          ...prime,
          genre: 'droit',
          effet: { s: 'A1', t: "L'aide est versée après avis du préfet" },
          si: null,
          sauf: [],
          calcul: null,
        },
      ],
    }
    const e: Essai = {
      effet: { s: 'A1', t: "L'aide est versée" },
      situation: [{ cite: { s: 'A1', t: 'avis du préfet' }, valeur: false }],
      attendu: 'non_applicable',
      resultat: null,
      pourquoi: '',
    }
    expect(confronter(p, [e], g).map((r) => r.verdict)).toEqual(['condition_absente'])
  })
  test('« sous les réserves prévues » ouvre une condition', () =>
    expect(
      codes(
        {
          segments: [{ s: 'A1', statut: 'regle', motif: '' }],
          faits: [],
          regles: [
            {
              ...prime,
              genre: 'droit',
              effet: { s: 'A1', t: "L'aide est due" },
              si: null,
              sauf: [],
              calcul: null,
            },
          ],
        },
        source("L'aide est due sous les réserves prévues ci-après."),
      ),
    ).toContain('CONDITION_OUBLIEE'))
  test('deux passages pour un seul fait se combinent', () => {
    const f = { ...base, faits: [base.faits[0] as Fait, fait('faute', 'cas de faute grave', 'oui_non')] }
    const e = essai('300', null, 'applicable')
    const deux = (a: boolean, b: boolean) => [
      {
        ...e,
        situation: [
          e.situation[0] as (typeof e.situation)[0],
          { cite: { s: 'A1', t: 'faute' }, valeur: a },
          { cite: { s: 'A1', t: 'grave' }, valeur: b },
        ],
      },
    ]
    expect(verdicts(f, deux(true, false))).toEqual(['accord'])
    expect(verdicts(f, deux(true, true))).toEqual(['contraire'])
  })
  test('« 2 » se lit dans l’unité du texte', () => {
    const s = source('Les pièces sont conservées pendant deux ans.')
    const g = segmenter(s)
    const p: Proposition = {
      segments: [{ s: 'A1', statut: 'regle', motif: '' }],
      faits: [],
      regles: [
        {
          ...prime,
          effet: { s: 'A1', t: 'conservées' },
          si: null,
          sauf: [],
          calcul: { mesure: { s: 'A1', t: 'deux ans' } },
        },
      ],
    }
    const e = (resultat: string): Essai => ({
      effet: { s: 'A1', t: 'conservées' },
      situation: [],
      attendu: 'applicable',
      resultat,
      pourquoi: '',
    })
    expect(confronter(p, [e('2'), e('24 mois'), e('3')], g).map((r) => r.verdict)).toEqual([
      'accord',
      'accord',
      'contraire',
    ])
  })
  test('« n’a pas » et « a » ne se confondent pas', () => {
    const e = {
      ...essai('200', false, 'applicable'),
      situation: [{ cite: { s: 'A1', t: 'sauf en cas de faute grave' }, valeur: false }],
    }
    expect(verdicts(base, [e])).toEqual(['non_concluant'])
  })
  test('admise seulement si chaque élément est mis en jeu', async () => {
    expect(await etat(base, [])).toBe('a_eprouver')
    expect(await etat(base, [essai('200', false, 'applicable')])).toBe('a_eprouver')
    const paire = [essai('200', false, 'applicable', '100'), essai('199', false, 'non_applicable')]
    // Rien n'a encore montré que la faute grave écarte la prime.
    expect(await etat(base, paire)).toBe('a_eprouver')
    const complet = [...paire, essai('200', true, 'non_applicable')]
    expect(await etat(base, complet)).toBe('admise')
    // Sans la valeur exacte du seuil, « au moins » et « plus de » se confondent.
    expect(
      await etat(base, [
        essai('300', false, 'applicable'),
        ...complet.slice(1).map((e, i) => (i ? essai('300', true, 'non_applicable') : e)),
      ]),
    ).toBe('a_eprouver')
    expect(await etat(base, [...complet, essai('199', false, 'applicable')])).toBe('contestee')
  })
  test('un mot de la proposition que personne ne cite est relevé', () => {
    const p = (effet: string): Proposition => ({
      ...base,
      faits: [],
      regles: [
        {
          ...prime,
          genre: 'statut',
          effet: { s: 'A1', t: effet },
          destinataire: null,
          si: null,
          sauf: [],
          calcul: null,
        },
      ],
    })
    const t = source('Les décisions de refus sont transmises au préfet, avec leurs motifs.')
    expect(codes(p('sont transmises au préfet'), t)).toEqual(['NON_CALCULE', 'MOT_OUBLIE'])
    // « Avec leurs motifs » suit une virgule : personne ne le reprend, et la réponse l'ignore.
    expect(codes(p('Les décisions de refus sont transmises au préfet'), t)).toEqual(['NON_CALCULE'])
  })
  test('toute réserve laisse la règle réservée', () => {
    for (const x of [
      "prévues à l'article 3",
      'de la loi applicable',
      'des directives européennes',
      "d'un vote",
    ])
      expect(codes(base, source(TEXTE.replace("L'employeur", `Sous réserve ${x}, l'employeur`)))).toContain(
        'RENVOI',
      )
  })
  // Relecture openai du 26/12/2026, SHA 8dae30620 : ces six règles fausses étaient admises.
  describe('un essai plus précis que la règle ne la confirme pas', () => {
    const c = (t: string, n?: number) => ({ s: 'A1', t, ...(n ? { n } : {}) })
    const admise = async (
      texte: string,
      regle: Partial<Regle>,
      lu: Partial<Essai>,
      faits: [string, string][] = [],
    ) => {
      const t = source(texte)
      const g = segmenter(t)
      const r: Regle = {
        ...prime,
        cle: 'r',
        genre: 'obligation',
        si: faits[0] ? { vrai: 'f' } : null,
        sauf: [],
        calcul: null,
        ...regle,
      }
      const p: Proposition = {
        ...base,
        faits: faits.map(([x]) => fait('f', x, 'oui_non')),
        regles: [r],
      }
      const e: Essai = {
        ...essai(null, null, 'applicable'),
        genre: 'obligation',
        borne: null,
        situation: [],
        ...lu,
      }
      const lire = faits[0]?.[1]
      const l = lire
        ? [true, false].map(
            (valeur): Essai => ({
              ...e,
              attendu: valeur ? 'applicable' : 'non_applicable',
              situation: [{ cite: c(lire), valeur }],
            }),
          )
        : [e]
      return juger(r, {
        proposition: p,
        diagnostics: controler(p, t, g),
        analyse: await analyser(p),
        resultats: confronter(p, l, g),
        catala: new Set(['r']),
        rejete: rejeter(p, l, g, []),
      }).etat
    }
    const maire = { destinataire: c('maire') }
    const agir = { effet: c('doit agir'), personne: c('Le maire') }
    test('la règle juste reste admise', async () => {
      expect(await admise('Le maire doit agir.', { ...maire, effet: c('agir') }, agir)).toBe('admise')
      expect(
        await admise('Le maire doit agir en cas de crue.', { ...maire, effet: c('doit agir') }, agir, [
          ['crue', 'en cas de crue'],
        ]),
      ).toBe('admise')
    })
    test('objet de l’effet', async () =>
      expect(
        await admise(
          'Le maire doit demander au préfet de suspendre le permis.',
          { ...maire, effet: c('suspendre le permis') },
          { personne: c('Le maire'), effet: c('doit demander au préfet de suspendre le permis') },
        ),
      ).not.toBe('admise'))
    test('objet d’un plafond', async () =>
      expect(
        await admise(
          'Le remboursement de la prime est limité à 100 euros.',
          { genre: 'valeur', effet: c('prime'), calcul: { mesure: c('100 euros') }, borne: 'maximum' },
          { genre: 'valeur', effet: c('remboursement de la prime'), resultat: '100 euros', borne: 'maximum' },
        ),
      ).not.toBe('admise'))
    test('« défaut » et « sans défaut »', async () =>
      expect(
        await admise(
          'Le maire doit agir si le dossier est sans défaut.',
          { ...maire, effet: c('doit agir') },
          agir,
          [['défaut', 'sans défaut']],
        ),
      ).not.toBe('admise'))
    test('complément nommé ailleurs dans la phrase', async () =>
      expect(
        await admise(
          'Le tuteur doit agir en cas de faute du tuteur.',
          { destinataire: c('tuteur', 1), effet: c('doit agir') },
          { ...agir, personne: c('Le tuteur') },
          [['faute', 'faute du tuteur']],
        ),
      ).not.toBe('admise'))
    test('personne dont le nom se répète', async () =>
      expect(
        await admise(
          'Le représentant du représentant légal doit agir.',
          { destinataire: c('représentant légal'), effet: c('doit agir') },
          { ...agir, personne: c('Le représentant du représentant légal') },
        ),
      ).not.toBe('admise'))
    // Relecture openai de 9eb1ee438.
    for (const [suite, reduit, lu] of [
      ['si le témoin est présent', 'le témoin', 'le témoin est présent'],
      ['en cas de violation du présent code', 'violation', 'violation du présent code'],
      ['si la crue est grave', 'crue', 'la crue est grave'],
      ['si le vote a lieu avant la séance', 'le vote a lieu', 'le vote a lieu avant la séance'],
      ['si le vote a lieu après la séance', 'le vote a lieu', 'le vote a lieu après la séance'],
    ] as const)
      test(`« ${lu} » ne se réduit pas à « ${reduit} »`, async () => {
        const texte = `Le maire doit agir ${suite}.`
        for (const effet of ['doit agir', `doit agir ${suite}`])
          expect(await admise(texte, { ...maire, effet: c(effet) }, agir, [[reduit, lu]])).not.toBe('admise')
        expect(await admise(texte, { ...maire, effet: c('doit agir') }, agir, [[lu, lu]])).toBe('admise')
      })
    // Relecture openai de 722ea6e99.
    test('un effet qui contient la condition est refusé, un mot composé et « doit » comptent', async () => {
      for (const [suite, reduit, lu] of [
        ['si le demandeur est vice-président', 'président', 'le demandeur est vice-président'],
        ['si le juge doit statuer', 'statuer', 'le juge doit statuer'],
      ] as const)
        for (const effet of ['doit agir', `doit agir ${suite}`])
          expect(
            await admise(`Le maire doit agir ${suite}.`, { ...maire, effet: c(effet) }, agir, [[reduit, lu]]),
          ).not.toBe('admise')
      const texte = 'Le maire doit agir si la crue est grave et le danger est imminent.'
      for (const effet of ['doit agir', texte.slice(9, -1)]) {
        const p: Proposition = {
          ...base,
          faits: [fait('f', 'la crue est grave', 'oui_non')],
          regles: [
            {
              ...prime,
              ...maire,
              genre: 'obligation',
              effet: c(effet),
              si: { vrai: 'f' },
              sauf: [],
              calcul: null,
            },
          ],
        }
        expect(codes(p, source(texte))).toContain(effet === 'doit agir' ? 'CONDITION_OUBLIEE' : 'EFFET_LARGE')
      }
    })
    // Relecture openai de 510abde4e.
    for (const x of [
      ' qui en fait la demande',
      ' ayant accompli le stage',
      ' dont le contrat est suspendu',
      ' licencié',
      ', titulaire du permis,',
    ])
      test(`« salarié${x} » dans l'effet : la restriction est une condition`, () => {
        const texte = `L'employeur doit verser une prime au salarié${x} si la convention le prévoit.`
        const F = 'la convention le prévoit'
        const X = x.replace(/^[ ,]+|,$/g, '')
        const employeur = c("L'employeur")
        const p: Proposition = {
          ...base,
          faits: [fait('f', F, 'oui_non')],
          regles: [
            {
              ...prime,
              genre: 'obligation',
              destinataire: employeur,
              effet: c(`doit verser une prime au salarié${x.replace(/,$/, '')}`),
              si: { vrai: 'f' },
              sauf: [],
              calcul: null,
            },
          ],
        }
        const l = (
          [
            [true, true],
            [false, true],
            [true, false],
          ] as const
        ).map(
          ([f, y]): Essai => ({
            ...essai(null, null, f && y ? 'applicable' : 'non_applicable'),
            effet: c('doit verser une prime'),
            genre: 'obligation',
            borne: null,
            personne: employeur,
            situation: [
              { cite: c(F), valeur: f },
              { cite: c(X), valeur: y },
            ],
          }),
        )
        const g = segmenter(source(texte))
        const r = confronter(p, l, g)
        expect(r.map((y) => y.verdict)).toEqual(['accord', 'accord', 'condition_absente'])
        expect(r[0]?.ignores).toContain(X)
      })
    // Relecture openai de 2d620f768.
    test('un essai qui nie une partie de son propre effet empêche l’admission', async () => {
      const texte =
        "L'employeur doit verser une prime au salarié ayant accompli le stage si la convention le prévoit."
      const effet = c('doit verser une prime au salarié ayant accompli le stage')
      const [F, X, employeur] = ['la convention le prévoit', 'ayant accompli le stage', c("L'employeur")]
      const r: Regle = {
        ...prime,
        genre: 'obligation',
        destinataire: employeur,
        effet,
        si: { vrai: 'f' },
        sauf: [],
        calcul: null,
      }
      const p: Proposition = { ...base, faits: [fait('f', F, 'oui_non')], regles: [r] }
      const cas = (f: boolean, y: boolean): Essai => ({
        ...essai(null, null, f && y ? 'applicable' : 'non_applicable'),
        effet,
        genre: 'obligation',
        borne: null,
        personne: employeur,
        situation: [
          { cite: c(F), valeur: f },
          { cite: c(X), valeur: y },
        ],
      })
      expect(await etatDe(p, [cas(true, true), cas(false, true), cas(true, false)], source(texte))).toBe(
        'a_eprouver',
      )
    })
    test('une formule contredite empêche l’admission, même citée comme un autre effet', async () => {
      const texte = source('Le solde est égal au montant dû diminué du montant versé.')
      const p = (x: string, y: string): Proposition => ({
        ...base,
        faits: [fait('a', 'montant dû', 'montant'), fait('b', 'montant versé', 'montant')],
        regles: [
          {
            ...prime,
            effet: c('Le solde'),
            destinataire: null,
            si: null,
            sauf: [],
            calcul: { moins: [{ fait: x }, { fait: y }] },
          },
        ],
      })
      const cas = (effet: string, a: string, b: string, resultat: string): Essai => ({
        ...essai(null, null, 'applicable', resultat),
        effet: c(effet),
        personne: null,
        situation: [
          { cite: c('montant dû'), valeur: a },
          { cite: c('montant versé'), valeur: b },
        ],
      })
      const formule = 'est égal au montant dû diminué du montant versé'
      const l = [cas('Le solde', '100', '100', '0'), cas(formule, '100', '20', '80')]
      expect(await etatDe(p('b', 'a'), l, texte)).toBe('a_eprouver')
      expect(await etatDe(p('a', 'b'), [cas('Le solde', '100', '20', '80')], texte)).toBe('admise')
      // Relecture openai de 27b1b0e22 : autres écritures du même montant, et valeur illisible.
      const zero = cas('Le solde', '100', '100', '0')
      for (const x of ['80 EUR', '+80', '80 €', '80 euros']) {
        expect(await etatDe(p('b', 'a'), [zero, cas('Le solde', '100', '20', x)], texte)).toBe('contestee')
        expect(await etatDe(p('a', 'b'), [cas('Le solde', '100', '20', x)], texte)).toBe('admise')
      }
      const illisible = [zero, cas('Le solde', '100', '20', 'quatre-vingts euros')]
      expect(await etatDe(p('b', 'a'), illisible, texte)).toBe('a_eprouver')
      const deux = source(
        'Le solde, dénommé créance résiduelle, est égal au montant dû diminué du montant versé.',
      )
      const autreNom = [zero, cas('créance résiduelle', '100', '20', '80')]
      expect(await etatDe(p('b', 'a'), autreNom, deux)).not.toBe('admise')
    })
    // Relecture openai de e2d88bca4.
    test('le même événement cité ailleurs ne cache pas une contradiction', async () => {
      const t = source(
        'En cas de résiliation du contrat, le solde de résiliation est égal au montant dû diminué du montant versé.',
      )
      const p = (x: string, y: string): Proposition => ({
        ...base,
        faits: [
          fait('a', 'montant dû', 'montant'),
          fait('b', 'montant versé', 'montant'),
          fait('f', 'résiliation du contrat', 'oui_non'),
        ],
        regles: [
          {
            ...prime,
            effet: c('le solde de résiliation'),
            destinataire: null,
            si: { vrai: 'f' },
            sauf: [],
            calcul: { moins: [{ fait: x }, { fait: y }] },
          },
        ],
      })
      const cas = (cite: Essai['effet'], f: boolean, verse: string, resultat: string | null): Essai => ({
        ...essai(null, null, f ? 'applicable' : 'non_applicable', resultat),
        effet: c('le solde de résiliation'),
        personne: null,
        situation: [
          { cite, valeur: f },
          { cite: c('montant dû'), valeur: '100' },
          { cite: c('montant versé'), valeur: verse },
        ],
      })
      const un = c('résiliation du contrat')
      const l = [
        cas(un, true, '100', '0'),
        cas(un, false, '100', null),
        cas(c('résiliation', 2), true, '20', '80'),
      ]
      expect(await etatDe(p('b', 'a'), l, t)).toBe('a_eprouver')
      // La règle juste n'est pas mise en doute par la même citation : une lecture concilie l'essai et la règle.
      expect(await etatDe(p('a', 'b'), [...l, cas(un, true, '20', '80')], t)).toBe('admise')
      expect(confronter(p('a', 'b'), l, segmenter(t))[2]).toMatchObject({
        verdict: 'non_concluant',
        doute: [],
      })
      const mal = { ...cas(un, true, '20', '80'), situation: [{ cite: c('mots absents'), valeur: true }] }
      expect(confronter(p('a', 'b'), [mal], segmenter(t))[0]).toMatchObject({
        verdict: 'invalide',
        doute: ['prime'],
      })
    })
    // Relecture google de 972f0f1e9.
    test('deux montants ou deux dates ne s’échangent pas pour concilier un essai', async () => {
      const cas = [
        {
          t: "En cas de résiliation, le solde de résiliation est égal au montant dû diminué du montant versé ; ce montant dû et ce montant versé s'apprécient à la date d'effet.",
          effet: 'le solde de résiliation',
          nature: 'montant',
          f: 'résiliation',
          x: 'montant dû',
          y: 'montant versé',
          valeurs: ['100', '100', '20'],
          resultats: ['0', '80'],
        },
        {
          t: "En cas de retard, le nombre de jours de retard est égal à la date de paiement diminuée de la date d'échéance ; la date de paiement et la date d'échéance figurent sur la facture.",
          effet: 'le nombre de jours de retard',
          nature: 'date',
          f: 'retard',
          x: 'date de paiement',
          y: "date d'échéance",
          valeurs: ['2026-03-10', '2026-03-10', '2026-03-05'],
          resultats: ['0 jours', '5 jours'],
        },
      ] as const
      for (const k of cas) {
        const t = source(k.t)
        const p = (a: string, b: string): Proposition => ({
          ...base,
          faits: [
            { ...fait('a', k.x, k.nature), cite: c(k.x, 1) },
            { ...fait('b', k.y, k.nature), cite: c(k.y, 1) },
            { ...fait('f', k.f, 'oui_non'), cite: c(k.f, 1) },
          ],
          regles: [
            {
              ...prime,
              effet: c(k.effet),
              destinataire: null,
              si: { vrai: 'f' },
              sauf: [],
              calcul: { moins: [{ fait: a }, { fait: b }] },
            },
          ],
        })
        const e = (n: number, f: boolean, y: string, resultat: string | null): Essai => ({
          ...essai(null, null, f ? 'applicable' : 'non_applicable', resultat),
          effet: c(k.effet),
          personne: null,
          situation: [
            { cite: c(k.f, n), valeur: f },
            { cite: c(k.x, n), valeur: k.valeurs[0] },
            { cite: c(k.y, n), valeur: y },
          ],
        })
        const l = [
          e(1, true, k.valeurs[1], k.resultats[0]),
          e(1, false, k.valeurs[2], null),
          e(2, true, k.valeurs[2], k.resultats[1]),
        ]
        const g = segmenter(t)
        expect(confronter(p('b', 'a'), l, g)[2]?.doute).toEqual(['prime'])
        expect(confronter(p('a', 'b'), l, g)[2]?.doute).toEqual([])
        expect(await etatDe(p('b', 'a'), l, t)).not.toBe('admise')
      }
    })
    // Relecture google de 842740d47.
    test('seule la négation de la personne est tolérée, et une négation ne se concilie pas', () => {
      const t = source('Le salarié perçoit une indemnité de 100 euros en cas de licenciement.')
      const p: Proposition = {
        ...base,
        faits: [fait('f', 'licenciement', 'oui_non')],
        regles: [
          {
            ...prime,
            effet: c('perçoit une indemnité de 100 euros'),
            destinataire: c('Le salarié'),
            si: { vrai: 'f' },
            sauf: [],
          },
        ],
      }
      const doute = (valeur: Essai['situation'][number]['valeur']) =>
        confronter(
          p,
          [
            {
              ...essai(null, null, 'non_applicable'),
              effet: c('perçoit une indemnité'),
              personne: c('Le salarié'),
              situation: [
                { cite: c('licenciement'), valeur: true },
                { cite: c('Le salarié'), valeur },
              ],
            },
          ],
          segmenter(t),
        )[0]?.doute
      expect(doute(false)).toEqual([])
      for (const v of [true, null, '0', '100']) expect(doute(v)).toEqual(['prime'])
      const u = source(
        "En cas de retard, une pénalité de 100 euros est due ; en cas d'absence de retard, elle est écartée.",
      )
      const q: Proposition = {
        ...base,
        faits: [{ ...fait('f', 'retard', 'oui_non'), cite: c('retard', 1) }],
        regles: [
          {
            ...prime,
            effet: c('une pénalité de 100 euros est due'),
            destinataire: null,
            si: { non: { vrai: 'f' } },
            sauf: [],
          },
        ],
      }
      const e: Essai = {
        ...essai(null, null, 'non_applicable'),
        effet: c('une pénalité de 100 euros est due'),
        personne: null,
        situation: [{ cite: c('absence de retard'), valeur: true }],
      }
      expect(confronter(q, [e], segmenter(u))[0]?.doute).toEqual(['prime'])
    })
    // Issue #1458 (Dot, openai) : R182-2-9 du code de la sécurité sociale, version 20.
    describe('deux règles qui répondent au même effet répondent chacune pour elle', () => {
      const alineas = [
        "Le conseil d'administration de la caisse nationale de l'assurance maladie comporte trente-trois membres.",
        'Il est composé de quatre collèges.',
      ]
      const t = source(alineas.join('<br/>'), { sha256: sha256Hex(alineas.join(' ')) })
      const g = segmenter(t)
      const effet = (alineas[0] ?? '').slice(0, -1)
      const juste: Regle = {
        ...prime,
        cle: 'juste',
        effet: c(effet),
        destinataire: null,
        si: null,
        sauf: [],
        calcul: { mesure: c('trente-trois') },
        borne: 'exacte',
      }
      const fausse: Regle = {
        ...juste,
        cle: 'fausse',
        effet: c(effet.slice(3)),
        calcul: { mesure: { s: 'A2', t: 'quatre' } },
      }
      const lu = (x: Partial<Essai> = {}): Essai => ({
        ...essai(null, null, 'applicable', '33'),
        effet: c(effet),
        personne: null,
        situation: [],
        ...x,
      })
      const etats = async (regles: Regle[], essais: Essai[], faits: Fait[] = []) => {
        const p: Proposition = {
          segments: g.map((x) => ({ s: x.id, statut: 'regle' as const, motif: '' })),
          faits,
          regles,
        }
        const pieces = {
          proposition: p,
          diagnostics: [],
          analyse: await analyser(p),
          resultats: confronter(p, essais, g),
          catala: new Set(regles.map((r) => r.cle)),
          rejete: rejeter(p, essais, g, []),
        }
        return Object.fromEntries(regles.map((r) => [r.cle, juger(r, pieces).etat]))
      }
      test('l’essai qui dit 33 ne confirme pas la règle qui dit 4, dans les deux ordres', async () => {
        for (const l of [
          [juste, fausse],
          [fausse, juste],
        ]) {
          const p = { segments: [], faits: [], regles: l }
          const r = confronter(p, [lu()], g)
          expect(r.map((x) => [x.verdict, x.regles])).toEqual([
            ['accord', ['juste']],
            ['contraire', ['fausse']],
          ])
          expect((await etats(l, [lu()])).fausse).toBe('contestee')
        }
        // Seule, la règle juste reste admise.
        expect(await etats([juste], [lu()])).toEqual({ juste: 'admise' })
      })
      test('« Le conseil » et « conseil » : la contradiction se voit aussi sans essai', async () => {
        const a = await analyser({ segments: [], faits: [], regles: [juste, fausse] })
        expect(a.anomalies.map((x) => [x.type, x.regles])).toEqual([['CONFLIT', ['juste', 'fausse']]])
      })
      test('« son indemnité » et « leur indemnité » ne se contredisent pas', async () => {
        const regle = (cle: string, effet: string, mesure: string): Regle => ({
          ...juste,
          cle,
          effet: c(effet),
          calcul: { mesure: c(mesure) },
        })
        const regles = [regle('un', 'son indemnité', '10 euros'), regle('deux', 'leur indemnité', '20 euros')]
        expect((await analyser({ segments: [], faits: [], regles })).anomalies).toEqual([])
      })
      test('un essai n’établit rien pour la voisine qui ne s’applique pas dans ce cas', () => {
        const faits = [fait('f', 'caisse nationale', 'oui_non')]
        const si = (r: Regle, v: boolean): Regle => ({ ...r, si: v ? { vrai: 'f' } : { non: { vrai: 'f' } } })
        const p = { segments: [], faits, regles: [si(juste, true), si(fausse, false)] }
        const r = confronter(p, [lu({ situation: [{ cite: c('caisse nationale'), valeur: true }] })], g)
        expect(r.map((x) => [x.verdict, x.regles])).toEqual([['accord', ['juste']]])
      })
    })
    test('genre seulement voisin', async () => {
      expect(
        await admise('Le maire doit agir.', { ...maire, genre: 'statut', effet: c('doit agir') }, agir),
      ).not.toBe('admise')
      expect(await admise('Le maire doit agir.', { genre: 'droit', effet: c('doit agir') }, agir)).not.toBe(
        'admise',
      )
    })
  })
  // Relecture openai du 26/12/2026, SHA a742ef50f : la règle visait « l'employeur » et était admise.
  test('un complément que la règle a perdu empêche l’admission', async () => {
    const t = source(TEXTE.replace('faute grave', 'faute grave du tuteur'))
    const l = [
      essai('200', false, 'applicable', '100'),
      essai('199', false, 'non_applicable'),
      essai('200', true, 'non_applicable'),
    ].map((e) => ({
      ...e,
      situation: [
        e.situation[0] as Essai['situation'][number],
        { cite: { s: 'A1', t: 'faute grave du tuteur' }, valeur: e.situation[1]?.valeur ?? null },
      ],
    }))
    const x = confronter(base, l, segmenter(t))
    expect(x.map((y) => y.verdict)).toEqual(['accord', 'accord', 'accord'])
    expect(x.every((y) => y.ignores.includes('faute grave du tuteur'))).toBe(true)
  })
  test('des mots en commun ne font pas la même personne', () => {
    const verdict = (regle: string, lue: string, plus: Essai['situation'] = []) => {
      const c = (t: string) => ({ s: 'A1', t })
      const texte = source(
        "Il est interdit au représentant de l'employeur ou au salarié licencié de sanctionner le délégué.",
      )
      const r: Regle = {
        ...prime,
        genre: 'interdiction',
        effet: c('sanctionner'),
        calcul: null,
        si: null,
        sauf: [],
      }
      const p = { ...base, faits: [], regles: [{ ...r, destinataire: c(regle) }] }
      const e: Essai = {
        ...essai(null, null, 'applicable'),
        effet: c('sanctionner'),
        genre: 'interdiction',
        borne: null,
        personne: c(lue),
        situation: plus,
      }
      const x = confronter(p, [e], segmenter(texte))[0]
      return x?.verdict === 'accord' ? x.confirme.includes('personne') : x?.verdict
    }
    expect(verdict("l'employeur", "représentant de l'employeur")).toBe('contraire')
    expect(verdict("représentant de l'employeur", "l'employeur")).toBe('contraire')
    expect(verdict("au représentant de l'employeur", "représentant de l'employeur")).toBe(true)
    // Une personne sur deux, ou un complément perdu : rien n'est établi, donc rien n'est admis.
    expect(verdict("représentant de l'employeur", "représentant de l'employeur ou au salarié licencié")).toBe(
      false,
    )
    expect(verdict('salarié', 'salarié licencié')).toBe(false)
  })
  // Contre-exemples de la relecture openai du 26/12/2026 (SHA 6ee5753eb) : tous trois étaient admis ou refusés à tort.
  test('une seconde condition jointe par « et » ne se cache pas derrière la première', async () => {
    const t = source(TEXTE.replace('lorsque', 'si le salarié est titulaire et lorsque'))
    expect(codes(base, t)).toContain('CONDITION_OUBLIEE')
    const titulaire = (e: Essai): Essai => ({
      ...e,
      situation: [...e.situation, { cite: { s: 'A1', t: 'le salarié est titulaire' }, valeur: true }],
    })
    const g = segmenter(t)
    const l = [
      essai('200', false, 'applicable', '100'),
      essai('199', false, 'non_applicable'),
      essai('200', true, 'non_applicable'),
    ].map(titulaire)
    // Même sans le contrôle du texte, une donnée que la règle ignore empêche l'admission.
    const j = juger(prime, {
      proposition: base,
      diagnostics: [],
      analyse: await analyser(base),
      resultats: confronter(base, l, g),
      catala: new Set(['prime']),
      rejete: rejeter(base, l, g, []),
    })
    expect(j.etat).toBe('a_eprouver')
    expect(j.motifs.join()).toContain('titulaire')
  })
  test('une exception jointe par « ou », « et » ou une virgule est relevée, avant comme après', () => {
    for (const x of ['faute grave ou de fraude', 'faute grave, de fraude', 'fraude ou de faute grave'])
      expect(codes(base, source(TEXTE.replace('faute grave', x)))).toContain('CONDITION_OUBLIEE')
    const deux: Proposition = {
      ...base,
      faits: [...base.faits, fait('fraude', 'fraude', 'oui_non')],
      regles: [
        { ...prime, sauf: [...prime.sauf, { cite: { s: 'A1', t: 'fraude' }, si: { vrai: 'fraude' } }] },
      ],
    }
    expect(codes(deux, source(TEXTE.replace('faute grave', 'faute grave ou de fraude')))).toEqual([])
  })
  test('« lorsqu’il », « en cas d’absence » et « à moins qu’il » ouvrent une condition', () => {
    for (const x of [
      "lorsqu'il est présent",
      "en cas d'absence",
      "à moins qu'il refuse",
      "dès lors qu'elle dure",
    ])
      expect(ouvertures(`La prime est due ${x}.`).length).toBe(1)
  })
  test('entre 200 et 201 heures, la règle s’applique : elle n’est pas morte', async () => {
    const h = (t: string) => ({ mesure: { s: 'A1', t } })
    const r: Regle = {
      ...prime,
      si: {
        et: [
          { cmp: '>', a: { fait: 'duree' }, b: h('200 heures') },
          { cmp: '<', a: { fait: 'duree' }, b: h('201 heures') },
        ],
      },
    }
    expect((await analyser({ ...base, regles: [r] })).mortes).toEqual([])
  })
  test('une incertitude déclarée interdit l’admission', async () => {
    const p = {
      ...base,
      regles: [
        {
          ...prime,
          incertitudes: [{ cite: { s: 'A1', t: 'faute grave' }, lectures: ['a', 'b'] as [string, string] }],
        },
      ],
    }
    expect(await etat(p, [essai('200', false, 'applicable'), essai('199', false, 'non_applicable')])).toBe(
      'ambigue',
    )
  })
})

describe('règles fausses trouvées par la revue adverse du 26/12/2026', () => {
  const juger1 = async (t: string, r: Partial<Regle>, faits: Fait[], essais: Partial<Essai>[]) => {
    const s = source(t)
    const g = segmenter(s)
    const regle: Regle = { ...prime, cle: 'r', destinataire: null, si: null, sauf: [], calcul: null, ...r }
    const p: Proposition = { segments: [{ s: 'A1', statut: 'regle', motif: '' }], faits, regles: [regle] }
    const l = essais.map(
      (e): Essai => ({
        effet: regle.effet,
        situation: [],
        attendu: 'applicable',
        resultat: null,
        pourquoi: '',
        ...e,
      }),
    )
    return juger(regle, {
      proposition: p,
      diagnostics: controler(p, s, g),
      analyse: await analyser(p),
      resultats: confronter(p, l, g),
      catala: new Set(['r']),
      rejete: rejeter(p, l, g, []),
    })
  }
  const c = (t: string, n?: number) => ({ s: 'A1', t, ...(n ? { n } : {}) })
  test('une interdiction décrite comme une obligation, ou visant la mauvaise personne', async () => {
    const t = "Il est interdit à l'employeur de sanctionner le salarié."
    const effet = c("interdit à l'employeur de sanctionner le salarié")
    const juste: Partial<Essai>[] = [{ genre: 'interdiction', personne: c("l'employeur") }]
    expect(
      (await juger1(t, { genre: 'interdiction', effet, destinataire: c("l'employeur") }, [], juste)).etat,
    ).toBe('admise')
    expect(
      (await juger1(t, { genre: 'obligation', effet, destinataire: c("l'employeur") }, [], juste)).etat,
    ).toBe('contestee')
    expect(
      (await juger1(t, { genre: 'interdiction', effet, destinataire: c('le salarié') }, [], juste)).etat,
    ).toBe('refusee')
    // Sans lecture indépendante du genre ni de la personne, rien n'est établi.
    expect(
      (await juger1(t, { genre: 'interdiction', effet, destinataire: c("l'employeur") }, [], [{}])).etat,
    ).toBe('a_eprouver')
  })
  test('un droit et l’obligation qui lui répond ne se contredisent pas, mais n’établissent pas la personne', async () => {
    const t = "L'employeur verse une prime au salarié."
    const r: Partial<Regle> = {
      genre: 'droit',
      effet: c("L'employeur verse une prime"),
      destinataire: c('salarié'),
    }
    expect((await juger1(t, r, [], [{ genre: 'obligation', personne: c("L'employeur") }])).etat).toBe(
      'a_eprouver',
    )
    expect(
      (await juger1(t, { ...r, genre: 'faculte' }, [], [{ genre: 'obligation', personne: c("L'employeur") }]))
        .etat,
    ).toBe('contestee')
  })
  test('un calcul que nul essai ne chiffre, ou inversé', async () => {
    const t = 'La somme due est égale au salaire augmenté de 50 euros.'
    const f = [fait('salaire', 'salaire', 'montant')]
    const r = (op: 'plus' | 'moins'): Partial<Regle> => ({
      genre: 'valeur',
      effet: c('La somme due'),
      calcul: { [op]: [{ fait: 'salaire' }, { mesure: c('50 euros') }] } as unknown as Regle['calcul'],
    })
    const e = (resultat: string | null): Partial<Essai> => ({
      genre: 'valeur',
      borne: 'exacte',
      situation: [{ cite: c('salaire'), valeur: '100' }],
      resultat,
    })
    expect((await juger1(t, r('plus'), f, [e(null)])).etat).toBe('a_eprouver')
    expect((await juger1(t, r('plus'), f, [e('150')])).etat).toBe('admise')
    expect((await juger1(t, r('moins'), f, [e('150')])).etat).toBe('contestee')
  })
  test('un maximum décrit comme un minimum', async () => {
    const t = 'La durée du séjour est au plus de trente jours.'
    const r = (borne: Regle['borne']): Partial<Regle> => ({
      genre: 'valeur',
      effet: c('La durée du séjour'),
      calcul: { mesure: c('trente jours') },
      borne,
    })
    const e: Partial<Essai>[] = [{ genre: 'valeur', resultat: '30 jours', borne: 'maximum' }]
    expect((await juger1(t, r('maximum'), [], e)).etat).toBe('admise')
    expect((await juger1(t, r('minimum'), [], e)).etat).not.toBe('admise')
    // Le contrôle sans modèle le voit seul.
    expect((await juger1(t, r('minimum'), [], [{ genre: 'valeur', resultat: '30 jours' }])).etat).toBe(
      'refusee',
    )
  })
  test('une condition cachée dans la personne visée', async () => {
    const t = 'Une indemnité est versée au salarié licencié.'
    const r: Partial<Regle> = {
      genre: 'droit',
      effet: c('Une indemnité est versée'),
      destinataire: c('salarié licencié'),
    }
    const e: Partial<Essai>[] = [
      { genre: 'droit', personne: c('salarié licencié') },
      { genre: 'droit', attendu: 'non_applicable', situation: [{ cite: c('licencié'), valeur: false }] },
    ]
    expect((await juger1(t, r, [], e)).etat).toBe('contestee')
  })
  test('une égalité doit être essayée de part et d’autre', async () => {
    const t = 'Le régime est ouvert si le nombre de parts est égal à 200.'
    const r: Partial<Regle> = {
      genre: 'statut',
      effet: c('Le régime est ouvert'),
      si: { cmp: '=', a: { fait: 'parts' }, b: { mesure: c('200') } },
    }
    const e = (v: string, attendu: Essai['attendu']): Partial<Essai> => ({
      genre: 'statut',
      attendu,
      situation: [{ cite: c('le nombre de parts'), valeur: v }],
    })
    const f = [fait('parts', 'nombre de parts', 'nombre', 'parts')]
    expect((await juger1(t, r, f, [e('200', 'applicable'), e('199', 'non_applicable')])).etat).toBe(
      'a_eprouver',
    )
    expect(
      (
        await juger1(t, r, f, [
          e('200', 'applicable'),
          e('199', 'non_applicable'),
          e('201', 'non_applicable'),
        ])
      ).etat,
    ).toBe('admise')
  })
  test('« ou » : aucun des deux ensemble écarte l’effet', async () => {
    const t = 'La carte est délivrée à la personne âgée ou invalide.'
    const f = [fait('age', 'personne âgée', 'oui_non'), fait('invalide', 'invalide', 'oui_non')]
    const r: Partial<Regle> = {
      genre: 'statut',
      effet: c('La carte est délivrée'),
      si: { ou: [{ vrai: 'age' }, { vrai: 'invalide' }] },
    }
    const e = (a: boolean, i: boolean): Partial<Essai> => ({
      genre: 'statut',
      attendu: a || i ? 'applicable' : 'non_applicable',
      situation: [
        { cite: c('personne âgée'), valeur: a },
        { cite: c('invalide'), valeur: i },
      ],
    })
    expect((await juger1(t, r, f, [e(true, false), e(false, true), e(false, false)])).etat).toBe('admise')
    expect(
      (
        await juger1(t, { ...r, si: { et: [{ vrai: 'age' }, { vrai: 'invalide' }] } }, f, [
          e(true, false),
          e(false, true),
          e(false, false),
        ])
      ).etat,
    ).toBe('contestee')
  })
  test('« de nationalité française » restreint la personne, « d’entreprise » la nomme', async () => {
    const essais = (d: string, nie: string): Partial<Essai>[] => [
      { genre: 'droit', personne: c(d) },
      { genre: 'droit', attendu: 'non_applicable', situation: [{ cite: c(nie), valeur: false }] },
    ]
    const r = (d: string): Partial<Regle> => ({
      genre: 'droit',
      effet: c('Une aide est versée'),
      destinataire: c(d),
    })
    const a = 'salariés de nationalité française'
    for (const nie of [a, 'nationalité française'])
      expect((await juger1(`Une aide est versée aux ${a}.`, r(a), [], essais(a, nie))).etat).toBe('contestee')
    const b = "comité d'entreprise"
    expect((await juger1(`Une aide est versée au ${b}.`, r(b), [], essais(b, b))).etat).toBe('admise')
  })
  test('une limite, une personne ou un facteur que rien ne confirme', async () => {
    const t = 'La prime est de 20 % du salaire.'
    const f = [fait('salaire', 'salaire', 'montant')]
    const r: Partial<Regle> = {
      genre: 'valeur',
      effet: c('La prime'),
      calcul: { fois: [{ mesure: c('20 %') }, { fait: 'salaire' }] },
    }
    const e = (salaire: string, resultat: string, borne?: Essai['borne']): Partial<Essai> => ({
      genre: 'valeur',
      borne,
      situation: [{ cite: c('salaire'), valeur: salaire }],
      resultat,
    })
    expect((await juger1(t, r, f, [e('1000', '200', 'exacte')])).etat).toBe('admise')
    expect((await juger1(t, r, f, [e('1000', '200')])).etat).toBe('a_eprouver')
    // Zéro ne distingue pas « 20 % du salaire » du salaire entier.
    expect((await juger1(t, r, f, [e('0', '0', 'exacte')])).etat).toBe('a_eprouver')
    const u = "L'employeur tient un registre."
    expect(
      (
        await juger1(
          u,
          { genre: 'obligation', effet: c('tient un registre') },
          [],
          [{ genre: 'obligation', personne: c("L'employeur") }],
        )
      ).etat,
    ).toBe('refusee')
  })
  test('un mot répété sans rang ne crée pas de faux désaccord', () => {
    const t = 'Le dossier est instruit si la demande est complète, sauf si la demande est tardive.'
    const s = source(t)
    const p: Proposition = {
      segments: [],
      faits: [],
      regles: [{ ...prime, effet: c('Le dossier est instruit'), si: null, sauf: [], calcul: null }],
    }
    const e = (n?: number): Essai => ({
      effet: c('Le dossier est instruit'),
      situation: [{ cite: c('la demande', n), valeur: false }],
      attendu: 'non_applicable',
      resultat: null,
      pourquoi: '',
    })
    expect(confronter(p, [e(), e(2)], segmenter(s)).map((x) => x.verdict)).toEqual([
      'invalide',
      'condition_absente',
    ])
  })
  test('notes et codes : au moindre doute, à lire', () => {
    for (const x of [
      "Conformément à l'article 1er du décret n° 2021-1, sauf en Guyane, ces dispositions entrent en vigueur le 1er janvier 2023.",
      "Conformément à l'article 1er du décret n° 2021-1, sous réserve du II, ces dispositions entrent en vigueur le 1er janvier 2023.",
      "Conformément à l'article 1er du décret n° 2021-1. Par dérogation, ces dispositions entrent en vigueur le 1er janvier 2023.",
    ])
      expect(noteALire(x, '2023-01-01')).toBe(true)
    expect(
      noteALire(
        "Conformément à l'article 1er du décret n° 2021-1, ces dispositions, dans leur rédaction résultant du décret ; sans préjudice du II, entrent en vigueur le 1er janvier 2023.",
        '2023-01-01',
      ),
    ).toBe(true)
    for (const x of [
      "l'article L. 1 du code du travail, l'article 2 du Code civil et l'article L. 3 du même code",
      "l'article L. 1 du code du travail, l'article 2 du code forestier et l'article L. 3 du même code",
      "l'article L. 1 du code de l'entrée et du séjour des étrangers et l'article L. 3 du même code",
      "l'article L. 1 du code du travail maritime et l'article L. 3 du même code",
      "l'article L. 1 du présent code et l'article L. 3 du même code",
    ])
      expect(memeCode(x)).toBe(x)
  })
})

describe('invalidation', () => {
  const deux = (a: string, b: string, plus: Partial<Source> = {}) =>
    source(`${a}<br/>${b}`, { sha256: sha256Hex(`${a} ${b}`), ...plus })
  const A = "L'aide est versée si le salarié est présent."
  const B = 'La demande est écrite.'
  const p: Proposition = {
    segments: [
      { s: 'A1', statut: 'regle', motif: '' },
      { s: 'A2', statut: 'regle', motif: '' },
    ],
    faits: [fait('present', 'le salarié est présent', 'oui_non')],
    regles: [
      {
        ...prime,
        cle: 'aide',
        genre: 'droit',
        effet: { s: 'A1', t: "L'aide est versée" },
        si: { vrai: 'present' },
        sauf: [],
        calcul: null,
      },
      {
        ...prime,
        cle: 'forme',
        genre: 'obligation',
        effet: { s: 'A2', t: 'La demande est écrite' },
        destinataire: null,
        si: null,
        sauf: [],
        calcul: null,
      },
    ],
  }
  test('un alinéa modifié ne touche que ses règles', () =>
    expect(transposer(p, deux(A, B), deux(A, 'La demande est orale.')).touchees).toEqual(['forme']))
  test('un alinéa déplacé garde ses règles, citations comprises', () => {
    const t = transposer(p, deux(A, B), deux(B, A))
    expect(t.touchees).toEqual([])
    expect(t.gardees.regles.map((r) => r.effet.s)).toEqual(['A2', 'A1'])
    expect(t.gardees.faits[0]?.cite.s).toBe('A2')
  })
  test('une nouvelle version visée touche les règles du segment, et elles seules', () => {
    const v = (sha256: string) => ({
      renvois: [{ segment: 'A1', texte: 'L. 1', cibles: [{ legiarti: 'LEGIARTI000000000002', sha256 }] }],
    })
    expect(transposer(p, deux(A, B, v('a')), deux(A, B, v('b'))).touchees).toEqual(['aide'])
    expect(dependants([deux(A, B, v('a')), deux(A, B)], 'LEGIARTI000000000002', 'b')).toHaveLength(1)
  })
  test('une nouvelle date d’effet touche tout', () =>
    expect(transposer(p, deux(A, B), deux(A, B, { date_debut: '2027-01-01' })).touchees).toHaveLength(2))
})

describe('lot', () => {
  test('une règle en attente ne peut ni se dire admise ni inventer un motif', async () => {
    const dossier = mkdtempSync(join(tmpdir(), 'bdl-lot-'))
    const ou = join(dossier, src.legiarti)
    mkdirSync(ou)
    const controle = async (attente: unknown[]) => {
      const programme = ''
      const d = {
        version: VERSION,
        source: src,
        proposition: { ...base, regles: [], faits: [] },
        attente,
        essais: [],
        reveles: [],
        familles: { auteur: 'anthropic', essais: 'google' },
      }
      writeFileSync(join(ou, 'dossier.json'), JSON.stringify(d))
      writeFileSync(join(ou, 'programme.catala_fr'), programme)
      const e = { dossier: empreinte(d), programme: empreinte(programme), admises: [] }
      writeFileSync(
        join(dossier, 'manifeste.json'),
        JSON.stringify({ version: VERSION, articles: { [src.legiarti]: e } }),
      )
      return (await verifierLot(dossier)).ecarts.filter((x) => x.includes('en attente'))
    }
    const a = { effet: prime.effet, citations: [prime.effet], etat: 'refusee', motifs: ['CONDITION_OUBLIEE'] }
    try {
      expect(await controle([a])).toEqual([])
      expect(await controle([{ ...a, etat: 'admise' }])).toHaveLength(1)
      expect(await controle([{ ...a, motifs: ['inventé'] }])).toHaveLength(1)
      expect(await controle([{ ...a, motifs: ['INVENTE'] }])).toHaveLength(1)
      expect(await controle([{ ...a, verdict: 'admise' }])).toHaveLength(1)
    } finally {
      rmSync(dossier, { recursive: true, force: true })
    }
  })
})

test('un millième d’euro ne devient pas un centime dans les entrées Catala', () => {
  const f: Fait = { id: 'a', nature: 'montant', cite: { s: 'A1', t: 'a' } }
  expect(lireDonnee(f, '0.001')).toBeNull()
  expect(lireDonnee(f, '-0.005')).toBeNull()
  expect(lireDonnee(f, '0.010')).toEqual({ unite: 'centime', n: 1n, d: 1n })
})

describe('un effet, un acte (épreuve du 27/12/2026, #1667)', () => {
  const c = (t: string, n?: number) => ({ s: 'A1', t, ...(n ? { n } : {}) })
  const defauts = (texte: string, r: Partial<Regle>, faits: Fait[] = []) => {
    const s = source(texte)
    const g = segmenter(s)
    const regle: Regle = {
      ...prime,
      genre: 'obligation',
      destinataire: null,
      si: null,
      sauf: [],
      calcul: null,
      ...r,
    }
    return controlerRegles({ ...base, faits, regles: [regle] }, s, g)
      .map((d) => d.code)
      .filter((x) => x === 'EFFET_INCOMPLET' || x === 'ACTES_REUNIS' || x === 'FORME_DOUTEUSE')
  }
  const SUPPLEANTS =
    "Les suppléants sont appelés à siéger au conseil en l'absence des titulaires et à remplacer ceux dont le siège deviendrait vacant."

  test('R182-2 : siéger en l’absence et remplacer un siège vacant sont deux actes', () => {
    const destinataire = c('Les suppléants')
    const effet =
      "sont appelés à siéger au conseil en l'absence des titulaires et à remplacer ceux dont le siège deviendrait vacant"
    const verbe = c('sont appelés à siéger')
    const objet = c('au conseil')
    expect(defauts(SUPPLEANTS, { destinataire, effet: c(effet), acte: { verbe, objet } })).toEqual([
      'ACTES_REUNIS',
    ])
    // Cacher le second acte dans l'objet ne change rien.
    const cache = c(effet.slice('sont appelés à siéger '.length))
    expect(defauts(SUPPLEANTS, { destinataire, effet: c(effet), acte: { verbe, objet: cache } })).toEqual([
      'ACTES_REUNIS',
    ])
    expect(
      defauts(SUPPLEANTS, {
        destinataire,
        effet: c('sont appelés à siéger au conseil'),
        acte: { verbe, objet },
      }),
    ).toEqual([])
    expect(
      defauts(SUPPLEANTS, {
        destinataire,
        effet: c('à remplacer ceux dont le siège deviendrait vacant'),
        acte: { verbe: c('à remplacer'), objet: c('ceux dont le siège deviendrait vacant') },
      }),
    ).toEqual([])
  })

  test('L211-2, D432-7, R345-7, R131-15 : un effet sans objet est un fragment', () => {
    const union =
      'Il peut être créé : -dans chaque département, une fédération départementale dite union départementale des associations familiales.'
    const creation = { genre: 'faculte', effet: c('Il peut être créé') } as const
    expect(defauts(union, creation)).toEqual(['EFFET_INCOMPLET'])
    expect(defauts(union, { ...creation, acte: { verbe: c('peut être créé'), objet: null } })).toEqual([
      'EFFET_INCOMPLET',
    ])
    expect(defauts(union, { ...creation, acte: { verbe: c('peut être créé'), objet: c('Il') } })).toEqual([
      'EFFET_INCOMPLET',
    ])
    expect(
      defauts(union, {
        ...creation,
        acte: {
          verbe: c('peut être créé'),
          objet: c('une fédération départementale dite union départementale des associations familiales'),
          lieu: c('dans chaque département'),
        },
      }),
    ).toEqual([])
    for (const [texte, effet] of [
      ["Le comité peut décider, s'il l'estime utile, que les paiements seront échelonnés.", 'peut décider'],
      ['Le barème tient compte notamment des ressources de la personne.', 'tient compte notamment'],
      ["Le tiré lui interdit d'émettre des chèques.", 'lui interdit'],
    ] as const)
      expect(defauts(texte, { effet: c(effet), acte: { verbe: c(effet), objet: null } })).toEqual([
        'EFFET_INCOMPLET',
      ])
  })

  test('un verbe vide, un rôle partagé ou un mot sans rôle est refusé', () => {
    const t = 'Le maire peut délivrer une autorisation au commerçant.'
    const r = (effet: string, verbe: string, objet: string) =>
      defauts(t, { destinataire: c('Le maire'), effet: c(effet), acte: { verbe: c(verbe), objet: c(objet) } })
    expect(r('peut délivrer une autorisation', 'peut', 'une autorisation')).toEqual(['EFFET_INCOMPLET'])
    expect(r('peut délivrer une autorisation', 'peut délivrer une', 'délivrer une autorisation')).toEqual([
      'EFFET_INCOMPLET',
    ])
    expect(r('peut délivrer une autorisation au commerçant', 'peut délivrer', 'une autorisation')).toEqual([
      'EFFET_INCOMPLET',
    ])
    expect(r('peut délivrer une autorisation', 'peut délivrer', 'une autorisation')).toEqual([])
  })

  test('deux objets d’un même acte ne sont pas deux actes', () => {
    const t = 'La convention précise le montant et la durée de la délégation.'
    expect(
      defauts(t, {
        effet: c('précise le montant et la durée de la délégation'),
        acte: { verbe: c('précise'), objet: c('le montant et la durée de la délégation') },
      }),
    ).toEqual([])
    for (const effet of [
      'crée ou supprime des emplois',
      'peut suspendre ou retirer la licence',
      'ne peut ni annuler ni réformer la décision',
    ])
      expect(
        defauts(`Le conseil ${effet}.`, {
          effet: c(effet),
          acte: {
            verbe: c(effet.split(' ').slice(0, -2).join(' ')),
            objet: c(effet.split(' ').slice(-2).join(' ')),
          },
        }).length,
      ).toBe(1)
  })

  describe('un essai qui change ce qui identifie l’acte', () => {
    const union = 'Il peut être créé dans chaque département une union des familles.'
    const juge = async (texte: string, r: Partial<Regle>, nie: string, plus: Partial<Essai> = {}) => {
      const s = source(texte)
      const g = segmenter(s)
      const regle: Regle = {
        ...prime,
        genre: 'faculte',
        destinataire: null,
        si: null,
        sauf: [],
        calcul: null,
        ...r,
      }
      const p: Proposition = { ...base, faits: [], regles: [regle] }
      const e = (x: Partial<Essai>): Essai => ({
        effet: regle.effet,
        situation: [],
        attendu: 'applicable',
        resultat: null,
        genre: regle.genre,
        personne: null,
        borne: null,
        pourquoi: '',
        ...x,
      })
      const l = [
        e({}),
        e({}),
        e({ attendu: 'non_applicable', situation: [{ cite: c(nie), valeur: false }], ...plus }),
      ]
      const resultats = confronter(p, l, g)
      const j = juger(regle, {
        proposition: p,
        diagnostics: controlerRegles(p, s, g),
        analyse: await analyser(p),
        resultats,
        catala: new Set([regle.cle]),
        rejete: rejeter(p, l, g, []),
      })
      return [resultats[2]?.verdict, j.etat]
    }
    const creation = {
      effet: c('Il peut être créé dans chaque département une union des familles'),
      acte: {
        verbe: c('peut être créé'),
        objet: c('une union des familles'),
        lieu: c('dans chaque département'),
      },
    }
    test('L211-2 : un autre lieu n’est pas une condition oubliée', async () => {
      expect(await juge(union, creation, 'dans chaque département')).toEqual(['non_vise', 'admise'])
      // « Des familles » peut restreindre : le doute retient la règle.
      expect((await juge(union, creation, 'union des familles'))[1]).not.toBe('admise')
    })
    test('sans rôle déclaré, l’essai retient toujours la règle', async () => {
      const sansLieu = { ...creation, acte: { ...creation.acte, lieu: undefined } } as Partial<Regle>
      expect((await juge(union, sansLieu, 'dans chaque département'))[1]).not.toBe('admise')
    })
    test('une restriction cachée dans un rôle reste une condition oubliée', async () => {
      const t = 'Une aide est versée au salarié ayant accompli le stage.'
      const r: Partial<Regle> = {
        genre: 'obligation',
        effet: c('Une aide est versée au salarié ayant accompli le stage'),
        acte: {
          verbe: c('est versée'),
          objet: c('Une aide'),
          beneficiaire: c('au salarié ayant accompli le stage'),
        },
      }
      for (const nie of ['ayant accompli le stage', 'salarié ayant accompli le stage'])
        expect((await juge(t, r, nie))[1]).not.toBe('admise')
    })
    test('une qualité sans marque (« étranger ») reste une condition, niée seule ou avec son nom', async () => {
      const t = 'Une aide est versée au salarié étranger.'
      const r: Partial<Regle> = {
        genre: 'obligation',
        effet: c('Une aide est versée au salarié étranger'),
        acte: { verbe: c('est versée'), objet: c('Une aide'), beneficiaire: c('au salarié étranger') },
      }
      for (const nie of ['étranger', 'salarié étranger', 'au salarié étranger'])
        expect((await juge(t, r, nie))[1]).not.toBe('admise')
    })
    test('un essai qui affirme, ou qui attend l’effet, n’est pas neutralisé', async () => {
      const vrai = { situation: [{ cite: c('dans chaque département'), valeur: true }] }
      expect((await juge(union, creation, 'dans chaque département', vrai))[0]).not.toBe('non_vise')
      // Cas inclus : le lecteur nie le mot exact, mais juge que l'effet s'applique quand même. La règle répond comme lui.
      const inclus = { attendu: 'applicable' } as const
      expect((await juge(union, creation, 'dans chaque département', inclus))[0]).toBe('accord')
    })
    test('« non visé » ne confirme jamais une règle conditionnelle', async () => {
      const t = 'Le maire délivre une autorisation dans chaque commune si le dossier est complet.'
      const s = source(t)
      const g = segmenter(s)
      const regle: Regle = {
        ...prime,
        genre: 'obligation',
        effet: c('délivre une autorisation dans chaque commune'),
        acte: { verbe: c('délivre'), objet: c('une autorisation'), lieu: c('dans chaque commune') },
        destinataire: null,
        si: { vrai: 'complet' },
        sauf: [],
        calcul: null,
      }
      const p: Proposition = {
        ...base,
        faits: [fait('complet', 'le dossier est complet', 'oui_non')],
        regles: [regle],
      }
      const e: Essai = {
        effet: regle.effet,
        situation: [
          { cite: c('le dossier est complet'), valeur: true },
          { cite: c('dans chaque commune'), valeur: false },
        ],
        attendu: 'non_applicable',
        resultat: null,
        genre: 'obligation',
        pourquoi: '',
      }
      expect(confronter(p, [e], g).map((x) => x.verdict)).toEqual(['non_vise'])
      const j = juger(regle, {
        proposition: p,
        diagnostics: [],
        analyse: await analyser(p),
        resultats: confronter(p, [{ ...e, situation: e.situation.slice(0, 1), attendu: 'applicable' }, e], g),
        catala: new Set([regle.cle]),
        rejete: () => true,
      })
      expect(j.motifs.join()).toContain('aucun essai indépendant ne la voit écartée')
    })
    test('seuls un nom sans complément et un lieu universel parlent d’un autre acte', async () => {
      const verdict = async (texte: string, effet: string, acte: NonNullable<Regle['acte']>, nie: string) =>
        juge(texte, { genre: 'obligation', effet: c(effet), acte }, nie)
      const aide = { verbe: c('verse'), objet: c('une aide') }
      for (const qui of ['au salarié de nuit', 'au salarié étranger', 'au salarié et au retraité'])
        for (const nie of [qui, qui.slice(3)])
          expect([
            nie,
            (
              await verdict(
                `Il verse une aide ${qui}.`,
                `verse une aide ${qui}`,
                { ...aide, beneficiaire: c(qui) },
                nie,
              )
            )[1],
          ]).not.toEqual([nie, 'admise'])
      for (const lieu of ['dans les communes de montagne', 'en montagne'])
        expect(
          (
            await verdict(
              `Il verse une aide ${lieu}.`,
              `verse une aide ${lieu}`,
              { ...aide, lieu: c(lieu) },
              lieu,
            )
          )[1],
        ).not.toBe('admise')
      const crue = 'en période de crue'
      expect(
        (
          await verdict(
            `Il verse une aide ${crue}.`,
            `verse une aide ${crue}`,
            { ...aide, moment: c(crue) },
            crue,
          )
        )[1],
      ).not.toBe('admise')
      expect(
        (
          await verdict(
            'Il verse une aide au salarié.',
            'verse une aide au salarié',
            { ...aide, beneficiaire: c('au salarié') },
            'au salarié',
          )
        )[0],
      ).toBe('non_vise')
    })
  })

  describe('relecture d’OpenAI du 27/12/2026 (#1669)', () => {
    const t = 'Le maire délivre une autorisation au commerçant.'
    const maire = c('Le maire')
    const effet = c('délivre une autorisation au commerçant')
    const r = (acte: Regle['acte'], plus: Partial<Regle> = {}) =>
      defauts(t, { destinataire: maire, effet, acte, ...plus })
    const juste = { verbe: c('délivre'), objet: c('une autorisation'), beneficiaire: c('au commerçant') }
    test('les rôles permutés sont refusés', () => {
      expect(r(juste)).toEqual([])
      expect(r({ ...juste, verbe: c('une autorisation'), objet: c('délivre') })).toEqual(['EFFET_INCOMPLET'])
      expect(r({ ...juste, verbe: c('autorisation'), objet: c('délivre') })).toEqual(['EFFET_INCOMPLET'])
      expect(
        r(
          { verbe: c('délivre'), objet: maire, beneficiaire: c('une autorisation au commerçant') },
          { effet: c('délivre'), destinataire: null },
        ),
      ).toEqual(['EFFET_INCOMPLET'])
    })
    test('un passage n’a qu’un rôle', () => {
      expect(r({ ...juste, beneficiaire: c('une autorisation au commerçant') })).toEqual(['EFFET_INCOMPLET'])
      expect(r({ ...juste, lieu: c('au commerçant') })).toEqual(['EFFET_INCOMPLET'])
      expect(r(juste, { destinataire: c('commerçant') })).toEqual(['EFFET_INCOMPLET'])
    })
    test('toutes les coordinations sont lues, et des noms ne sont pas des verbes', () => {
      const deux = 'Le maire doit examiner et transmettre le dossier et le registre.'
      expect(
        defauts(deux, {
          destinataire: maire,
          effet: c('doit examiner et transmettre le dossier et le registre'),
          acte: { verbe: c('doit examiner'), objet: c('et transmettre le dossier et le registre') },
        }),
      ).not.toEqual([])
      expect(
        defauts(deux, {
          destinataire: maire,
          effet: c('doit examiner et transmettre le dossier et le registre'),
          acte: { verbe: c('doit examiner'), objet: c('le dossier et le registre') },
        }),
      ).toEqual(['ACTES_REUNIS'])
      for (const objet of [
        'le conjoint et le créancier',
        "le conjoint et l'héritier",
        'le locataire et le notaire',
      ])
        expect([
          objet,
          defauts(`Le greffier informe ${objet}.`, {
            destinataire: c('Le greffier'),
            effet: c(`informe ${objet}`),
            acte: { verbe: c('informe'), objet: c(objet) },
          }),
        ]).toEqual([objet, []])
    })
    test('un second verbe conjugué caché dans l’objet, et un pronom ambigu', () => {
      const essayer = (suite: string, verbe: string, objet: string) =>
        defauts(`Le maire ${suite}.`, {
          destinataire: maire,
          effet: c(suite),
          acte: { verbe: c(verbe), objet: c(objet) },
        })
      expect(
        essayer(
          'délivre une autorisation et informe le préfet',
          'délivre',
          'une autorisation et informe le préfet',
        ),
      ).toEqual(['ACTES_REUNIS'])
      // Article ou pronom : on s'abstient, sans affirmer un second acte.
      expect(
        essayer(
          'doit examiner le dossier et le transmettre',
          'doit examiner',
          'le dossier et le transmettre',
        ),
      ).toEqual(['FORME_DOUTEUSE'])
    })
  })

  describe('une seconde lecture de l’acte (seconde relecture d’OpenAI de #1669)', () => {
    type Lu = NonNullable<Essai['acte']>
    const juge = async (suite: string, acte: NonNullable<Regle['acte']>, lu: Lu | null) => {
      const s = source(`Le maire ${suite}.`)
      const g = segmenter(s)
      const regle: Regle = {
        ...prime,
        genre: 'obligation',
        effet: c(suite),
        acte,
        destinataire: c('Le maire'),
        si: null,
        sauf: [],
        calcul: null,
      }
      const p: Proposition = { ...base, faits: [], regles: [regle] }
      const e: Essai = {
        effet: c(suite),
        situation: [],
        attendu: 'applicable',
        resultat: null,
        genre: 'obligation',
        personne: c('Le maire'),
        acte: lu,
        pourquoi: '',
      }
      return juger(regle, {
        proposition: p,
        diagnostics: controlerRegles(p, s, g),
        analyse: await analyser(p),
        resultats: confronterEssais(p, [e], g),
        catala: new Set([regle.cle]),
        rejete: rejeter(p, [e], g, []),
      }).etat
    }
    const lu = (verbe: string, objet: string, beneficiaire: string | null = null): Lu => ({
      verbe: c(verbe),
      objet: c(objet),
      beneficiaire: beneficiaire ? c(beneficiaire) : null,
    })
    const don = 'délivre une autorisation au commerçant'
    const juste = { verbe: c('délivre'), objet: c('une autorisation'), beneficiaire: c('au commerçant') }

    test('objet et bénéficiaire échangés : contestée ; bien lus : admise ; non lus : à éprouver', async () => {
      const bien = lu('délivre', 'une autorisation', 'au commerçant')
      const echange = { ...juste, objet: c('au commerçant'), beneficiaire: c('une autorisation') }
      expect(await juge(don, juste, bien)).toBe('admise')
      expect(await juge(don, echange, bien)).toBe('contestee')
      expect(await juge(don, juste, null)).toBe('a_eprouver')
      // Un bénéficiaire que l'un des deux oublie n'est pas confirmé.
      expect(await juge(don, juste, lu('délivre', 'une autorisation'))).toBe('a_eprouver')
    })
    test('un objet sans article est complet si la seconde lecture le confirme', async () => {
      const acte = { verbe: c('accorde'), objet: c('réparation') }
      expect(await juge('accorde réparation', acte, lu('accorde', 'réparation'))).toBe('admise')
      expect(await juge('accorde réparation', acte, null)).toBe('a_eprouver')
    })
    test('deux objets d’un infinitif : la forme doute, la seconde lecture tranche', async () => {
      const suite = 'doit informer le conjoint et le créancier'
      const acte = { verbe: c('doit informer'), objet: c('le conjoint et le créancier') }
      expect(await juge(suite, acte, lu('informer', 'le conjoint et le créancier'))).toBe('admise')
      expect(await juge(suite, acte, lu('informer', 'le conjoint'))).toBe('a_eprouver')
    })
    test('une citation introuvable, ou « ou » pour « et », ne confirme rien', async () => {
      const ailleurs = (t: string) => ({ s: 'A99', t })
      expect(
        await juge(don, juste, {
          verbe: ailleurs('délivre'),
          objet: ailleurs('une autorisation'),
          beneficiaire: ailleurs('au commerçant'),
        }),
      ).toBe('a_eprouver')
      expect(
        await juge(don, juste, {
          ...lu('délivre', 'une autorisation', 'au commerçant'),
          objet: c('autorisatio'),
        }),
      ).toBe('a_eprouver')
      const suite = 'informe le conjoint et le créancier'
      const acte = { verbe: c('informe'), objet: c('le conjoint et le créancier') }
      expect(await juge(suite, acte, lu('informe', 'le conjoint ou le créancier'))).toBe('a_eprouver')
      expect(await juge(suite, acte, lu('informe', 'le conjoint et le créancier'))).toBe('admise')
      // « La décision » nommée deux fois : pas forcément la même.
      const texte = 'notifie la décision du comité avant la décision du préfet'
      const notifie = {
        verbe: c('notifie'),
        objet: c('la décision', 1),
        moment: c('avant la décision du préfet'),
      }
      expect(
        await juge(texte, notifie, { ...lu('notifie', 'la décision'), objet: c('la décision', 2) }),
      ).not.toBe('admise')
      const deux = "informe le conjoint et le créancier, puis l'héritier du conjoint ou du créancier"
      expect(await juge(deux, acte, lu('informe', 'conjoint ou du créancier'))).not.toBe('admise')
    })
    test('L512-5 : celui qui agit sans être tenu, et un objet lu par un pronom', async () => {
      const t = 'Les statuts de la banque déterminent le siège. Ils sont publiés.'
      const s = source(t)
      const g = segmenter(s)
      const [un] = g
      const d = (x: string) => ({ s: un?.id ?? '', t: x })
      const regle: Regle = {
        ...prime,
        genre: 'obligation',
        effet: d('Les statuts de la banque déterminent le siège'),
        acte: { verbe: d('déterminent'), objet: d('le siège'), acteur: d('Les statuts de la banque') },
        destinataire: null,
        si: null,
        sauf: [],
        calcul: null,
      }
      const p: Proposition = { ...base, faits: [], regles: [regle] }
      const lire = (personne: string | null, objet = 'le siège') =>
        confronterEssais(
          p,
          [
            {
              effet: regle.effet,
              situation: [],
              attendu: 'applicable',
              resultat: null,
              genre: 'obligation',
              personne: personne ? d(personne) : null,
              acte: { verbe: d('déterminent'), objet: d(objet), beneficiaire: null },
              pourquoi: '',
            },
          ],
          g,
        )[0]
      expect(lire('Les statuts de la banque')).toMatchObject({
        verdict: 'accord',
        confirme: ['genre', 'personne', 'acte'],
      })
      expect(lire('le siège')?.verdict).toBe('contraire')
      // Sans lecture de l'acteur, l'obligation n'est pas confirmée.
      const j = juger(regle, {
        proposition: p,
        diagnostics: [],
        analyse: await analyser(p),
        resultats: [lire(null)].flatMap((x) => x ?? []),
        catala: new Set([regle.cle]),
        rejete: () => true,
      })
      expect(j.motifs).toEqual(['aucun essai indépendant ne confirme la personne visée'])
      // « Ils » ne nomme rien : doute, pas contradiction.
      const pronom = { verbe: c('publie'), objet: c('les statuts') }
      expect(await juge('publie les statuts', pronom, lu('publie', 'les'))).toBe('a_eprouver')
    })
    test('pour un statut, l’objet est ce dont on parle', () => {
      const t =
        "Les dispositions s'appliquent au recouvrement. La révision prend effet le premier jour du mois."
      const g = segmenter(source(t))
      const verifier = (i: number, effet: string, acte: Record<string, string>) => {
        const d = (x: string) => ({ s: g[i]?.id ?? '', t: x })
        const r: Regle = {
          ...prime,
          genre: 'statut',
          effet: d(effet),
          acte: Object.fromEntries(
            Object.entries(acte).map(([k, v]) => [k, d(v)]),
          ) as unknown as Regle['acte'],
          destinataire: null,
          si: null,
          sauf: [],
          calcul: null,
        }
        return controlerRegles({ ...base, faits: [], regles: [r] }, source(t), g)
          .filter((x) => x.regle)
          .map((x) => x.message)
      }
      const articles = { verbe: "s'appliquent", objet: 'Les dispositions', beneficiaire: 'au recouvrement' }
      expect(verifier(0, "Les dispositions s'appliquent au recouvrement", articles)).toEqual([])
      const revision = { verbe: 'prend effet', objet: 'La révision', moment: 'le premier jour du mois' }
      expect(verifier(1, 'La révision prend effet le premier jour du mois', revision).join()).toContain(
        "la réponse n'en dépend pas",
      )
    })
    test('une réponse illisible n’est jamais lue comme « aucun » (circuit de lecture réel)', async () => {
      const s = source(`Le maire ${don}.`)
      const g = segmenter(s)
      // Le bénéficiaire est rangé à tort comme lieu : seule la seconde lecture peut le voir.
      const regle: Regle = {
        ...prime,
        genre: 'obligation',
        effet: c(don),
        acte: { verbe: c('délivre'), objet: c('une autorisation'), lieu: c('au commerçant') },
        destinataire: c('Le maire'),
        si: null,
        sauf: [],
        calcul: null,
      }
      const p: Proposition = { ...base, faits: [], regles: [regle] }
      const etatPour = async (acte: unknown, personne: unknown = c('Le maire')) => {
        const l = lireEssais({
          essais: [
            {
              effet: c(don),
              situation: [],
              attendu: 'applicable',
              resultat: null,
              genre: 'obligation',
              personne,
              acte,
            },
          ],
        })
        if (!l.ok) throw new Error(l.message)
        return juger(regle, {
          proposition: p,
          diagnostics: controlerRegles(p, s, g),
          analyse: await analyser(p),
          resultats: confronterEssais(p, l.valeur, g),
          catala: new Set([regle.cle]),
          rejete: () => true,
        }).etat
      }
      const lus = { verbe: c('délivre'), objet: c('une autorisation') }
      for (const beneficiaire of [{ t: 'au commerçant' }, 'au commerçant', undefined, {}, c('au commerçant')])
        expect([beneficiaire, await etatPour({ ...lus, beneficiaire })]).toEqual([beneficiaire, 'a_eprouver'])
      for (const acte of [null, undefined, 'délivre', { verbe: c('délivre') }])
        expect(await etatPour(acte)).toBe('a_eprouver')
      // Une personne mal citée rend l'essai illisible.
      expect(await etatPour({ ...lus, beneficiaire: null }, { t: 'Le maire' })).toBe('a_eprouver')
    })
    test('un essai abîmé garde son objection et ne confirme jamais (circuit de lecture réel)', async () => {
      const t = "L'employeur verse une aide au salarié de nuit."
      const s = source(t)
      const g = segmenter(s)
      const employeur = c("L'employeur")
      const regle: Regle = {
        ...prime,
        genre: 'obligation',
        effet: c('verse une aide au salarié de nuit'),
        acte: { verbe: c('verse'), objet: c('une aide'), beneficiaire: c('au salarié de nuit') },
        destinataire: employeur,
        si: null,
        sauf: [],
        calcul: null,
      }
      const p: Proposition = { ...base, faits: [], regles: [regle] }
      const bon = {
        effet: regle.effet,
        situation: [],
        attendu: 'applicable',
        resultat: null,
        genre: 'obligation',
        personne: employeur,
        acte: regle.acte,
      }
      const contre = {
        ...bon,
        attendu: 'non_applicable',
        situation: [{ cite: c('au salarié de nuit'), valeur: false }],
      }
      const analyse = await analyser(p)
      const diagnostics = controlerRegles(p, s, g)
      const etatPour = async (...essais: unknown[]) => {
        const l = lireEssais({ essais })
        if (!l.ok) throw new Error(l.message)
        expect(l.valeur).toHaveLength(essais.length)
        return juger(regle, {
          proposition: p,
          diagnostics,
          analyse,
          resultats: confronterEssais(p, l.valeur, g),
          catala: new Set([regle.cle]),
          rejete: rejeter(p, l.valeur, g, []),
        }).etat
      }
      expect(await etatPour(bon)).toBe('admise')
      expect(await etatPour(bon, contre)).toBe('contestee')
      // Relevé par OpenAI : il ne manque que « s » à la personne, et l'objection disparaissait.
      const sansS = { t: "L'employeur" }
      expect(await etatPour(bon, { ...contre, personne: sansS })).toBe('contestee')
      const NUIT = { t: 'au salarié de nuit' }
      const formes: [string, unknown[]][] = [
        ['effet', [{ t: 'verse une aide' }, null, undefined, 'verse']],
        [
          'situation',
          [
            'nuit',
            undefined,
            null,
            [{ cite: NUIT, valeur: false }],
            [{ cite: c('au salarié de nuit'), valeur: {} }],
            [null],
          ],
        ],
        ['attendu', ['unknown', undefined, null, true]],
        ['genre', ['obligatoire', undefined, null, {}]],
        ['personne', [sansS, undefined, "L'employeur", {}]],
        [
          'acte',
          [
            null,
            undefined,
            'verse',
            { verbe: 'verse' },
            { ...regle.acte, beneficiaire: NUIT },
            { verbe: c('verse'), objet: c('une aide') },
          ],
        ],
        ['resultat', [{ valeur: 1 }, true, []]],
        ['borne', [{ type: 'minimum' }, 'min', 3]],
      ]
      // Références bien formées, mais sans place dans le texte : segment inconnu, mots absents, rang impossible, mot coupé.
      const perdre = (x: { s: string; t: string }) => [
        { ...x, s: 'A99' },
        { ...x, t: `${x.t} absent` },
        { ...x, n: 9 },
        { ...x, t: x.t.slice(0, -1) },
      ]
      const { verbe, objet, beneficiaire } = regle.acte as {
        verbe: Citation
        objet: Citation
        beneficiaire: Citation
      }
      formes[0]?.[1].push(...perdre(regle.effet))
      formes[1]?.[1].push(...perdre(c('au salarié de nuit')).map((cite) => [{ cite, valeur: false }]))
      formes[4]?.[1].push(...perdre(employeur))
      formes[5]?.[1].push(
        ...perdre(verbe).map((x) => ({ verbe: x, objet, beneficiaire })),
        ...perdre(objet).map((x) => ({ verbe, objet: x, beneficiaire })),
        ...perdre(beneficiaire).map((x) => ({ verbe, objet, beneficiaire: x })),
      )
      const abimer = (e: object) =>
        formes.flatMap(([cle, l]) => l.map((v) => ({ cle, e: { ...e, [cle]: v } })))
      const muets = ['effet', 'situation', 'attendu']
      for (const { cle, e } of abimer(bon)) {
        // Seul, un essai favorable abîmé ne confirme rien, et n'invente aucune contradiction.
        expect([cle, e, await etatPour(e)]).toEqual([cle, e, 'a_eprouver'])
        // À côté d'un essai entier, il ne contredit pas. S'il est d'accord avec la règle, un détail abîmé ne la retient pas non plus.
        const avec = await etatPour(bon, e)
        expect([cle, e, avec]).toEqual([cle, e, muets.includes(cle) ? avec : 'admise'])
        expect(avec).not.toBe('contestee')
      }
      // Une objection abîmée retient la règle, et la conteste quand ce qu'elle dit reste lisible.
      for (const { cle, e } of abimer(contre))
        expect([cle, e, await etatPour(bon, e)]).toEqual([
          cle,
          e,
          muets.includes(cle) ? 'a_eprouver' : 'contestee',
        ])
      // Relevé par OpenAI : deux essais abîmés ne se complètent pas, quels que soient les champs.
      const favorables = formes.flatMap(([cle, l]) => [l[0], l.at(-1)].map((v) => ({ ...bon, [cle]: v })))
      for (const x of favorables) for (const y of favorables) expect(await etatPour(x, y)).toBe('a_eprouver')
      expect(await etatPour(bon, null)).toBe('a_eprouver')
      // Une citation bien formée mais absente du texte ne confirme rien et retient la règle.
      expect(await etatPour(bon, { ...contre, effet: c('verse une prime') })).toBe('a_eprouver')
    }, 60_000)
    test('la négation de l’acte et le possessif se comparent', async () => {
      const nie = 'peut ne pas transmettre le dossier'
      const objet = c('le dossier')
      const [sans, avec] = [c('transmettre'), c('peut ne pas transmettre')]
      // Une règle qui oublie la négation est refusée ; un essai qui l'oublie ne confirme rien.
      expect(await juge(nie, { verbe: sans, objet }, lu('peut ne pas transmettre', 'le dossier'))).toBe(
        'refusee',
      )
      expect(await juge(nie, { verbe: avec, objet }, lu('transmettre', 'le dossier'))).toBe('a_eprouver')
      expect(await juge(nie, { verbe: avec, objet }, lu('peut ne pas transmettre', 'le dossier'))).toBe(
        'admise',
      )
      const sien = 'transmet son dossier au greffe'
      const acte = (o: string) => ({ verbe: c('transmet'), objet: c(o), beneficiaire: c('au greffe') })
      expect(await juge(sien, acte('dossier'), lu('transmet', 'son dossier', 'au greffe'))).not.toBe('admise')
      expect(await juge(sien, acte('son dossier'), lu('transmet', 'dossier', 'au greffe'))).not.toBe('admise')
      expect(await juge(sien, acte('son dossier'), lu('transmet', 'son dossier', 'au greffe'))).toBe('admise')
    })
    test('« ne … que », « seul », « sans » : un opérateur sans rôle, ou lu d’un seul côté, ne passe pas', async () => {
      const t = 'ne peut transmettre que le dossier'
      const [verbe, objet] = [c('ne peut transmettre'), c('le dossier')]
      const complet = { verbe, objet: c('que le dossier') }
      expect(await juge(t, { verbe, objet }, lu('ne peut transmettre que', 'le dossier'))).toBe('refusee')
      expect(await juge(t, complet, lu('ne peut transmettre', 'le dossier'))).toBe('a_eprouver')
      expect(await juge(t, complet, lu('ne peut transmettre', 'que le dossier'))).toBe('admise')
      // Rattaché au verbe par l'un, à l'objet par l'autre : la même place dans le texte.
      expect(await juge(t, complet, lu('ne peut transmettre que', 'le dossier'))).toBe('admise')
      for (const [suite, v, o, oubli, etat] of [
        ['transmet seulement le dossier', 'transmet', 'seulement le dossier', 'le dossier', 'admise'],
        ['transmet le seul dossier', 'transmet', 'le seul dossier', 'dossier', 'admise'],
        // Relu à l'identique, mais « sans délai » n'est pas un objet : la réponse l'ignore.
        ['transmet le dossier sans délai', 'transmet', 'le dossier sans délai', 'le dossier', 'reservee'],
      ] as const) {
        const acte = { verbe: c(v), objet: c(o) }
        expect([suite, await juge(suite, acte, lu(v, o))]).toEqual([suite, etat])
        expect([suite, await juge(suite, acte, lu(v, oubli))]).toEqual([suite, 'a_eprouver'])
        expect([suite, await juge(suite, { ...acte, objet: c(oubli) }, lu(v, o))]).toEqual([suite, 'refusee'])
      }
    })
    test('un second acte caché dans l’objet n’est pas confirmé, quel que soit celui que l’essai lit', async () => {
      const suite = 'délivre une autorisation et remet au préfet le dossier'
      const acte = { verbe: c('délivre'), objet: c('une autorisation et remet au préfet le dossier') }
      expect(await juge(suite, acte, lu('délivre', 'une autorisation'))).toBe('a_eprouver')
      expect(await juge(suite, acte, lu('remet', 'le dossier', 'au préfet'))).toBe('contestee')
    })
  })

  test('l’exemple donné à l’auteur respecte ses propres règles', () => {
    const texte = /Exemple\. A1 : « (.*?) » \(/.exec(PROPOSER)?.[1] ?? ''
    const lu = lireProposition(JSON.parse(PROPOSER.slice(PROPOSER.lastIndexOf('\n{"segments"') + 1)))
    if (!lu.ok) throw new Error(lu.message)
    const s = source(texte)
    expect(controlerRegles(lu.valeur, s, segmenter(s))).toEqual([])
  })
})

/** Relecture de #1671 par Dot : ces règles étaient admises alors que la réponse ignorait une partie du texte cité. */
describe('ce que la réponse ne regarde pas (relecture de #1671)', () => {
  const c = (t: string) => ({ s: 'A1', t })
  const regle = (effet: string, acte: Record<string, string>, x: Partial<Regle> = {}): Regle => ({
    ...prime,
    cle: 'r',
    genre: 'obligation',
    effet: c(effet),
    acte: Object.fromEntries(Object.entries(acte).map(([k, t]) => [k, c(t)])) as unknown as Regle['acte'],
    destinataire: null,
    si: null,
    sauf: [],
    calcul: null,
    ...x,
  })
  const releves = (texte: string, r: Regle, faits: [string, string][] = []) => {
    const t = source(texte)
    return controlerRegles(
      {
        segments: [{ s: 'A1', statut: 'regle', motif: '' }],
        faits: faits.map(([id, m]) => ({ id, cite: c(m), nature: 'oui_non' as const })),
        regles: [r],
      },
      t,
      segmenter(t),
    ).map((d) => d.code)
  }
  const pv = "Le président proclame les résultats, dès l'établissement du procès-verbal."
  const proclame = { verbe: 'proclame', objet: 'les résultats' }
  const president = { destinataire: c('Le président') }

  test('R766-28 : un déclencheur cité comme moment est signalé, le même en condition est calculé', () => {
    const des = "dès l'établissement du procès-verbal"
    expect(
      releves(pv, regle(`proclame les résultats, ${des}`, { ...proclame, moment: des }, president)),
    ).toEqual(['NON_CALCULE'])
    expect(
      releves(pv, regle('proclame les résultats', proclame, { ...president, si: { vrai: 'pv' } }), [
        ['pv', des],
      ]),
    ).toEqual([])
  })
  test('un délai rangé dans un autre rôle est signalé aussi', () => {
    const t = 'Le versement est effectué dans un délai raisonnable.'
    for (const role of ['moment', 'maniere', 'lieu'])
      expect(
        releves(
          t,
          regle(t.slice(0, -1), {
            verbe: 'est effectué',
            objet: 'Le versement',
            [role]: 'dans un délai raisonnable',
          }),
        ),
      ).toEqual(['NON_CALCULE'])
    expect(
      releves(
        t,
        regle(t.slice(0, -1), {
          verbe: 'est effectué',
          objet: 'Le versement est effectué dans un délai raisonnable',
        }),
      ),
    ).not.toEqual([])
  })
  test('un lieu qui restreint est signalé, un lieu universel ne l’est pas', () => {
    for (const [lieu, attendu] of [
      ['dans les communes de montagne', ['NON_CALCULE']],
      ['dans chaque département', []],
    ] as const)
      expect(
        releves(
          `Une aide est versée ${lieu}.`,
          regle(`Une aide est versée ${lieu}`, { verbe: 'est versée', objet: 'Une aide', lieu }),
        ),
      ).toEqual([...attendu])
  })
  test('la manière d’agir décrit l’acte exigé : elle ne réserve pas la règle', () =>
    expect(
      releves(
        'Le modèle est fixé par arrêté.',
        regle('Le modèle est fixé par arrêté', {
          verbe: 'est fixé',
          objet: 'Le modèle',
          maniere: 'par arrêté',
        }),
      ),
    ).toEqual([]))
  test('R246-1 : une assimilation au participe ne devient pas une règle générale', () => {
    const t = "Ces dispositions s'appliquent au recouvrement, le débiteur étant assimilé à l'employeur."
    const r = regle(
      "le débiteur étant assimilé à l'employeur",
      { verbe: 'étant assimilé', objet: 'le débiteur', beneficiaire: "à l'employeur" },
      { genre: 'statut' },
    )
    expect(releves(t, r)).toContain('PORTEE_PERDUE')
  })
  test('R246-1 (#1672) : une portée que la règle ne cite pas la réserve quand même', () => {
    const t = "Pour l'application de ces articles, le débiteur est assimilé à un employeur."
    const acte = { verbe: 'est assimilé', objet: 'le débiteur', beneficiaire: 'à un employeur' }
    const effet = 'le débiteur est assimilé à un employeur'
    const r = (x: Partial<Regle> = {}) => regle(effet, acte, { genre: 'statut', ...x })
    expect(releves(t, r())).toContain('NON_CALCULE')
    expect(
      releves(t, r({ si: { vrai: 'champ' } }), [['champ', "Pour l'application de ces articles"]]),
    ).toEqual([])
    // Une autre phrase a sa propre portée.
    expect(
      releves(
        `${t} Le délai est prorogé.`,
        regle('Le délai est prorogé', { verbe: 'est prorogé', objet: 'Le délai' }),
      ),
    ).not.toContain('NON_CALCULE')
  })
  test('L512-5 : l’agrément est exigé avant l’acte, il n’oblige pas à agir', () => {
    const t = "Les statuts sont modifiés après agrément de l'organe central."
    const acte = { verbe: 'sont modifiés', objet: 'Les statuts' }
    const apres = "après agrément de l'organe central"
    const si = { si: { vrai: 'agrement' } }
    expect(releves(t, regle('Les statuts sont modifiés', acte, si), [['agrement', apres]])).toEqual([
      'PREALABLE',
    ])
    // Une faculté ouverte par un avis est bien conditionnée par lui.
    const peut = "Le préfet peut fermer l'établissement après avis de la commission."
    const ferme = regle(
      "peut fermer l'établissement",
      { verbe: 'peut fermer', objet: "l'établissement" },
      { genre: 'faculte', destinataire: c('Le préfet'), si: { vrai: 'avis' } },
    )
    expect(releves(peut, ferme, [['avis', 'après avis de la commission']])).toEqual([])
  })
  // Relecture de #1673 par Dot, SHA 04ab9cb58.
  test('R131-44 : omettre le délai ne fait pas admettre la règle', () => {
    const texte = 'Les réponses doivent être conservées pendant deux ans.'
    const t = source(texte)
    const acte = { verbe: 'doivent être conservées', objet: 'Les réponses' }
    const conserver = regle('Les réponses doivent être conservées', acte)
    const duree: Regle = {
      ...conserver,
      cle: 'duree',
      genre: 'valeur',
      effet: c('Les réponses doivent être conservées pendant deux ans'),
      acte: null,
      calcul: { mesure: c('deux ans') },
      borne: 'exacte',
    }
    const l = controlerRegles(
      { segments: [{ s: 'A1', statut: 'regle', motif: '' }], faits: [], regles: [conserver, duree] },
      t,
      segmenter(t),
    )
    expect(l.filter((d) => d.regle === 'r').map((d) => d.code)).toContain('NON_CALCULE')
    expect(l.filter((d) => d.regle === 'duree')).toEqual([])
  })
  test('un moment omis est relevé aussi hors de la proposition, dans la même phrase', () => {
    expect(releves(pv, regle('proclame les résultats', proclame, president))).toContain('NON_CALCULE')
    const tete = 'Avant le vote, le président proclame les résultats.'
    const r = regle('proclame les résultats', proclame, { destinataire: c('le président') })
    expect(releves(tete, r)).toContain('NON_CALCULE')
  })
  test('« avantage » n’est pas « avant »', () => {
    for (const objet of ['un avantage', 'des avantages', 'un avantage durable'])
      expect(
        releves(
          `Le salarié reçoit ${objet}.`,
          regle(
            `reçoit ${objet}`,
            { verbe: 'reçoit', objet },
            { genre: 'droit', destinataire: c('Le salarié') },
          ),
        ),
      ).toEqual([])
    const t = "Une aide est versée jusqu'au départ."
    const acte = { verbe: 'est versée', objet: 'Une aide', moment: "jusqu'au départ" }
    expect(releves(t, regle("Une aide est versée jusqu'au départ", acte))).toEqual(['NON_CALCULE'])
  })
  test('« chaque commune de montagne » n’est pas partout', () => {
    for (const lieu of ['dans chaque commune de montagne', 'dans toute zone humide'])
      expect(
        releves(
          `Une aide est versée ${lieu}.`,
          regle(`Une aide est versée ${lieu}`, { verbe: 'est versée', objet: 'Une aide', lieu }),
        ),
      ).toEqual(['NON_CALCULE'])
  })
  test('« après autorisation » : la règle est réservée, pas refusée', () => {
    const t = 'Après autorisation, le maire informe les habitants.'
    const r = regle(
      'informe les habitants',
      { verbe: 'informe', objet: 'les habitants' },
      { destinataire: c('le maire'), si: { vrai: 'accord' } },
    )
    expect(releves(t, r, [['accord', 'Après autorisation']])).toEqual(['PREALABLE'])
  })
  test('deux actes d’une même proposition ne se réservent pas l’un l’autre', () => {
    const t = source('Le rachat est annulé et les versements sont remboursés.')
    const l = controlerRegles(
      {
        segments: [{ s: 'A1', statut: 'regle', motif: '' }],
        faits: [],
        regles: [
          { ...regle('Le rachat est annulé', { verbe: 'est annulé', objet: 'Le rachat' }), cle: 'a' },
          {
            ...regle('les versements sont remboursés', { verbe: 'sont remboursés', objet: 'les versements' }),
            cle: 'b',
          },
        ],
      },
      t,
      segmenter(t),
    )
    expect(l).toEqual([])
  })
  // Seconde relecture de #1673 par Dot, SHA 107000e55 : aucune liste de tournures ne suffit.
  test('un délai après une virgule, porté par une valeur, réserve l’obligation', () => {
    const texte = 'Le maire notifie la décision, sous trois jours.'
    const t = source(texte)
    const acte = { verbe: 'notifie', objet: 'la décision' }
    const notifier = regle('notifie la décision', acte, { destinataire: c('Le maire') })
    const delai: Regle = {
      ...notifier,
      cle: 'delai',
      genre: 'valeur',
      effet: c('sous trois jours'),
      destinataire: null,
      acte: null,
      calcul: { mesure: c('trois jours') },
      borne: 'maximum',
    }
    const l = controlerRegles(
      { segments: [{ s: 'A1', statut: 'regle', motif: '' }], faits: [], regles: [notifier, delai] },
      t,
      segmenter(t),
    )
    expect(l.filter((d) => d.regle === 'r').map((d) => d.code)).toEqual(['NON_CALCULE'])
  })
  test('aucun mot libre de la phrase, quelle que soit la tournure', () => {
    for (const suite of [
      ', sous trois jours',
      ', en hiver',
      ' ; ce, au plus vite',
      ', au vu du dossier',
      ', à Mayotte',
      ' à 10 %',
    ])
      expect(
        releves(
          `Le maire notifie la décision${suite}.`,
          regle(
            'notifie la décision',
            { verbe: 'notifie', objet: 'la décision' },
            { destinataire: c('Le maire') },
          ),
        ),
      ).toContain('NON_CALCULE')
  })
  test('« dans ce cas » renvoie à une condition que la règle doit porter', () => {
    const r = (si: Regle['si'] = null) =>
      regle(
        'notifie la décision',
        { verbe: 'notifie', objet: 'la décision' },
        { destinataire: c('le maire'), si },
      )
    for (const tete of [
      'Dans ce cas',
      'Dans tous les autres cas',
      'En pareil cas',
      'À ce titre',
      'Dans cette hypothèse',
    ]) {
      const t = `${tete}, le maire notifie la décision.`
      expect(releves(t, r())).toContain('NON_CALCULE')
      expect(releves(t, r({ vrai: 'cas' }), [['cas', tete]])).toEqual([])
    }
  })
  test('un déclencheur calculé à moitié ne suffit pas', () => {
    const t = 'Le maire informe les habitants après réception du dossier complet.'
    const r = (x: Record<string, string>): Regle =>
      regle(
        x.maniere ? t.slice('Le maire '.length, -1) : 'informe les habitants',
        { verbe: 'informe', objet: 'les habitants', ...x },
        { destinataire: c('Le maire'), si: { vrai: 'recu' } },
      )
    expect(releves(t, r({ maniere: 'du dossier complet' }), [['recu', 'après réception']])).toContain(
      'NON_CALCULE',
    )
    expect(releves(t, r({}), [['recu', 'après réception']])).toContain('NON_CALCULE')
    expect(releves(t, r({}), [['recu', 'après réception du dossier complet']])).toEqual([])
  })
  test('#1672 : le point de « L. 243-4 » ne coupe pas la portée', () => {
    const portee = "Pour l'application de l'article L. 243-4"
    const t = `${portee}, le débiteur est assimilé à un employeur.`
    const acte = { verbe: 'est assimilé', objet: 'le débiteur', beneficiaire: 'à un employeur' }
    for (const x of [acte, { ...acte, maniere: portee }])
      expect(releves(t, regle('le débiteur est assimilé à un employeur', x, { genre: 'statut' }))).toContain(
        'NON_CALCULE',
      )
  })
  test('une condition rangée dans la manière réserve la règle ; la forme de l’acte, non', () => {
    for (const [maniere, libre] of [
      ["par arrêté du ministre chargé de l'action sociale", true],
      ["par décret en Conseil d'Etat", true],
      ['en public', true],
      ['par arrêté dans les trois mois', false],
      ['par arrêté sous huitaine', false],
      ['en montagne', false],
      ['au profit des seuls agents titulaires', false],
    ] as const)
      expect(
        releves(
          `Le modèle est fixé ${maniere}.`,
          regle(`Le modèle est fixé ${maniere}`, { verbe: 'est fixé', objet: 'Le modèle', maniere }),
        ).includes('NON_CALCULE'),
      ).toBe(!libre)
  })
  // Troisième relecture de #1673 par Dot, SHA ea921a1f9 : un rôle ne peut pas contenir autre chose que son type.
  test('un délai ou un déclencheur caché dans le verbe, l’objet ou la personne réserve la règle', () => {
    for (const [verbe, objet, personne] of [
      ['informe après réception', 'les habitants', 'Le maire'],
      ['informe sans délai', 'les habitants', 'Le maire'],
      ['informe immédiatement', 'les habitants', 'Le maire'],
      ['informe', 'les habitants en hiver', 'Le maire'],
      ['informe', 'les habitants sans délai', 'Le maire'],
      ['informe', 'les habitants', 'Le maire qui a reçu le dossier'],
      ['informe', 'les habitants', 'Le maire dans les communes de montagne'],
    ] as const) {
      const t = `${personne} ${verbe} ${objet}.`
      expect(
        releves(t, regle(`${verbe} ${objet}`, { verbe, objet }, { destinataire: c(personne) })),
      ).toContain('NON_CALCULE')
    }
  })
  test('un verbe avec ses auxiliaires, un nom avec ses compléments : rien à signaler', () => {
    for (const verbe of [
      'informe',
      'doit informer',
      'ne peut pas informer',
      'est tenu',
      'cessent d’avoir effet',
      'prend effet',
    ])
      expect(groupeVerbal(verbe)).toBe(true)
    for (const verbe of ['est', 'informe et notifie', 'informe, notifie', 'est informé par lettre'])
      expect(groupeVerbal(verbe)).toBe(false)
    for (const nom of [
      "les modalités d'application du présent chapitre",
      'le siège, la circonscription territoriale et la durée de la société',
      "les règlements prévus à l'article L. 371-12",
      'au salarié',
      "à l'égard de la ou des caisses",
      'les deux parties et tous les membres de la commission',
      'le montant de la pension et la durée du séjour',
    ])
      expect(groupeNominal(nom)).toBe(true)
    for (const nom of [
      'la décision dont il est saisi sous trois jours',
      'la proportion dans laquelle chacun contribue',
      'la décision à Mayotte',
      'la décision le lendemain',
      'le rapport chaque année',
      "l'avis deux fois",
      'les habitants au printemps',
      "les habitants jusqu'au départ",
    ])
      expect(groupeNominal(nom)).toBe(false)
  })
  test('#1672 : « art. L. », « chap. II », et aucune assimilation sans champ', () => {
    for (const renvoi of ["l'art. L. 243-4", 'du chap. II', "l'art. R243-4", 'la sect. IV']) {
      const portee = `Pour l'application de ${renvoi}`
      const t = `${portee}, le débiteur est assimilé à un employeur.`
      const acte = { verbe: 'est assimilé', objet: 'le débiteur', beneficiaire: 'à un employeur' }
      const r = regle(
        'le débiteur est assimilé à un employeur',
        { ...acte, maniere: portee },
        { genre: 'statut' },
      )
      expect(releves(t, r)).toContain('NON_CALCULE')
      expect(phrase(t, { debut: t.indexOf('le débiteur'), fin: t.length - 1 })).toEqual({
        debut: 0,
        fin: t.length,
      })
    }
    const seul = 'Le débiteur est assimilé à un employeur.'
    const acte = { verbe: 'est assimilé', objet: 'Le débiteur', beneficiaire: 'à un employeur' }
    expect(releves(seul, regle(seul.slice(0, -1), acte, { genre: 'statut' }))).toEqual(['NON_CALCULE'])
  })
  // Quatrième relecture de #1673 par Dot, SHA bf8bf42d2.
  test('un groupe nominal rangé dans un rôle que personne ne relit ne compte pas', () => {
    const t = 'Le maire informe les habitants après réception du dossier complet.'
    const r = (x: Record<string, string>, y: Partial<Regle> = {}) =>
      regle(
        t.slice('Le maire '.length, -1),
        { verbe: 'informe', objet: 'les habitants', ...x },
        { destinataire: c('Le maire'), si: { vrai: 'recu' }, ...y },
      )
    expect(releves(t, r({ acteur: 'du dossier complet' }), [['recu', 'après réception']])).toContain(
      'NON_CALCULE',
    )
    expect(
      releves(t, r({ acteur: 'Le maire' }, { destinataire: null }), [
        ['recu', 'après réception du dossier complet'],
      ]),
    ).toEqual([])
    // Pour un droit ou un statut, l'essayeur ne relit pas l'acteur non plus.
    for (const genre of ['droit', 'statut'] as const)
      expect(
        releves(
          "L'employeur verse une aide.",
          regle(
            "L'employeur verse une aide",
            { verbe: 'verse', objet: 'une aide', acteur: "L'employeur" },
            { genre },
          ),
        ),
      ).toEqual(['NON_CALCULE'])
  })
  test('une règle dont seul le moment n’est pas calculé est réservée, jamais admise', () => {
    const r = regle('x', {})
    const pieces = {
      proposition: { segments: [], faits: [], regles: [r] },
      diagnostics: [{ code: 'NON_CALCULE', message: 'm', regle: 'r' }],
      analyse: { mortes: [], sans_frein: [], indecises: [], anomalies: [] },
      resultats: [
        {
          essai: 0,
          verdict: 'accord',
          sens: 'applicable',
          regles: ['r'],
          confirme: ['genre', 'acte', 'personne'],
          doute: [],
          ignores: [],
          detail: '',
          donnees: {},
        },
      ],
      catala: new Set(['r']),
      rejete: () => true,
    } as unknown as Parameters<typeof juger>[1]
    expect(juger(r, pieces)).toEqual({ cle: 'r', etat: 'reservee', motifs: ['NON_CALCULE : m'] })
    expect(juger(r, { ...pieces, diagnostics: [{ code: 'PREALABLE', message: 'm', regle: 'r' }] }).etat).toBe(
      'reservee',
    )
    expect(juger(r, { ...pieces, diagnostics: [] }).etat).toBe('admise')
  })
})
