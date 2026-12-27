import { describe, expect, test } from 'bun:test'
import { domaine, situations } from './alterations.ts'
import { CONTEXTE, EXEMPLES, type Exemple } from './exemples.ts'
import type { Document, Expression, Noeud } from './format.ts'
import {
  alterer,
  type Contexte,
  type ContexteLu,
  ecrireQ,
  interroger,
  lire,
  lireContexte,
  type Observation,
  type Question,
} from './index.ts'
import { ajouterMois, ecrireJour, lireJour, lireQ, q } from './nombre.ts'
import type { VersionSituee } from './question.ts'

const poserA = (d: Document, question: unknown, contexte = CONTEXTE) => interroger(d, question, contexte)
const { chequier, rachat, retraite, statuts, suppleants, impot } = EXEMPLES
const le = (date: string | null): Observation => ({ etat: 'survenu', date })
const jamais: Observation = { etat: 'non_survenu' }
const envisage: Observation = { etat: 'envisage' }
const demander = (
  e: Exemple,
  noeud: string,
  faits: Question['faits'],
  { au = '2026-12-31', disposition = null }: { au?: string; disposition?: Question['disposition'] } = {},
) => {
  const r = poserA(e.document, { droit: '2026-12-27', au, disposition, faits }).get(noeud)
  if (!r) throw new Error(noeud)
  return r
}
const conformite = (...a: Parameters<typeof demander>) => {
  const r = demander(...a)
  return [r.applicabilite, r.conformite]
}
const defauts = (d: unknown, e: Exemple): string => {
  const l = lire(d, e.sources)
  return l.ok ? '' : l.defauts.join(' | ')
}
/** Copie d'un document, une chose changée. */
const changer = (e: Exemple, f: (d: Document) => void): Document => {
  const d = structuredClone(e.document)
  f(d)
  return d
}

describe('les six exemples', () => {
  test('sont lus sans défaut', () => {
    for (const e of Object.values(EXEMPLES)) expect([e.nom, defauts(e.document, e)]).toEqual([e.nom, ''])
  })
  test('survivent à un aller-retour en JSON', () => {
    for (const e of Object.values(EXEMPLES))
      expect(lire(JSON.parse(JSON.stringify(e.document)), e.sources).ok).toBe(true)
  })
})

describe('préalable à un acte : tableau d’ARCHITECTURE-IR', () => {
  for (const [e, noeud, a, b, champ] of [
    [
      chequier,
      'interroger_avant',
      'interrogation_faite',
      'delivrance',
      { titulaire_du_compte: { valeur: 'nouveau' } },
    ],
    [statuts, 'agrement_prealable', 'agrement_donne', 'statuts_modifies', {}],
  ] as const)
    test(e.nom, () => {
      const c = (x: Question['faits']) => demander(e, noeud, { ...champ, ...x })
      expect(c({ [a]: jamais, [b]: jamais }).conformite).toBe('non_pertinent')
      expect(c({ [a]: le('2026-01-01'), [b]: jamais }).conformite).toBe('non_pertinent')
      expect(c({ [a]: le('2026-01-01'), [b]: le('2026-01-02') }).conformite).toBe('conforme')
      expect(c({ [a]: le('2026-01-03'), [b]: le('2026-01-02') }).conformite).toBe('non_conforme')
      expect(c({ [a]: jamais, [b]: le('2026-01-02') }).conformite).toBe('non_conforme')
      expect(c({ [a]: le(null), [b]: le('2026-01-02') }).conformite).toBe('indetermine')
      // Le même jour, l'ordre n'est pas connu.
      expect(c({ [a]: le('2026-01-02'), [b]: le('2026-01-02') }).conformite).toBe('indetermine')
      // Une délivrance inconnue n'est pas une absence.
      expect(c({ [a]: jamais }).conformite).toBe('indetermine')
      const projet = c({ [a]: jamais, [b]: envisage })
      expect([projet.conformite, projet.prealable]).toEqual(['non_pertinent', 'non_satisfait'])
      expect(c({ [a]: le('2026-01-01'), [b]: envisage }).prealable).toBe('satisfait')
      expect(c({ [b]: envisage }).prealable).toBe('indetermine')
    })
  test('un ancien titulaire est hors du champ, un titulaire inconnu laisse la question ouverte', () => {
    const faits = { interrogation_faite: jamais, delivrance: le('2026-01-02') }
    expect(
      conformite(chequier, 'interroger_avant', { ...faits, titulaire_du_compte: { valeur: 'ancien' } }),
    ).toEqual(['hors_champ', 'non_pertinent'])
    expect(conformite(chequier, 'interroger_avant', faits)).toEqual(['indetermine', 'indetermine'])
  })
  test('acte à deux objets : un manquement certain l’emporte, un objet inconnu laisse la question ouverte', () => {
    const d = changer(statuts, (x) => {
      const n = x.noeuds[1]
      if (n && 'acte' in n) n.acte.objets.push({ concept: 'siege', accompli: 'siege_determine' })
    })
    const c = (agrement: Observation, siege?: Observation) =>
      poserA(d, {
        droit: '2026-12-27',
        au: '2026-12-31',
        disposition: null,
        faits: {
          agrement_donne: agrement,
          statuts_modifies: le('2026-01-02'),
          ...(siege ? { siege_determine: siege } : {}),
        },
      }).get('agrement_prealable')?.conformite
    expect(c(jamais, jamais)).toBe('non_conforme')
    expect(c(jamais)).toBe('non_conforme')
    expect(c(le('2026-01-01'), jamais)).toBe('conforme')
    expect(c(le('2026-01-01'), le('2025-12-31'))).toBe('non_conforme')
    expect(c(le('2026-01-01'))).toBe('indetermine')
  })
  test('L512-5 : l’agrément seul ne crée aucun devoir', () => {
    const r = demander(statuts, 'agrement_prealable', {
      agrement_donne: le('2026-01-01'),
      statuts_modifies: jamais,
    })
    expect([r.conformite, r.decision.startsWith('prealable')]).toEqual(['non_pertinent', true])
  })
})

