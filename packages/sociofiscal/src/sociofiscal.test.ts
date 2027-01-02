import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { chasserFalaises } from './chasseur.ts'
import { calculerSituation, comparerTransition, type SituationFoyer } from './engine.ts'
import { ENQUETES } from './enquetes.ts'
import { DROIT_EN_VIGUEUR } from './parametres.ts'
import { droitReforme, FOYERS_TYPES, REFORMES_CATALOGUE, simulerReforme } from './reforms.ts'
import { type Passage, TEXTES } from './textes.ts'
import textes from './textes-legi.json'
import versions from './versions-legi.json'

const seul: SituationFoyer = {
  revenuNetImposableEuros: 0,
  situationFamiliale: 'Célibataire',
  enfantsAChargeExclusiveOuPrincipale: 0,
  appreciationVitSeul: true,
  domicileFiscal: 'Métropole',
}
const famille: SituationFoyer = {
  ...seul,
  situationFamiliale: 'ImpositionCommune',
  enfantsAChargeExclusiveOuPrincipale: 2,
  appreciationVitSeul: false,
  revenuNetImposableEuros: 12_191,
  logement: { zone: 2, loyerMensuelEuros: 750 },
  activite: {},
}

describe('Moteur', () => {
  test('sort du RSA à 12 192 € avec 1 055,96 € de moins', () => {
    const t = comparerTransition(famille)
    expect(t.ecarts).toMatchObject({ aideLogement: -984, rsa: -72.84, revenuDisponible: -1055.96 })
    expect(t.estFalaise).toBe(true)
    expect(t.tauxMarginalEffectifPct).toBe(105_696)
    const [premiere] = t.etapesBasculees
    expect(premiere).toMatchObject({ id: 'apl-neutralisation-rsa', changement: 'extinction' })
    expect(premiere?.avant?.declencheurFalaise).toBe(true)
  })

  test('recouvre 62 € d’un coup à 17 596 €', () => {
    const t = comparerTransition({ ...seul, revenuNetImposableEuros: 17_595 })
    expect([t.avant.impot, t.avant.impotBrutAvant1657, t.apres.impot]).toEqual([0, 60, 62])
    expect(t.etapesBasculees[0]?.id).toBe('ir-seuil-recouvrement')
  })

  test('donne la pente de l’impôt, décote comprise', () => {
    const taux = (revenuNetImposableEuros: number) =>
      calculerSituation({ ...seul, revenuNetImposableEuros }).tauxMarginalPct
    expect([11_599, 15_000, 29_578, 29_579, 29_594, 29_595, 84_577, 181_917].map(taux)).toEqual([
      0, 0, 15.98, 43.58, 43.58, 30, 41, 45,
    ])
  })

  test('refuse les entrées hors du périmètre', () => {
    const refuse = (s: Partial<SituationFoyer>) =>
      expect(() => calculerSituation({ ...seul, ...s })).toThrow(RangeError)
    refuse({ revenuNetImposableEuros: -1 })
    refuse({ revenuNetImposableEuros: Number.NaN })
    refuse({ enfantsAChargeExclusiveOuPrincipale: -1 })
    refuse({ enfantsAChargeExclusiveOuPrincipale: 1.5 })
    refuse({ adultesInvalides: 2 })
    refuse({ situationFamiliale: 'Veuf', enfantsEnResidenceAlternee: 1 })
    refuse({ enfantsEnResidenceAlternee: 2, enfantsOuvrantMajoration: 1 })
    refuse({ domicileFiscal: 'GuyaneMayotte', activite: {} })
    expect(() => comparerTransition(seul, 0)).toThrow(RangeError)
  })

  test('refuse une variation plus fine que le centime', () => {
    for (const delta of [0.006, 0.001, 1.005, -0.006]) {
      expect(() => comparerTransition(seul, delta)).toThrow('centimes exacts')
    }
    // Sans aide ni impôt, le foyer garde tout : aucun taux fantôme.
    for (const delta of [0.01, 0.29, 0.1 + 0.2]) {
      expect(comparerTransition(seul, delta).tauxMarginalEffectifPct).toBe(0)
    }
    expect(comparerTransition(seul, 9_999_999.99).deltaRevenuEuros).toBe(9_999_999.99)
    // Un revenu de départ trop précis est lu au centime, et la hausse part de ce centime.
    const t = comparerTransition({ ...seul, revenuNetImposableEuros: 100.006 }, 0.01)
    expect([t.deltaRevenuEuros, t.ecarts.revenuDisponible, t.tauxMarginalEffectifPct]).toEqual([
      0.01, 0.01, 0,
    ])
  })

  test('outre-mer, signale les allocations hors périmètre au lieu d’un droit nul', () => {
    const r = calculerSituation({
      ...seul,
      domicileFiscal: 'GuyaneMayotte',
      enfantsAChargeExclusiveOuPrincipale: 2,
      revenuNetImposableEuros: 30_000,
    })
    expect(r.trancheAF).toBe('hors_perimetre')
    expect(r.trace.find((e) => e.id === 'af-droit')?.formule).toContain('pas modélisées')
  })

  test('distingue un poste hors périmètre ou non demandé d’un montant nul', () => {
    const mayotte = calculerSituation({
      ...famille,
      domicileFiscal: 'GuyaneMayotte',
      logement: undefined,
      activite: undefined,
      revenuNetImposableEuros: 30_000,
    })
    expect(mayotte.statutsPostes).toEqual({
      impot: 'calcule',
      allocationsFamiliales: 'hors_perimetre',
      aideLogement: 'hors_perimetre',
      primeActivite: 'hors_perimetre',
      rsa: 'hors_perimetre',
    })
    expect([mayotte.revenuDisponiblePartiel, mayotte.allocationsFamiliales]).toEqual([true, 0])

    const metropole = calculerSituation(seul)
    expect(metropole.statutsPostes).toEqual({
      impot: 'calcule',
      allocationsFamiliales: 'calcule',
      aideLogement: 'non_demande',
      primeActivite: 'non_demande',
      rsa: 'non_demande',
    })
    expect(metropole.revenuDisponiblePartiel).toBe(false)
    expect(new Set(Object.values(calculerSituation(famille).statutsPostes))).toEqual(new Set(['calcule']))
  })
})

