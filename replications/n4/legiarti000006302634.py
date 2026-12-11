"""Rejeu N4 de l'article 95 du CGI.

Source : DILA (LEGI), LEGIARTI000006302634@1999-03-31.
https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006302634
Auteur du rejeu : famille openai, modèle gpt-6.2-sol.
"""

from datetime import date, timedelta
from itertools import product
from random import Random


VERSION_START = date(1999, 3, 31)
DAY = timedelta(days=1)
SEED = 20261210
HORS_VERSION = "hors version"


def reference(application, bnc):
    if application < VERSION_START:
        return HORS_VERSION
    if bnc:
        return ("DeclarationControleeDuBeneficeNet", "RegimeDeclaratifSpecial")
    return ()


def catala(mod, rt, application, bnc):
    inputs = mod.RegimesBnc95In(
        date_d_application_in=rt.Date(application.timetuple()[:3]),
        benefice_non_commercial_ou_revenu_assimile_in=rt.Bool(bnc),
    )
    result = mod.regimes_bnc95(inputs)
    return tuple(regime.code.name for regime in result.regimes_envisages)


def run_differential(mod, rt):
    versions = (VERSION_START - DAY, VERSION_START, VERSION_START + DAY)
    boundary_cases = list(product(versions, (False, True)))
    rng = Random(SEED)
    # Tirage sans remise de dates applicables au-delà des trois jours de borne.
    horizon = (date(2026, 12, 10) - VERSION_START).days
    dates = [VERSION_START + offset * DAY for offset in rng.sample(range(2, horizon + 1), 5_000)]
    generated_cases = list(product(dates, (False, True)))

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
            "1999-03-31 : veille, jour et lendemain du début de la version.",
            'Bénéfice non commercial ou assimilé : les deux régimes. Autre revenu : aucun régime au titre de l’article.',
        ],
        "divergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            "Un compte, pas une probabilité. RegimesBnc95 (Catala 1.3.2, cible Python) "
            "comparé à une lecture indépendante de LEGIARTI000006302634@1999-03-31."
        ),
    }


MUTANTS = [
    (
        'debut-exclusif',
        'Exclut le premier jour de validité de la version.',
        'assertion date_d_application >= |1999-03-31|',
        'assertion date_d_application > |1999-03-31|',
    ),
    (
        'declaration-controlee-omise',
        'Omet le régime de la déclaration contrôlée.',
        'alors [DéclarationContrôléeDuBénéficeNet; RégimeDéclaratifSpécial]',
        'alors [RégimeDéclaratifSpécial]',
    ),
    (
        'declaratif-special-omis',
        'Omet le régime déclaratif spécial.',
        'alors [DéclarationContrôléeDuBénéficeNet; RégimeDéclaratifSpécial]',
        'alors [DéclarationContrôléeDuBénéficeNet]',
    ),
    (
        'revenus-elargis',
        'Étend les deux régimes aux autres revenus.',
        'si bénéfice_non_commercial_ou_revenu_assimilé',
        'si vrai',
    ),
]