describe('D634-2-4 : le délai change la réponse', () => {
  const verser = (n: Observation | null, v: Observation | null, au?: string) => {
    const r = demander(
      rachat,
      'verser',
      { ...(n ? { notification: n } : {}), ...(v ? { versement_effectue: v } : {}) },
      au ? { au } : {},
    )
    return [r.applicabilite, r.conformite, r.echeance]
  }
  test('avant, au terme et après', () => {
    expect(verser(le('2026-01-01'), le('2026-02-02'))).toEqual(['applicable', 'conforme', '2026-04-01'])
    expect(verser(le('2026-01-01'), le('2026-04-01'))[1]).toBe('conforme')
    expect(verser(le('2026-01-01'), le('2026-04-02'))[1]).toBe('non_conforme')
    expect(verser(le('2026-01-01'), le('2026-05-02'))[1]).toBe('non_conforme')
  })
  test('rien n’est versé : pas encore exigible, puis non conforme', () => {
    expect(verser(le('2026-01-01'), jamais, '2026-04-01')[1]).toBe('pas_encore_exigible')
    expect(verser(le('2026-01-01'), jamais, '2026-04-02')[1]).toBe('non_conforme')
  })
  test('notification inconnue, sans date ou absente', () => {
    expect(verser(null, le('2026-02-02'))).toEqual(['indetermine', 'indetermine', null])
    expect(verser(le(null), le('2026-02-02'))).toEqual(['applicable', 'indetermine', null])
    expect(verser(jamais, le('2026-02-02'))).toEqual(['non_applicable', 'non_pertinent', null])
  })
  test('versement inconnu, sans date, ou antérieur au départ', () => {
    expect(verser(le('2026-01-01'), null)[1]).toBe('indetermine')
    // Le versement a peut-être eu lieu avant la notification : même avant le terme, sa date compte.
    expect(verser(le('2026-01-01'), le(null), '2026-03-01')[1]).toBe('indetermine')
    expect(verser(le('2026-01-01'), le(null))[1]).toBe('indetermine')
    expect(verser(le('2026-01-01'), le('2025-12-30'))[1]).toBe('indetermine')
  })
  test('un mois civil : du 30 novembre, trois mois mènent au dernier jour de février', () => {
    expect(verser(le('2025-11-30'), jamais)[2]).toBe('2026-02-28')
    expect(ecrireJour(ajouterMois(lireJour('2024-01-31') ?? 0, 1))).toBe('2024-02-29')
  })
  test('un remboursement dont le texte ne fixe pas le terme n’est jamais dit en retard', () => {
    const cotisations_du_rachat = { valeur: 'non_versees_en_totalite' }
    expect(conformite(rachat, 'rembourser', { cotisations_du_rachat, remboursement: jamais })).toEqual([
      'applicable',
      'indetermine',
    ])
    expect(
      conformite(rachat, 'rembourser', { cotisations_du_rachat, remboursement: le('2026-01-01') })[1],
    ).toBe('conforme')
  })
})

describe('R131-44 : conserver deux ans', () => {
  const garder = (r: string, d: Observation) =>
    demander(chequier, 'conserver', { reponse_recue: le(r), conservation: le(r), destruction: d }).conformite
  test('la destruction avant le terme est un manquement, pas après', () => {
    expect(garder('2024-06-01', le('2026-05-31'))).toBe('non_conforme')
    expect(garder('2024-06-01', le('2026-06-01'))).toBe('conforme')
    expect(garder('2026-06-01', jamais)).toBe('conforme_a_ce_jour')
    expect(garder('2024-06-01', jamais)).toBe('conforme')
    expect(garder('2026-06-01', le(null))).toBe('non_conforme')
    expect(garder('2024-06-01', le(null))).toBe('indetermine')
  })
  test('une conservation commencée en retard, ou à une date inconnue, ne prouve pas deux ans', () => {
    const c = (conservation: Observation) =>
      demander(chequier, 'conserver', { reponse_recue: le('2024-06-01'), conservation, destruction: jamais })
        .conformite
    expect(c(le('2024-06-01'))).toBe('conforme')
    expect(c(le('2026-06-01'))).toBe('indetermine')
    expect(c(le(null))).toBe('indetermine')
    expect(c(jamais)).toBe('non_conforme')
  })
})