describe('Trace', () => {
  test('la dernière étape de chaque domaine porte le montant du résultat', () => {
    for (const base of [...FOYERS_TYPES.map((f) => f.situation), famille]) {
      for (let revenu = 0; revenu <= 120_000; revenu += 1777) {
        const r = calculerSituation({ ...base, revenuNetImposableEuros: revenu })
        const porte = (domaine: string) => {
          const finales = r.trace.filter((e) => e.domaine === domaine && e.resultat)
          expect(finales.length).toBeLessThanOrEqual(1)
          return finales[0]?.montantEuros ?? 0
        }
        expect(porte('ir')).toBe(r.impot)
        expect(porte('af')).toBe(r.allocationsFamiliales)
        expect(porte('apl')).toBe(r.aideLogement)
        expect(porte('rsa')).toBe(r.rsa)
        expect(porte('prime')).toBe(r.primeActivite)
        expect(new Set(r.trace.map((e) => e.id)).size).toBe(r.trace.length)
      }
    }
  })
})

describe('Trace des cas relus', () => {
  const formule = (s: SituationFoyer, id: string) =>
    calculerSituation(s)
      .trace.find((e) => e.id === id)
      ?.formule.replace(/\s/g, ' ')

  test('sépare la tranche du barème et celle qui suit le plafonnement', () => {
    const parent: SituationFoyer = {
      ...seul,
      enfantsAChargeExclusiveOuPrincipale: 1,
      appreciationVitSeul: false,
      revenuNetImposableEuros: 40_000,
    }
    const r = calculerSituation(parent)
    expect([r.nombreDeParts, r.tauxMarginalPct]).toEqual([1.5, 30])
    expect(formule(parent, 'ir-bareme')).toEndWith('Dernière tranche touchée : 11 %.')
    expect(formule(parent, 'ir-plafond-quotient')).toEndWith('passe de la tranche à 11 % à celle à 30 %.')
    // Sous le plafond, les deux tranches se confondent et rien n'est annoncé.
    const modeste = { ...parent, revenuNetImposableEuros: 25_000 }
    expect(formule(modeste, 'ir-plafond-quotient')).toContain('sous la limite')
  })

  test('explique un RSA sans état cohérent avant le seuil de 6 €', () => {
    const s: SituationFoyer = {
      ...seul,
      revenuNetImposableEuros: 6860,
      logement: { zone: 2, loyerMensuelEuros: 850 },
      activite: {},
    }
    expect(calculerSituation(s)).toMatchObject({ rsaAplIndetermine: true, rsa: 0 })
    expect(formule(s, 'rsa-minimum')).toStartWith(
      'Aucun état n’est cohérent entre le RSA et l’aide au logement.',
    )
    expect(formule(s, 'rsa-minimum')).toContain('R. 822-17')
  })
})

