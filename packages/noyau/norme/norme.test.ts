import { describe, expect, test } from 'bun:test'
import { EXEMPLES, type Exemple } from './exemples.ts'
import type { Document, Expression, Noeud } from './format.ts'
import { alterer, ecrireQ, interroger, lire, type Observation, type Question } from './index.ts'
import { ajouterMois, ecrireJour, lireJour, lireQ, q } from './nombre.ts'

const { chequier, rachat, retraite, statuts, suppleants, impot } = EXEMPLES
const le = (date: string | null): Observation => ({ etat: 'survenu', date })
const jamais: Observation = { etat: 'non_survenu' }
const envisage: Observation = { etat: 'envisage' }
const demander = (
  e: Exemple,
  noeud: string,
  faits: Question['faits'],
  { au = '2026-12-31', disposition = null }: { au?: string; disposition?: string | null } = {},
) => {
  const r = interroger(e.document, { au, disposition, faits }).get(noeud)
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
    expect(verser(le('2026-01-01'), le(null), '2026-03-01')[1]).toBe('conforme')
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
    expect(garder('2026-06-01', jamais)).toBe('conforme')
    expect(garder('2026-06-01', le(null))).toBe('non_conforme')
    expect(garder('2024-06-01', le(null))).toBe('indetermine')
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
  const dans = (disposition: string | null) => demander(retraite, 'debiteur_employeur', {}, { disposition })
  test('disposition énumérée, étrangère, non dite', () => {
    expect(dans('CSS R243-59').applicabilite).toBe('applicable')
    expect(dans('CSS L311-3').applicabilite).toBe('hors_champ')
    expect(dans(null).applicabilite).toBe('indetermine')
    expect(dans('CSS R243-59').decision).toBe('debiteur assimilé à employeur')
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
  const calcul = (revenu: string, enfants: string) => {
    const r = interroger(impot.document, {
      au: '2026-12-31',
      disposition: null,
      faits: {
        revenu_imposable: { quantite: revenu },
        enfants_a_charge: { quantite: enfants },
        mise_en_recouvrement: jamais,
      },
    })
    const v = (id: string) => {
      const x = r.get(id)?.valeur
      return x ? ecrireQ(x) : null
    }
    return { v, recouvrer: r.get('ne_pas_recouvrer')?.applicabilite }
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
    expect([x.v('impot_brut'), x.v('impot_net'), x.recouvrer]).toEqual(['659.45', '60', 'applicable'])
    expect([y.v('impot_brut'), y.v('impot_net'), y.recouvrer]).toEqual(['659.56', '62', 'hors_champ'])
  })
  test('F-2026-1134 : plafonnement et demi-euro, 16 670,50 € comptés 16 671 €', () => {
    const r = calcul('84578', '1')
    expect([r.v('parts'), r.v('avantage_maximal'), r.v('impot_net')]).toEqual(['1.5', '1807', '16671'])
  })
  test('un nombre d’enfants non prévu ou une donnée inconnue ne donne aucune valeur', () => {
    expect(calcul('30000', '4').v('impot_net')).toBeNull()
    const r = interroger(impot.document, { au: '2026-12-31', disposition: null, faits: {} })
    expect([r.get('impot_net')?.valeur, r.get('ne_pas_recouvrer')?.applicabilite]).toEqual([
      null,
      'indetermine',
    ])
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
        valeur(d, 'impot_net').expression = { op: 'plus', a: r('impot_brut'), b: r('parts') }
      }),
    ).toContain('euro et part')
    expect(
      refus(impot, (d) => {
        valeur(d, 'revenu_arrondi').expression = r('impot_net')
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

describe('l’interprète refuse une observation qui n’a pas de sens', () => {
  const poser = (faits: Question['faits']) => () => demander(rachat, 'verser', faits)
  test('fait inconnu, autre genre, date future ou impossible', () => {
    expect(poser({ inconnu: jamais })).toThrow('fait inconnu')
    expect(poser({ notification: { quantite: '1' } })).toThrow('autre genre')
    expect(poser({ notification: le('2027-01-01') })).toThrow('postérieure')
    expect(poser({ notification: le('2026-02-30') })).toThrow('illisible')
    expect(poser({ cotisations_du_rachat: { valeur: 'autre' } })).toThrow('inconnu')
  })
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
    alterer(e.document, e.sources, fournies).filter((x) => x.issue === 'sans_temoin')
  test('cas normatifs : chaque altération est refusée ou montrée', () => {
    for (const e of [chequier, rachat, retraite, statuts, suppleants])
      expect([e.nom, bilan(e)]).toEqual([e.nom, []])
  })
  test('calcul : deux altérations équivalentes, et on montre pourquoi', () => {
    const au = { au: '2030-06-15', disposition: null }
    // Impôt de 1 000 € : la décote vaut exactement 444,50 €.
    const demi = {
      ...au,
      faits: { revenu_imposable: { quantite: '20691' }, enfants_a_charge: { quantite: '0' } },
    }
    expect(bilan(impot, [demi]).map((x) => `${x.noeud} ${x.quoi}`)).toEqual([
      'impot_net expression.cas.0.si : borne',
      'ne_pas_recouvrer champ.0.si : borne',
    ])
    // La première : à égalité, la décote est nulle. La seconde : aucun impôt entier ne donne 61 € après décote.
    const net = (i: bigint) => {
      const d = 8_970_000n - 4525n * i
      return d > 0n ? i - (d < 10_000n * i ? (d + 5000n) / 10_000n : i) : i
    }
    for (let i = 0n; i < 3000n; i++) expect(net(i)).not.toBe(61n)
  })
})