describe('L512-5 : un élément manque, ou tous', () => {
  const contenu = (x: Question['faits']) =>
    demander(statuts, 'contenu', { statuts_adoptes: le('2026-01-01'), ...x }).conformite
  const [s, c, d] = ['siege_determine', 'circonscription_determinee', 'duree_determinee']
  test('trois éléments exigés ensemble', () => {
    const la = le('2026-01-01')
    expect(contenu({ [s as string]: la, [c as string]: la, [d as string]: la })).toBe('conforme')
    expect(contenu({ [s as string]: la, [c as string]: la, [d as string]: jamais })).toBe('non_conforme')
    expect(contenu({ [s as string]: la, [c as string]: la })).toBe('indetermine')
    // Un manque certain suffit, même si le reste est inconnu.
    expect(contenu({ [d as string]: jamais })).toBe('non_conforme')
  })
})

describe('R246-1 : une assimilation ne vaut que dans son champ', () => {
  const dans = (article: string | null, code = 'CSS') =>
    demander(retraite, 'debiteur_employeur', {}, { disposition: article === null ? null : { code, article } })
      .applicabilite
  test('article cité, étranger, ou non dit', () => {
    expect(dans('R243-59')).toBe('applicable')
    expect(dans('L311-3')).toBe('hors_champ')
    expect(dans('L243-4', 'CT')).toBe('hors_champ')
    expect(dans(null)).toBe('indetermine')
    expect(demander(retraite, 'debiteur_employeur', {}).decision).toBe('debiteur assimilé à employeur')
  })
  test('« L. 243-4 à L. 243-6 » comprend L243-5, pas l’article inséré après la borne', () => {
    for (const x of ['L243-4', 'L243-5', 'L243-6']) expect([x, dans(x)]).toEqual([x, 'applicable'])
    expect(dans('L243-6-1')).toBe('hors_champ')
  })
  test('la place d’un article vient de LEGI ; une division sans sa partie laisse la question ouverte', () => {
    // Section 4 du chapitre 3, et chapitre 4 : ces divisions existent dans les deux parties du code.
    for (const x of ['L243-7', 'R243-60', 'L244-1']) expect([x, dans(x)]).toEqual([x, 'indetermine'])
    // Un article que LEGI ne situe pas n'est ni dedans, ni dehors.
    expect(dans('L243-99')).toBe('indetermine')
  })
  test('la partie dite tranche, et elle doit se lire', () => {
    const d = changer(retraite, (x) => {
      const c = x.noeuds[0]?.champ[0]
      if (c?.genre === 'dispositions')
        for (const v of c.liste) if (v.genre === 'division') v.partie = 'legislative'
    })
    const r = (article: string) =>
      poserA(d, {
        droit: '2026-12-27',
        au: '2026-12-27',
        disposition: { code: 'CSS', article },
        faits: {},
      }).get('debiteur_employeur')?.applicabilite
    expect([r('L244-1'), r('R243-60')]).toEqual(['applicable', 'hors_champ'])
    expect(defauts(d, retraite)).toContain('partie législative')
  })
  test('un article dont la version n’est pas connue ce jour-là reste indéterminé', () => {
    const r = poserA(retraite.document, {
      droit: '2026-06-30',
      au: '2026-12-27',
      disposition: { code: 'CSS', article: 'L243-5' },
      faits: {},
    })
    expect(r.get('debiteur_employeur')?.applicabilite).toBe('indetermine')
  })
  test('une liste non exhaustive n’exclut rien', () => {
    const d = changer(retraite, (x) => {
      for (const n of x.noeuds) for (const c of n.champ) if (c.genre === 'dispositions') c.exhaustive = false
    })
    const r = poserA(d, {
      droit: '2026-12-27',
      au: '2026-12-31',
      disposition: { code: 'CSS', article: 'L311-3' },
      faits: {},
    })
    expect(r.get('debiteur_employeur')?.applicabilite).toBe('indetermine')
  })
  test('un autre libellé du même article est refusé, pas déclaré hors du champ', () => {
    expect(() => dans('R. 243-59')).toThrow('numéro sans point')
  })
  test('une disposition qui ne se lit pas dans ses mots est refusée', () => {
    const autre = (f: (v: Record<string, unknown>) => void, k: number) =>
      defauts(
        changer(retraite, (x) => {
          const c = x.noeuds[0]?.champ[0]
          if (c?.genre === 'dispositions') f(c.liste[k] as unknown as Record<string, unknown>)
        }),
        retraite,
      )
    expect(autre((v) => Object.assign(v, { article: 'R243-5' }), 0)).toContain('ne se lit pas')
    expect(autre((v) => Object.assign(v, { dernier: 'L243-7' }), 2)).toContain('ne se lit pas')
    expect(autre((v) => Object.assign(v, { chemin: ['livre III'] }), 3)).toContain('ne se lit pas')
    expect(autre((v) => Object.assign(v, { code: 'CT' }), 2)).toContain('vise le code CSS, pas CT')
    // Un caractère de motif n'est ni une erreur, ni un joker.
    for (const x of ['[', '.*', 'chapitre .'])
      expect(autre((v) => Object.assign(v, { chemin: [x] }), 3)).toContain('division attendue')
  })
  test('une assimilation universelle est refusée', () => {
    const d = changer(retraite, (x) => {
      const n = x.noeuds[0] as Noeud
      n.champ = [{ genre: 'universel', motif: 'partout', passages: n.effet }]
    })
    expect(defauts(d, retraite)).toContain('jamais universelle')
  })
})

describe('ce que le texte ne dit pas reste non dit', () => {
  test('personne non nommée, destinataire nommé', () => {
    expect(demander(rachat, 'verser', {}).decision).toBe('obligation de personne non dite sur versement')
    expect(demander(rachat, 'rembourser', {}).decision).toBe(
      'obligation de personne non dite sur versements pour assure',
    )
  })
})