describe('Citations', () => {
  const legi = textes as Record<
    string,
    { code: string; article: string; version: string; sha256: string; texte: string }
  >
  const verifier = ({ code, article, legiarti, legifranceUrl, version, empreinte, extrait }: Passage) => {
    const texte = legi[legiarti]
    if (!texte) throw new Error(`Texte absent : ${legiarti}`)
    expect(texte.texte).toContain(extrait)
    expect([version, empreinte]).toEqual([texte.version, texte.sha256])
    expect(version).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(code).toBe(texte.code as Passage['code'])
    // « Art. R. 822-17, I » désigne l'article R822-17.
    expect(article.replace('Art. ', '').split(',')[0]?.replace('. ', '')).toBe(texte.article)
    expect(legifranceUrl.endsWith(legiarti)).toBe(true)
  }

  test('chaque extrait du moteur figure mot pour mot dans LEGI', () => {
    for (const p of Object.values(TEXTES)) verifier(p)
  })

  test('chaque extrait des enquêtes figure mot pour mot dans LEGI', () => {
    for (const p of ENQUETES.flatMap((e) => e.ceQueDitLaLoi)) {
      verifier(p)
      expect(p.extrait).toContain(p.surligne)
    }
  })

  test('les textes gardent l’empreinte de l’ingestion LEGI', () => {
    const differents = Object.entries(legi)
      .filter(([, t]) => createHash('sha256').update(t.texte).digest('hex') !== t.sha256)
      .map(([id]) => id)
    expect(differents).toEqual([])
  })

  test('versions-legi.json reprend toutes les dates et empreintes des textes', () => {
    const attendu = Object.entries(legi).map(([id, { version, sha256 }]) => [id, { version, sha256 }])
    expect(versions).toEqual(Object.fromEntries(attendu))
  })

  test('les programmes Catala portent le même texte officiel', async () => {
    const dossier = join(import.meta.dir, '../catala')
    let articles = 0
    for (const fichier of readdirSync(dossier).filter((f) => f.endsWith('.catala_fr'))) {
      const source = await Bun.file(join(dossier, fichier)).text()
      for (const [, article, id, texte] of source.matchAll(/^#### Article (\S+)\|(LEGIARTI\d+)\n\n(.+)$/gm)) {
        expect(legi[id as string]).toMatchObject({ article, texte })
        articles++
      }
    }
    expect(articles).toBe(28)
  })
})

describe('Chasseur de falaises', () => {
  test('retrouve la sortie du RSA et le seuil de 61 €', () => {
    const r = chasserFalaises(famille)
    expect(r.plusForteFalaise).toMatchObject({ revenuAvant: 12_191, revenuApres: 12_192, delta: -1055.96 })
    expect(r.plusForteFalaise?.cause.article).toBe('Art. R. 822-17')
    expect(r.falaises.every((f) => f.delta < -10)).toBe(true)
    expect(r.falaises.some((f) => f.cause.article === 'Art. 1657, 1 bis')).toBe(true)
    expect(r.picsMarginaux.every((p) => p.tauxMaximalPct > 60 && p.fin > p.debut)).toBe(true)
    expect(r.picsMarginaux.some((p) => p.debut <= 12_191 && p.fin >= 12_192)).toBe(true)
  })

  test('donne une courbe croissante en revenu qui montre les falaises', () => {
    const { courbe } = chasserFalaises(famille, { min: 10_000, max: 15_000, pas: 1 })
    expect(courbe[0]?.revenu).toBe(10_000)
    expect(courbe.at(-1)?.revenu).toBe(15_000)
    expect(courbe.every((p, i) => i === 0 || p.revenu > (courbe[i - 1]?.revenu ?? 0))).toBe(true)
    expect(courbe.some((p) => p.revenu === 12_192)).toBe(true)
  })

  test('ne trouve rien pour une personne seule sans aide, hors du seuil de 61 €', () => {
    const { falaises } = chasserFalaises(seul)
    expect(falaises.map((f) => [f.revenuAvant, f.delta])).toEqual([[17_595, -61]])
  })

  test('refuse des bornes incohérentes', () => {
    expect(() => chasserFalaises(seul, { min: 10, max: 5 })).toThrow(RangeError)
    expect(() => chasserFalaises(seul, { pas: 0 })).toThrow(RangeError)
  })
})

describe('Réformes', () => {
  const ecart = (id: string, situation: SituationFoyer) => simulerReforme(situation, id).ecartNetEuros

  test('chaque réforme expose ses hypothèses et cinq foyers types', () => {
    expect(REFORMES_CATALOGUE.length).toBeGreaterThanOrEqual(6)
    for (const { id, hypotheses, articlesModifies } of REFORMES_CATALOGUE) {
      expect(hypotheses.length).toBeGreaterThan(0)
      expect(articlesModifies.length).toBeGreaterThan(0)
      const r = simulerReforme(famille, id)
      expect(r.foyersTypes).toHaveLength(5)
      expect(r.avant).toEqual(calculerSituation(famille))
      // Chaque réforme change le résultat d'au moins un foyer type ou d'une falaise.
      const agit =
        r.foyersTypes.some((f) => f.ecartNetEuros !== 0) ||
        r.impactFalaises.avant.nombre !== r.impactFalaises.apres.nombre
      expect([id, agit || id === 'plafond-quotient-familial-2500']).toEqual([id, true])
    }
    expect(new Set(REFORMES_CATALOGUE.map((r) => r.categorie)).size).toBe(3)
    expect(() => simulerReforme(famille, 'inconnue')).toThrow(RangeError)
  })

  test('calcule des écarts vérifiés à la main', () => {
    // 1 448 € − 242 € = 1 206 € au lieu de 1 244 €.
    expect(ecart('indexation-bareme-2-pourcent', { ...seul, revenuNetImposableEuros: 25_000 })).toBe(38)
    // La décote de 379 € disparaît.
    expect(ecart('suppression-decote', { ...seul, revenuNetImposableEuros: 22_000 })).toBe(-379)
    // Deux demi-parts : 2 × (2 500 € − 1 807 €).
    const aise = { ...famille, logement: undefined, revenuNetImposableEuros: 200_000 }
    expect(ecart('plafond-quotient-familial-2500', aise)).toBe(1386)
    // 60 € deviennent dus.
    expect(ecart('suppression-seuil-61', { ...seul, revenuNetImposableEuros: 17_595 })).toBe(-60)
    // 20 % × (50 000 € − 11 600 €) = 7 680 € au lieu de 8 104 €.
    expect(ecart('taux-unique-20-pourcent', { ...seul, revenuNetImposableEuros: 50_000 })).toBe(424)
    // 8 % × 17 979 € + 32 % × 20 421 € = 7 973,04 € au lieu de 8 104 €.
    expect(ecart('bareme-plus-progressif', { ...seul, revenuNetImposableEuros: 50_000 })).toBe(131)
  })

  test('adoucit la sortie du RSA et supprime le seuil de 61 €', () => {
    const lissage = simulerReforme(famille, 'lissage-sortie-rsa-apl').impactFalaises
    expect(lissage.avant.plusForte?.delta).toBe(-1055.96)
    // Reste surtout la fin de la prime d'activité, sous 15 € par mois, que la réforme ne touche pas.
    expect(lissage.apres.plusForte).toMatchObject({ delta: -179, cause: { article: 'Art. D. 846-2' } })
    expect(comparerTransition(famille, 1, droitReforme('lissage-sortie-rsa-apl')).ecarts).toMatchObject({
      aideLogement: 0,
      revenuDisponible: -71.96,
    })
    const seuil = simulerReforme(seul, 'suppression-seuil-61').impactFalaises
    expect([seuil.avant.nombre, seuil.apres.nombre]).toEqual([1, 0])
  })

  test('ne modifie pas le droit en vigueur', () => {
    const copie = structuredClone(DROIT_EN_VIGUEUR)
    for (const { id } of REFORMES_CATALOGUE) simulerReforme(seul, id)
    expect(DROIT_EN_VIGUEUR).toEqual(copie)
  })
})

describe('Enquêtes', () => {
  test('six dossiers complets, aux chiffres recalculés', () => {
    expect(ENQUETES.map((e) => e.slug)).toEqual([
      'falaise-rsa-apl',
      'pic-decote-43-pourcent',
      'seuil-recouvrement-61-euros',
      'ecart-outre-mer-openfisca',
      'frais-reels-code-m-dgfip',
      'numeros-detournes-legi',
    ])
    const titre = (i: number) => ENQUETES[i]?.titre.replace(/\s/g, ' ')
    expect(titre(0)).toBe('Sortie du RSA : une baisse de 1 056 € sur le revenu disponible')
    expect(titre(1)).toBe('Un taux marginal de 43,58 % à l’entrée de la tranche à 30 %')
    expect(titre(2)).toBe('Seuil de recouvrement : 62 € d’impôt dès 17 596 €')
    for (const e of ENQUETES) {
      for (const liste of [e.histoire, e.ceQueDitLaLoi, e.ceQueCelaChange, e.limites, e.sources]) {
        expect(liste.length).toBeGreaterThan(0)
      }
    }
  })

  test('la falaise RSA distingue la comparaison annuelle de la transition mensuelle', () => {
    const e = ENQUETES.find((enquete) => enquete.slug === 'falaise-rsa-apl')
    expect(e?.chiffreChoc.legende).toContain('deux revenus stables')
    expect(e?.chapeau).toContain('Ce n’est pas la perte des douze premiers mois')
    expect(e?.limites.join(' ')).toContain('82 € de moins ce mois-là')
    expect(
      e?.sources.some((source) => source.url?.includes('2799072dca3033189627c8a2eaf6c609beb4e8b9')),
    ).toBeTrue()
  })

  test('ne donne un badge qu’aux calculs, et « confronté » qu’à ce qui a été comparé', () => {
    expect(ENQUETES.map((e) => e.statut)).toEqual([
      'compile',
      'compile',
      'confronte',
      'confronte',
      'confronte',
      undefined,
    ])
    expect(ENQUETES[3]?.titre.replace(/\s/g, ' ')).toBe('62 € d’écart outre-mer entre Catala et OpenFisca')
  })

  test('n’emploie pas le vocabulaire réservé d’AGENTS.md', () => {
    const textePublic = JSON.stringify([ENQUETES, REFORMES_CATALOGUE])
    expect(textePublic).not.toMatch(/prouv|vérifi|bug de la loi/i)
  })

  test('chaque fichier cité existe', async () => {
    const racine = join(import.meta.dir, '../../..')
    for (const { chemin } of ENQUETES.flatMap((e) => e.sources)) {
      if (chemin) expect([chemin, await Bun.file(join(racine, chemin)).exists()]).toEqual([chemin, true])
    }
  })
})
