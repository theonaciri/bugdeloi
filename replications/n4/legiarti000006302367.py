"""Rejeu N4 de l'article 39 octies C du CGI.

Source : DILA (LEGI), LEGIARTI000006302367@2004-03-27.
https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006302367
Auteur du rejeu : famille openai, modèle gpt-6.2-sol.
"""

from datetime import date, timedelta
from itertools import product
from random import Random


VERSION_START = date(2004, 3, 27)
DAY = timedelta(days=1)
SEED = 20261210
HORS_VERSION = "hors version"


def reference(application, sector):
    if application < VERSION_START:
        return HORS_VERSION
    return sector in {"banque", "finance", "assurance", "article 35"}


def catala(mod, rt, application, sector):
    enum = mod.ExclusionInvestissementsSectorielsSecteur
    names = {
        "banque": enum.Code.ActiviteBancaire,
        "finance": enum.Code.ActiviteFinanciere,
        "assurance": enum.Code.ActiviteDAssurances,
        "article 35": enum.Code.ActiviteDefinieArticle35,
        "autre": enum.Code.AutreActivite,
    }
    inputs = mod.ExclusionInvestissementsSectorielsIn(
        date_d_application_in=rt.Date(application.timetuple()[:3]),
        secteur_de_l_investissement_in=enum(names[sector], rt.Unit()),
    )
    return bool(mod.exclusion_investissements_sectoriels(inputs).dispositifs_cites_ecartes)


def run_differential(mod, rt):
    versions = (VERSION_START - DAY, VERSION_START, VERSION_START + DAY)
    # L'article énumère quatre secteurs exclus des dispositifs.
    sectors = ("banque", "finance", "assurance", "article 35", "autre")
    boundary_cases = list(product(versions, sectors))
    rng = Random(SEED)
    # Tirage sans remise de dates applicables au-delà des trois jours de borne.
    horizon = (date(2026, 12, 10) - VERSION_START).days
    dates = [VERSION_START + offset * DAY for offset in rng.sample(range(2, horizon + 1), 2_000)]
    generated_cases = list(product(dates, sectors))

    divergences = 0
    samples = []
    for case in (*boundary_cases, *generated_cases):
        expected = reference(*case)
        try:
            actual = catala(mod, rt, *case)
        except rt.AssertionFailed:
            actual = HORS_VERSION
        except rt.CatalaError as error:
            actual = type(error).__name__
        if actual != expected:
            divergences += 1
            if len(samples) < 10:
                samples.append({"inputs": repr(case), "expected": expected, "actual": actual})

    return {
        "totalCases": len(boundary_cases) + len(generated_cases),
        "thresholdCasesIncluded": len(boundary_cases),
        "thresholdsTested": [
            "2004-03-27 : veille, jour et lendemain du début de la version.",
            'Banque, finance, assurances, activité définie à l’article 35 et autre activité.',
        ],
        "divergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            "Un compte, pas une probabilité. ExclusionInvestissementsSectoriels (Catala 1.3.2, cible Python) "
            "comparé à une lecture indépendante de LEGIARTI000006302367@2004-03-27."
        ),
    }


MUTANTS = [
    (
        'debut-exclusif',
        'Exclut le premier jour de validité de la version.',
        'assertion date_d_application >= |2004-03-27|',
        'assertion date_d_application > |2004-03-27|',
    ),
    (
        'banque-incluse',
        'Applique les dispositifs aux activités bancaires.',
        '-- ActivitéBancaire : vrai',
        '-- ActivitéBancaire : faux',
    ),
    (
        'finance-incluse',
        'Applique les dispositifs aux activités financières.',
        '-- ActivitéFinancière : vrai',
        '-- ActivitéFinancière : faux',
    ),
    (
        'assurance-incluse',
        'Applique les dispositifs aux activités d’assurances.',
        '-- ActivitéDAssurances : vrai',
        '-- ActivitéDAssurances : faux',
    ),
    (
        'article35-inclus',
        'Applique les dispositifs aux activités définies à l’article 35.',
        '-- ActivitéDéfinieArticle35 : vrai',
        '-- ActivitéDéfinieArticle35 : faux',
    ),
    (
        'autres-exclues',
        'Écarte les dispositifs pour les autres activités.',
        '-- AutreActivité : faux',
        '-- AutreActivité : vrai',
    ),
]