describe('R182-2 : siéger et remplacer sont deux actes', () => {
  test('chacun suit sa condition', () => {
    const r = (valeur: string) =>
      ['sieger', 'remplacer'].map((n) => demander(suppleants, n, { titulaire: { valeur } }).applicabilite)
    expect(r('absent')).toEqual(['applicable', 'non_applicable'])
    expect(r('siege_vacant')).toEqual(['non_applicable', 'applicable'])
    expect(r('present')).toEqual(['non_applicable', 'non_applicable'])
  })
})

describe('impôt sur le revenu d’une personne seule', () => {
  const seul: Question['faits'] = {
    situation_de_famille: { valeur: 'celibataire' },
    residence_fiscale: { valeur: 'article_4_b' },
    domicile: { valeur: 'ailleurs' },
    mode_de_vie: { valeur: 'non_seul' },
    garde_partagee: { valeur: 'aucun_enfant' },
    demi_part_article_195: { valeur: 'aucune' },
    reductions_d_impot: { valeur: 'aucune' },
    cotisation: { valeur: 'initiale' },
  }
  const poser = (faits: Question['faits'], droit = '2026-12-27') =>
    poserA(impot.document, { droit, au: '2026-12-31', disposition: null, faits })
  const calcul = (revenu: string, enfants: string, autres: Question['faits'] = {}) => {
    const r = poser({
      ...seul,
      revenu_imposable: { quantite: revenu },
      enfants_a_charge: { quantite: enfants },
      mise_en_recouvrement: jamais,
      ...autres,
    })
    const v = (id: string) => {
      const x = r.get(id)?.valeur
      return x ? ecrireQ(x) : null
    }
    return { v, recouvrer: r.get('ne_pas_recouvrer')?.applicabilite, limite: r.get('parts')?.limite }
  }
  test('barème par tranches, valeurs calculées à la main', () => {
    expect(calcul('11600', '0').v('impot_brut')).toBe('0')
    // (29 579 − 11 600) × 11 %
    expect(calcul('29579', '0').v('impot_brut')).toBe('1977.69')
    // 1 977,69 + (84 577 − 29 579) × 30 %
    expect(calcul('84577', '0').v('impot_brut')).toBe('18477.09')
    // 18 477,09 + (181 917 − 84 577) × 41 % + 1 000 × 45 %
    expect(calcul('182917', '0').v('impot_brut')).toBe('58836.49')
  })
  test('F-2026-2404 : un euro de revenu fait passer l’impôt de 60 à 62 euros', () => {
    const [x, y] = [calcul('17595.49', '0'), calcul('17596.31', '0')]
    expect([x.v('impot_brut'), x.v('impot_apres_decote'), x.recouvrer]).toEqual([
      '659.45',
      '60',
      'applicable',
    ])
    expect([y.v('impot_brut'), y.v('impot_apres_decote'), y.recouvrer]).toEqual([
      '659.56',
      '62',
      'hors_champ',
    ])
  })
  test('F-2026-1134 : plafonnement et demi-euro, 16 670,50 € comptés 16 671 €', () => {
    const r = calcul('84578', '1')
    expect([r.v('parts'), r.v('avantage_maximal'), r.v('impot_apres_decote')]).toEqual([
      '1.5',
      '1807',
      '16671',
    ])
  })
  test('un nombre d’enfants non prévu ou une donnée inconnue ne donne aucune valeur', () => {
    expect(calcul('30000', '4').v('impot_apres_decote')).toBeNull()
    const r = poser(seul)
    expect([r.get('impot_apres_decote')?.valeur, r.get('ne_pas_recouvrer')?.applicabilite]).toEqual([
      null,
      'indetermine',
    ])
  })
  test('hors du périmètre du modèle, aucune valeur, et la loi n’est pas dite inapplicable', () => {
    for (const x of [
      { situation_de_famille: { valeur: 'marie' } },
      { situation_de_famille: { valeur: 'veuf' } },
      { domicile: { valeur: 'antilles_reunion' } },
      { garde_partagee: { valeur: 'au_moins_un' } },
      { demi_part_article_195: { valeur: 'au_moins_une' } },
      { residence_fiscale: { valeur: 'autre' } },
      { reductions_d_impot: { valeur: 'au_moins_une' } },
    ] as Question['faits'][]) {
      const r = calcul('30000', '1', x)
      expect([r.v('impot_apres_decote'), r.recouvrer, r.limite]).toEqual([null, 'non_represente', 'domaine'])
    }
    // Vivre seul ne change les parts que s'il y a un enfant.
    expect(calcul('30000', '1', { mode_de_vie: { valeur: 'seul' } }).limite).toBe('domaine')
    expect(calcul('30000', '0', { mode_de_vie: { valeur: 'seul' } }).v('impot_apres_decote')).toBe('2104')
  })
  test('le seuil de 61 € ne vise que les cotisations initiales', () => {
    expect(calcul('17595.49', '0', { cotisation: { valeur: 'supplementaire' } }).recouvrer).toBe('hors_champ')
    const { cotisation: _, ...reste } = seul
    const r = poser({
      ...reste,
      revenu_imposable: { quantite: '17595.49' },
      enfants_a_charge: { quantite: '0' },
    })
    expect(r.get('ne_pas_recouvrer')?.applicabilite).toBe('indetermine')
  })
  test('une situation de famille inconnue ne donne pas une part', () => {
    const { situation_de_famille: _, ...reste } = seul
    const r = poser({
      ...reste,
      revenu_imposable: { quantite: '30000' },
      enfants_a_charge: { quantite: '0' },
    }).get('parts')
    expect([r?.applicabilite, r?.limite, r?.valeur]).toEqual(['indetermine', 'domaine_inconnu', null])
  })
  test('hors de la période commune des quatre versions, aucune réponse', () => {
    const faits = { ...seul, enfants_a_charge: { quantite: '0' } }
    // CGI 193 ne vaut dans cette version que depuis le 1er juillet 2026.
    for (const [droit, limite] of [
      ['1900-01-01', 'version'],
      ['2026-06-30', 'version'],
      ['2026-07-01', null],
      ['2026-12-27', null],
      // LEGI a été lue le 27 : le lendemain, même un texte sans date de fin n'est pas connu.
      ['2026-12-28', 'projection'],
      ['2099-01-01', 'projection'],
    ] as const)
      expect(poser(faits, droit).get('parts')?.limite).toBe(limite)
  })
})

