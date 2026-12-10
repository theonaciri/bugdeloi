"""Rejeu N4 de l'article 53 A du CGI.

Source : DILA (LEGI), LEGIARTI000006302451@1999-03-31.
https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006302451
Auteur du rejeu : famille openai, modèle gpt-6.2-sol.
"""

from datetime import date, timedelta
from itertools import product
from random import Random


VERSION_START = date(1999, 3, 31)
DAY = timedelta(days=1)
SEED = 20261210
HORS_VERSION = "hors version"


def reference(application, annee, micro, reserve):
    if application < VERSION_START:
        return HORS_VERSION
    if micro or reserve:
        return False
    return annee in range(1999, application.year + 1)


def catala(mod, rt, application, annee, micro, reserve):
    inputs = mod.DeclarationAnnuelleResultat53AIn(
        date_d_application_in=rt.Date(application.timetuple()[:3]),
        annee_du_resultat_in=rt.Integer(annee),
        regime_50_0_in=rt.Bool(micro),
        reserve_302_septies_a_bis_in=rt.Bool(reserve),
    )
    result = mod.declaration_annuelle_resultat53_a(inputs)
    return bool(result.declaration_annuelle_requise_selon_53_a)


def run_differential(mod, rt):
    versions = (VERSION_START - DAY, VERSION_START, VERSION_START + DAY)
    situations = ((False, False), (True, False), (False, True))
    boundary_cases = [
        (d, annee, micro, reserve)
        for d, annee, (micro, reserve) in product(
            (*versions, date(2000, 12, 31)), (1998, 1999, 2000), situations
        )
        if annee <= d.year
    ]
    rng = Random(SEED)
    # Tirage sans remise de dates applicables au-delà des trois jours de borne.
    horizon = (date(2026, 12, 10) - VERSION_START).days
    dates = [VERSION_START + offset * DAY for offset in rng.sample(range(2, horizon + 1), 3_334)]
    generated_cases = [
        (d, rng.randint(1998, d.year), micro, reserve)
        for d, (micro, reserve) in product(dates, situations)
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
            "1999-03-31 : veille, jour et lendemain du début de la version.",
            'Résultats 1998, 1999 et 2000 : avant, pendant et après la première année visée.',
            'Régime 50-0 ou réserve 302 septies A bis exercés séparément.',
        ],
        "divergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            "Un compte, pas une probabilité. DeclarationAnnuelleResultat53A (Catala 1.3.2, cible Python) "
            "comparé à une lecture indépendante de LEGIARTI000006302451@1999-03-31."
            ' Le périmètre retient la portée de la note (1) et de la réserve documentée dans l’interface.'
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
        'premiere-annee-exclue',
        'Écarte les résultats de la première année visée.',
        'année_du_résultat >= 1999',
        'année_du_résultat > 1999',
    ),
    (
        'reserve-ignoree',
        'Impose la déclaration même si la réserve s’applique.',
        'et non réserve_302_septies_a_bis',
        '',
    ),
    (
        'regime-50-0-inclus',
        'Impose la déclaration aux contribuables du régime 50-0.',
        'et non régime_50_0',
        '',
    ),
]
