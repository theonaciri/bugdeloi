"""Rejeu N4 de l'article 45 du CGI.

Source : DILA (LEGI), LEGIARTI000006302435@1979-07-01.
https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006302435
Auteur du rejeu : famille openai, modèle gpt-6.2-sol.
"""

from datetime import date, timedelta
from itertools import product
from random import Random


VERSION_START = date(1979, 7, 1)
DAY = timedelta(days=1)
SEED = 20261210
HORS_VERSION = "hors version"


def reference(application, variation):
    if application < VERSION_START:
        return HORS_VERSION
    return variation >= date(1959, 7, 1)


def catala(mod, rt, application, variation):
    inputs = mod.RevisionBilansVariationsPrixIn(
        date_d_application_in=rt.Date(application.timetuple()[:3]),
        date_de_variation_des_prix_in=rt.Date(variation.timetuple()[:3]),
    )
    result = mod.revision_bilans_variations_prix(inputs)
    return bool(result.faculte_de_revision_supprimee_selon_45)


def run_differential(mod, rt):
    versions = (VERSION_START - DAY, VERSION_START, VERSION_START + DAY)
    cutoff = date(1959, 6, 30)
    variations = (cutoff - DAY, cutoff, cutoff + DAY)
    boundary_cases = list(product(versions, variations))
    rng = Random(SEED)
    # Tirage sans remise de dates applicables au-delà des trois jours de borne.
    horizon = (date(2026, 12, 10) - VERSION_START).days
    dates = [VERSION_START + offset * DAY for offset in rng.sample(range(2, horizon + 1), 3_334)]
    generated_cases = [
        (d, cutoff + DAY * (rng.randint(2, 365) * side))
        for d, side in product(dates, (-1, 0, 1))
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
            '1959-06-30 : veille, jour et lendemain du dernier jour non visé par la suppression.',
        ],
        "divergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            "Un compte, pas une probabilité. RevisionBilansVariationsPrix (Catala 1.3.2, cible Python) "
            "comparé à une lecture indépendante de LEGIARTI000006302435@1979-07-01."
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
        'jour-charniere-inclus',
        'Inclut les variations du 30 juin 1959 dans la suppression.',
        'date_de_variation_des_prix > |1959-06-30|',
        'date_de_variation_des_prix >= |1959-06-30|',
    ),
    (
        'suppression-inversee',
        'Retient les variations anciennes au lieu des variations postérieures.',
        'date_de_variation_des_prix > |1959-06-30|',
        'date_de_variation_des_prix < |1959-06-30|',
    ),
    (
        'suppression-retardee',
        'Reporte d’un jour la suppression.',
        'date_de_variation_des_prix > |1959-06-30|',
        'date_de_variation_des_prix > |1959-07-01|',
    ),
]