describe('le lecteur refuse', () => {
  const refus = (e: Exemple, f: (d: Document) => void) => defauts(changer(e, f), e)
  const brut = (f: (d: Record<string, unknown>) => void) => {
    const d = structuredClone(rachat.document) as unknown as Record<string, unknown>
    f(d)
    return defauts(d, rachat)
  }
  test('un champ inconnu, absent ou d’une autre version', () => {
    expect(
      brut((d) => {
        d.prouve = true
      }),
    ).toContain('champ inconnu')
    expect(brut((d) => void delete d.couverture)).toContain('absent')
    expect(
      brut((d) => {
        d.version = 2
      }),
    ).toContain('attendu : 1')
    const n = (d: Record<string, unknown>) =>
      (d.noeuds as Record<string, unknown>[])[0] as Record<string, unknown>
    // Le délai oublié n'est pas « pas de délai » : il faut l'écrire.
    expect(brut((d) => void delete n(d).delai)).toContain('champ « delai » absent')
    expect(
      brut((d) => {
        n(d).champ = []
      }),
    ).toContain('1 à 12')
  })
  test('un fait booléen libre', () => {
    expect(
      brut((d) => {
        ;(d.faits as Record<string, unknown>[])[0] = { id: 'x', genre: 'oui_non' }
      }),
    ).toContain('« genre » attendu')
  })
  test('des mots déplacés, coupés ou d’une autre source', () => {
    const p = (d: Document) =>
      (d.noeuds[0] as Noeud).effet[0] as { debut: number; segment: string; legiarti: string }
    expect(refus(rachat, (d) => void p(d).debut++)).toContain("n'est pas à")
    expect(
      refus(rachat, (d) => {
        p(d).segment = 'A9'
      }),
    ).toContain('segment inconnu')
    expect(
      refus(rachat, (d) => {
        p(d).legiarti = 'LEGIARTI000000000001'
      }),
    ).toContain('segment inconnu')
    expect(
      refus(rachat, (d) => {
        ;(d.sources[0] as { sha256: string }).sha256 = 'a'.repeat(64)
      }),
    ).toContain('empreinte différente')
  })
  test('un mot coupé', () => {
    expect(
      refus(rachat, (d) => {
        const p = (d.noeuds[0] as Noeud).effet[0]
        if (p) Object.assign(p, { fin: p.fin - 1, texte: p.texte.slice(0, -1) })
      }),
    ).toContain('coupe un mot')
  })
  test('une durée ou une constante qui ne vaut pas ce que disent ses mots', () => {
    const duree = (d: Document) => {
      const n = d.noeuds[0] as Noeud
      if (n.genre !== 'obligation' || !n.delai || !('duree' in n.delai)) throw new Error('durée')
      return n.delai.duree
    }
    expect(
      refus(rachat, (d) => {
        duree(d).valeur = '4'
      }),
    ).toContain('ne vaut pas 4')
    expect(
      refus(rachat, (d) => {
        duree(d).unite = 'jour'
      }),
    ).toContain('est en mois')
    expect(
      refus(rachat, (d) => {
        duree(d).valeur = '0.5'
      }),
    ).toContain('entier positif')
  })
  test('un fait décoratif, non déclaré, ou qui répète l’effet d’une norme', () => {
    expect(
      refus(
        rachat,
        (d) =>
          void d.faits.push({ ...structuredClone(d.faits[0] as Document['faits'][number]), id: 'inutile' }),
      ),
    ).toContain('aucun nœud ne le consulte')
    expect(refus(rachat, (d) => void d.faits.shift())).toContain('non déclaré')
    expect(
      refus(rachat, (d) => {
        const [f, n] = [d.faits[0], d.noeuds[0]]
        if (f && n) f.passages = n.effet
      }),
    ).toContain("l'effet du nœud")
  })
  test('deux objets confondus, un acte qui se précède lui-même', () => {
    expect(
      refus(statuts, (d) => {
        const n = d.noeuds[0] as Noeud
        if ('acte' in n) n.acte.objets.push({ concept: 'siege', accompli: 'siege_determine' })
      }),
    ).toContain('partagent le même événement')
    expect(
      refus(statuts, (d) => {
        const n = d.noeuds[1] as Noeud
        if ('acte' in n) n.acte.objets.push({ concept: 'agrement', accompli: 'agrement_donne' })
      }),
    ).toContain('son propre préalable')
  })
  test('des unités incompatibles, un barème désordonné, un cycle', () => {
    const valeur = (d: Document, id: string) => {
      const n = d.noeuds.find((x) => x.id === id)
      if (n?.genre !== 'valeur') throw new Error(id)
      return n
    }
    const r = (noeud: string): Expression => ({ op: 'resultat', noeud })
    expect(
      refus(impot, (d) => {
        valeur(d, 'impot_apres_decote').expression = { op: 'plus', a: r('impot_brut'), b: r('parts') }
      }),
    ).toContain('euro et part')
    expect(
      refus(impot, (d) => {
        valeur(d, 'revenu_arrondi').expression = r('impot_apres_decote')
      }),
    ).toContain('en boucle')
    expect(
      refus(impot, (d) => {
        const e = valeur(d, 'impot_brut').expression
        if (e.op === 'fois' && e.a.op === 'bareme') e.a.tranches.reverse()
      }),
    ).toContain('dernière tranche')
  })
  test('une couverture incomplète ou qui ment', () => {
    expect(refus(rachat, (d) => void d.couverture.pop())).toContain('couverture absente')
    expect(
      refus(rachat, (d) => {
        ;(d.couverture[1] as { statut: string }).statut = 'couvert'
      }),
    ).toContain('sans aucun nœud')
    expect(
      refus(rachat, (d) => {
        ;(d.couverture[0] as { statut: string }).statut = 'sans_norme'
      }),
    ).toContain('y pose un effet')
  })
  test('un arbre trop profond, sans épuiser la pile', () => {
    let f: unknown = { op: 'survenu', fait: 'notification' }
    for (let i = 0; i < 5000; i++) f = { op: 'non', de: f }
    expect(
      brut((d) => {
        const n = (d.noeuds as Record<string, { si: unknown }>[])[0]
        if (n?.declencheur) n.declencheur.si = f
      }),
    ).toContain('trop profond')
  })
})

