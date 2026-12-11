"""Rejeu N4 de l'article 69 C du CGI.

Source : DILA (LEGI), LEGIARTI000006302479@1984-07-20.
https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006302479
Auteur du rejeu : famille openai, modèle gpt-6.2-sol.
"""

from datetime import date, timedelta
from itertools import product
from random import Random


VERSION_START = date(1984, 7, 20)
DAY = timedelta(days=1)
SEED = 20261210
HORS_VERSION = "hors version"


def reference(application, operations, profit):
    if application < VERSION_START:
        return HORS_VERSION
    # Le bénéfice réel ne résulte de cet article que pour le profit agricole visé
    # de la personne exerçant les opérations prévues, indépendamment de ses recettes.
    if not profit:
        return False
    return operations


def catala(mod, rt, application, operations, profit):
    inputs = mod.RegimeReelProfitsAgricoles69CIn(
        date_d_application_in=rt.Date(application.timetuple()[:3]),
        operations_commerciales_visees_in=rt.Bool(operations),
        profit_agricole_personnel_ou_societe_hors_is_in=rt.Bool(profit),
    )
    result = mod.regime_reel_profits_agricoles69_c(inputs)
    return bool(result.regime_reel_obligatoire_selon_69_c)


def run_differential(mod, rt):
    versions = (VERSION_START - DAY, VERSION_START, VERSION_START + DAY)
    situations = tuple(product((False, True), repeat=2))
    boundary_cases = list(product(versions, *[(False, True)] * 2))
    rng = Random(SEED)
    # Tirage sans remise de dates applicables au-delà des trois jours de borne.
    horizon = (date(2026, 12, 10) - VERSION_START).days
    dates = [VERSION_START + offset * DAY for offset in rng.sample(range(2, horizon + 1), 2_500)]
    generated_cases = [(d, o, p) for d, (o, p) in product(dates, situations)]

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
            "1984-07-20 : veille, jour et lendemain du début de la version.",
            'Opérations commerciales visées et profit agricole personnel ou hors IS : les quatre combinaisons.',
        ],
        "divergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            "Un compte, pas une probabilité. RegimeReelProfitsAgricoles69C (Catala 1.3.2, cible Python) "
            "comparé à une lecture indépendante de LEGIARTI000006302479@1984-07-20."
        ),
    }


MUTANTS = [
    (
        'debut-exclusif',
        'Exclut le premier jour de validité de la version.',
        'assertion date_d_application >= |1984-07-20|',
        'assertion date_d_application > |1984-07-20|',
    ),
    (
        'operations-elargies',
        'Impose le bénéfice réel aux personnes sans opération commerciale visée.',
        'opérations_commerciales_visées et profit_agricole_personnel_ou_société_hors_is',
        'profit_agricole_personnel_ou_société_hors_is',
    ),
    (
        'profits-elargis',
        'Impose le bénéfice réel aux profits hors champ.',
        'opérations_commerciales_visées et profit_agricole_personnel_ou_société_hors_is',
        'opérations_commerciales_visées',
    ),
    (
        'profits-exclus',
        'Écarte le régime réel pour les profits visés.',
        'opérations_commerciales_visées et profit_agricole_personnel_ou_société_hors_is',
        'faux',
    ),
]
