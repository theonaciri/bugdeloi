"""Rejeu N4 de l'article 39 quinquies du CGI.

Source : DILA (LEGI), LEGIARTI000006302337@1979-07-01.
https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006302337
Auteur du rejeu : famille openai, modèle gpt-6.2-sol.
"""

from datetime import date, timedelta
from itertools import product
from random import Random


VERSION_START = date(1979, 7, 1)
DAY = timedelta(days=1)
SEED = 20261210
HORS_VERSION = "hors version"


def reference(application, organisme, conditions, montant):
    if application < VERSION_START:
        return HORS_VERSION
    if not organisme or not conditions:
        return None
    return montant


def catala(mod, rt, application, organisme, conditions, montant):
    inputs = mod.AideFondsPerdusFraisGenerauxIn(
        date_d_application_in=rt.Date(application.timetuple()[:3]),
        aide_a_fonds_perdus_in=rt.Money(montant),
        organisme_vise_in=rt.Bool(organisme),
        conditions_decret_remplies_in=rt.Bool(conditions),
    )
    result = mod.aide_fonds_perdus_frais_generaux(inputs)
    amount = result.montant_pouvant_etre_porte_en_frais_generaux.value
    return None if amount is None else int(amount)


def run_differential(mod, rt):
    versions = (VERSION_START - DAY, VERSION_START, VERSION_START + DAY)
    situations = tuple(product((False, True), repeat=2))
    boundary_cases = [(d, o, c, 1_250_000) for d, (o, c) in product(versions, situations)]
    rng = Random(SEED)
    # Tirage sans remise de dates applicables au-delà des trois jours de borne.
    horizon = (date(2026, 12, 10) - VERSION_START).days
    dates = [VERSION_START + offset * DAY for offset in rng.sample(range(2, horizon + 1), 2_500)]
    generated_cases = [
        (d, o, c, rng.randint(1, 100_000_000)) for d, (o, c) in product(dates, situations)
    ]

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
            "1979-07-01 : veille, jour et lendemain du début de la version.",
            'Organisme visé et conditions réglementaires remplies : les quatre combinaisons.',
        ],
        "divergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            "Un compte, pas une probabilité. AideFondsPerdusFraisGeneraux (Catala 1.3.2, cible Python) "
            "comparé à une lecture indépendante de LEGIARTI000006302337@1979-07-01."
        ),
    }


MUTANTS = [
    (
        'debut-exclusif',
        'Exclut le premier jour de validité de la version.',
        'assertion date_d_application >= |1979-07-01|',
        'assertion date_d_application > |1979-07-01|',
    ),
    (
        'organismes-elargis',
        'Écarte le critère du bénéficiaire visé.',
        'si organisme_visé et conditions_décret_remplies',
        'si conditions_décret_remplies',
    ),
    (
        'decret-ignore',
        'Écarte les conditions du décret.',
        'si organisme_visé et conditions_décret_remplies',
        'si organisme_visé',
    ),
    (
        'aide-reduite',
        'Ne permet de déduire que la moitié de l’aide.',
        'alors Présent contenu aide_à_fonds_perdus',
        'alors Présent contenu (aide_à_fonds_perdus / 2,0)',
    ),
]