describe('une question est lue aussi strictement qu’un document', () => {
  const question = (x: Record<string, unknown>) => () =>
    poserA(rachat.document, { droit: '2026-12-27', au: '2026-12-31', disposition: null, faits: {}, ...x })
  const fait = (id: string, v: unknown) => question({ faits: { [id]: v } })
  test('fait inconnu, autre genre, date future ou impossible', () => {
    expect(fait('inconnu', jamais)).toThrow('fait inconnu')
    expect(fait('notification', { quantite: '1' })).toThrow('inconnu ou absent')
    expect(fait('notification', le('2027-01-01'))).toThrow('postérieure')
    expect(fait('notification', le('2026-02-30'))).toThrow('illisible')
    expect(fait('cotisations_du_rachat', { valeur: 'autre' })).toThrow('inconnu')
  })
  test('une variante imprévue n’est jamais une absence', () => {
    expect(fait('notification', { etat: 'inconnu' })).toThrow('état d')
    expect(fait('notification', { etat: 'survenu' })).toThrow('« date »')
    expect(fait('notification', { etat: 'non_survenu', date: '2026-01-01' })).toThrow('« date »')
    expect(fait('notification', null)).toThrow('objet attendu')
  })
  test('champs exacts', () => {
    expect(question({ droit: undefined })).toThrow('droit')
    expect(question({ autre: 1 })).toThrow('« autre »')
    expect(question({ disposition: 'CSS L243-4' })).toThrow('objet attendu')
    expect(question({ faits: [] })).toThrow('objet attendu')
  })
})

describe('la source est recontrôlée depuis son HTML', () => {
  const avec = (f: (s: Exemple['sources'][number]) => void) => {
    const sources = structuredClone(rachat.sources)
    if (sources[0]) f(sources[0])
    const l = lire(rachat.document, sources)
    return l.ok ? '' : l.defauts[0]
  }
  test('texte modifié sous la même empreinte, ou période différente', () => {
    expect(avec(() => {})).toBe('')
    expect(
      avec((s) => {
        s.html += '<p>Manipulation.</p>'
      }),
    ).toContain("n'a pas l'empreinte annoncée")
    expect(
      avec((s) => {
        s.date_fin = '2020-01-01'
      }),
    ).toContain('période différente')
  })
  test('des versions qui ne valent jamais ensemble', () => {
    const d = changer(impot, (x) => {
      if (x.sources[0]) x.sources[0].date_fin = '2018-01-01'
    })
    const sources = structuredClone(impot.sources)
    if (sources[0]) sources[0].date_fin = '2018-01-01'
    const l = lire(d, sources)
    expect(l.ok ? '' : l.defauts.join()).toContain('jamais en vigueur ensemble')
  })
})

describe('le contexte est relu avant toute réponse', () => {
  const avec = (f: (c: Contexte) => void) => () => {
    const c = structuredClone(CONTEXTE) as Contexte
    f(c)
    return lireContexte(c)
  }
  const l244 = (c: Contexte) => c.articles.CSS?.['L244-1'] ?? []
  test('deux versions le même jour sont refusées, dans les deux ordres', () => {
    const copie = (c: Contexte) =>
      ({ ...structuredClone(l244(c)[0]), chemin: ['livre III', 'titre I'] }) as VersionSituee
    expect(avec((c) => void l244(c).push(copie(c)))).toThrow('deux versions le même jour')
    expect(avec((c) => void l244(c).unshift(copie(c)))).toThrow('deux versions le même jour')
  })
  test('deux versions qui se suivent sont admises, et l’ordre du fichier ne change rien', () => {
    const suite = (c: Contexte) => {
      const v = l244(c)[0] as VersionSituee
      return [
        { ...v, date_fin: '2020-01-01', chemin: ['livre III'] },
        { ...v, date_debut: '2020-01-01' },
      ]
    }
    for (const ordre of [1, -1]) {
      const c = avec((x) => {
        const l = suite(x)
        if (x.articles.CSS) x.articles.CSS['L244-1'] = ordre > 0 ? l : l.reverse()
      })()
      const q = {
        droit: '2026-12-27',
        au: '2026-12-27',
        disposition: { code: 'CSS', article: 'L244-1' },
        faits: {},
      }
      expect(poserA(retraite.document, q, c).get('debiteur_employeur')?.applicabilite).toBe('indetermine')
      expect(
        poserA(retraite.document, { ...q, droit: '2019-01-01' }, c).get('debiteur_employeur')?.applicabilite,
      ).toBe('hors_champ')
    }
  })
  test('date de contrôle illisible, période vide, division ou champ imprévus', () => {
    expect(avec((c) => void Object.assign(c, { controle_au: 'inconnue' }))).toThrow('date illisible')
    expect(avec((c) => void Object.assign(l244(c)[0] ?? {}, { date_fin: '2015-01-01' }))).toThrow(
      'période vide',
    )
    expect(avec((c) => void Object.assign(l244(c)[0] ?? {}, { chemin: ['ailleurs'] }))).toThrow(
      'division illisible',
    )
    expect(avec((c) => void Object.assign(c, { autre: 1 }))).toThrow('inconnu ou absent')
  })
  test('divisions en désordre, répétées, ou « complet » absent : refusées', () => {
    for (const chemin of [
      ['chapitre 4', 'titre IV', 'livre II'],
      ['livre II', 'titre IV', 'titre IV', 'chapitre 4'],
      ['livre II', 'titre IV', 'titre V'],
    ])
      expect(avec((c) => void Object.assign(l244(c)[0] ?? {}, { chemin }))).toThrow('désordre ou répétées')
    expect(avec((c) => void Object.assign(l244(c)[0] ?? {}, { complet: undefined }))).toThrow('complet')
    const d = changer(retraite, (x) => {
      for (const n of x.noeuds)
        for (const c of n.champ)
          if (c.genre === 'dispositions')
            for (const v of c.liste) if (v.genre === 'division') v.chemin.reverse()
    })
    expect(defauts(d, retraite)).toContain('désordre ou répétées')
  })
  test('un chemin incomplet ne prouve pas que l’article est ailleurs', () => {
    const situer = (chemin: string[], complet: boolean, partie: string | null = 'legislative') => {
      const c = avec((x) => void Object.assign(l244(x)[0] ?? {}, { chemin, complet, partie }))()
      const disposition = { code: 'CSS', article: 'L244-1' }
      const q = { droit: '2026-12-27', au: '2026-12-27', disposition, faits: {} }
      return poserA(retraite.document, q, c).get('debiteur_employeur')?.applicabilite
    }
    expect(situer(['livre II', 'titre IV'], false)).toBe('indetermine')
    expect(situer(['livre II', 'chapitre 4'], false)).toBe('indetermine')
    expect(situer([], false)).toBe('indetermine')
    // Dans le bon chapitre, mais dans une partie qu'on ne connaît pas.
    expect(situer(['livre II', 'titre IV', 'chapitre 4'], false, null)).toBe('indetermine')
    // Un niveau connu et différent suffit, même si le reste manque.
    expect(situer(['livre III'], false)).toBe('hors_champ')
    // Placé directement sous le titre : il n'est dans aucun chapitre.
    expect(situer(['livre II', 'titre IV'], true)).toBe('hors_champ')
  })
  test('un contexte non relu, ou modifié après coup, ne sert à rien', () => {
    const brut = structuredClone(CONTEXTE) as unknown as ContexteLu
    expect(() =>
      poserA(rachat.document, { droit: '2026-12-27', au: '2026-12-27', disposition: null, faits: {} }, brut),
    ).toThrow('non relu')
    expect(() => Object.assign(CONTEXTE, { controle_au: '2099-01-01' })).toThrow()
  })
})

describe('chaque concept a une nature', () => {
  test('un acte, une grandeur ou une chose n’agit pas', () => {
    const agir = (sujet: string) =>
      defauts(
        changer(rachat, (d) => {
          const n = d.noeuds[0]
          if (n && 'acte' in n) n.acte.sujet = sujet
        }),
        rachat,
      )
    expect(agir('versement')).toContain('est acte, pas')
    expect(agir('cotisations')).toContain('est grandeur, pas')
    expect(agir('assure')).toBe('')
  })
  test('une grandeur ne se remplace pas par une personne', () => {
    expect(
      defauts(
        changer(impot, (d) => {
          const n = d.noeuds.find((x) => x.genre === 'valeur')
          if (n?.genre === 'valeur') n.concept = 'contribuable'
        }),
        impot,
      ),
    ).toContain('pas une grandeur')
  })
})

describe('compléter un fait inconnu ne contredit jamais la réponse', () => {
  test('chéquier : une destruction avant le terme est un manquement, même si la conservation est inconnue', () => {
    const faits = {
      reponse_recue: le('2028-06-16'),
      destruction: le('2028-06-17'),
    }
    for (const f of [faits, { ...faits, conservation: jamais }, { ...faits, conservation: le('2028-06-16') }])
      expect(demander(chequier, 'conserver', f, { au: '2030-06-15' }).conformite).toBe('non_conforme')
    // Détruit à une date inconnue, mais avant aujourd'hui, donc avant le terme.
    const perdu = { ...faits, destruction: le(null) }
    expect(demander(chequier, 'conserver', perdu, { au: '2028-12-31' }).conformite).toBe('non_conforme')
  })
  test('toutes les réponses des six exemples', () => {
    const champs = ['applicabilite', 'conformite', 'valeur', 'echeance', 'prealable'] as const
    const [contredites, prudentes] = [new Set<string>(), new Set<string>()]
    let essais = 0
    for (const e of Object.values(EXEMPLES)) {
      const d = e.document
      for (const x of situations(d, CONTEXTE, e === impot ? 300 : 3000)) {
        const avant = interroger(d, x, CONTEXTE)
        for (const f of d.faits) {
          if (f.id in x.faits) continue
          const apres = domaine(f, d)
            .filter((o) => o !== null)
            .map((o) => interroger(d, { ...x, faits: { ...x.faits, [f.id]: o } }, CONTEXTE))
          for (const n of d.noeuds)
            for (const k of champs) {
              const lu = (r: typeof avant) => {
                const v = r.get(n.id)?.[k] ?? null
                return v === 'indetermine' ? null : v && typeof v === 'object' ? ecrireQ(v) : v
              }
              const [a, l] = [lu(avant), new Set(apres.map(lu))]
              essais++
              if (a !== null && (l.size > 1 || !l.has(a))) contredites.add(`${n.id}.${k} sans ${f.id}`)
              if (a === null && l.size === 1 && !l.has(null)) prudentes.add(`${n.id}.${k} sans ${f.id}`)
            }
        }
      }
    }
    expect(essais).toBeGreaterThan(50_000)
    expect([...contredites]).toEqual([])
    // Limite connue : un calcul par cas ne compare pas les cas entre eux. La réponse est trop prudente, jamais fausse.
    expect([...prudentes]).toEqual(['ne_pas_recouvrer.conformite sans garde_partagee'])
  }, 30_000)
})

describe('nombres exacts', () => {
  test('lecture et écriture', () => {
    for (const x of ['0', '-0.25', '11600', '0.4525']) expect(ecrireQ(lireQ(x) ?? q(9n))).toBe(x)
    for (const x of ['1,5', '01', '1e3', '', '.5']) expect(lireQ(x)).toBeNull()
    expect(ecrireQ(q(1n, 3n))).toBe('1/3')
  })
})

describe('altérations : aucun champ décoratif', () => {
  const bilan = (e: Exemple, fournies: Question[] = []) =>
    alterer(e.document, e.sources, CONTEXTE, fournies).filter((x) => x.issue === 'sans_temoin')
  test('un rôle seulement affiché est dit non éprouvé, jamais compté comme témoin', () => {
    const l = alterer(rachat.document, rachat.sources, CONTEXTE).filter((x) => x.issue === 'libelle')
    expect(l.map((x) => `${x.noeud} ${x.quoi}`)).toEqual([
      'verser sujet inventé',
      'verser destinataire inventé',
      'rembourser sujet inventé',
    ])
  })
  test('cas normatifs : chaque altération est refusée ou montrée', () => {
    for (const e of [chequier, rachat, retraite, statuts, suppleants])
      expect([e.nom, bilan(e)]).toEqual([e.nom, []])
  })
  test('calcul : deux altérations équivalentes, et on montre pourquoi', () => {
    const au = { droit: '2026-12-27', au: '2030-06-15', disposition: null }
    // Impôt de 1 000 € : la décote vaut exactement 444,50 €.
    const demi = {
      ...au,
      faits: {
        situation_de_famille: { valeur: 'celibataire' },
        residence_fiscale: { valeur: 'article_4_b' },
        domicile: { valeur: 'ailleurs' },
        mode_de_vie: { valeur: 'seul' },
        garde_partagee: { valeur: 'aucun_enfant' },
        demi_part_article_195: { valeur: 'aucune' },
        reductions_d_impot: { valeur: 'aucune' },
        cotisation: { valeur: 'initiale' },
        revenu_imposable: { quantite: '20691' },
        enfants_a_charge: { quantite: '0' },
      },
    }
    expect(bilan(impot, [demi]).map((x) => `${x.noeud} ${x.quoi}`)).toEqual([
      'impot_apres_decote expression.cas.0.si : borne',
      'ne_pas_recouvrer champ.1.si : borne',
    ])
    // La première : à égalité, la décote est nulle. La seconde : aucun impôt entier ne donne 61 € après décote.
    const net = (i: bigint) => {
      const d = 8_970_000n - 4525n * i
      return d > 0n ? i - (d < 10_000n * i ? (d + 5000n) / 10_000n : i) : i
    }
    for (let i = 0n; i < 3000n; i++) expect(net(i)).not.toBe(61n)
  }, 30_000)
})
