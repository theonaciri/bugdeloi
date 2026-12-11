"""Rejeu N4 de l'article 39 D du CGI.

Source : DILA (LEGI), LEGIARTI000006302326@1979-07-01.
https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006302326
Auteur du rejeu : famille openai, modèle gpt-6.2-sol.
"""

from datetime import date, timedelta
from itertools import product
from random import Random


VERSION_START = date(1979, 7, 1)
DAY = timedelta(days=1)
SEED = 20261210
HORS_VERSION = "hors version"


def reference(application, sol_autrui, bail, mois):
    if application < VERSION_START:
        return HORS_VERSION
    if bail or not sol_autrui:
        return None
    return (0, mois, 0)


def catala(mod, rt, application, sol_autrui, bail, mois):
    inputs = mod.DureeAmortissementSolAutruiIn(
        date_d_application_in=rt.Date(application.timetuple()[:3]),
        construction_ou_amenagement_sur_sol_d_autrui_in=rt.Bool(sol_autrui),
        bail_a_construction_conforme_in=rt.Bool(bail),
        appreciation_duree_normale_d_utilisation_in=rt.Duration((0, mois, 0)),
    )
    result = mod.duree_amortissement_sol_autrui(inputs)
    duration = result.duree_de_repartition.value
    if duration is None:
        return None
    period = duration.value
    return (0, period.years * 12 + period.months, period.days)


def run_differential(mod, rt):
    versions = (VERSION_START - DAY, VERSION_START, VERSION_START + DAY)
    # Un bail à construction conforme suppose une construction sur le sol du bailleur.
    situations = ((False, False), (True, False), (True, True))
    boundary_cases = [(d, sol, bail, 240) for d, (sol, bail) in product(versions, situations)]
    rng = Random(SEED)
    # Tirage sans remise de dates applicables au-delà des trois jours de borne.
    horizon = (date(2026, 12, 10) - VERSION_START).days
    dates = [VERSION_START + offset * DAY for offset in rng.sample(range(2, horizon + 1), 3_334)]
    generated_cases = [
        (d, sol, bail, rng.randint(60, 600)) for d, (sol, bail) in product(dates, situations)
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
            'Sol propre, sol d’autrui sans bail conforme et sol d’autrui avec bail conforme.',
        ],
        "divergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            "Un compte, pas une probabilité. DureeAmortissementSolAutrui (Catala 1.3.2, cible Python) "
            "comparé à une lecture indépendante de LEGIARTI000006302326@1979-07-01."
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
        'bail-inclus',
        'Étend la répartition au bail à construction conforme.',
        'et non bail_à_construction_conforme',
        '',
    ),
    (
        'sol-propre-inclus',
        'Étend la répartition aux constructions sur sol propre.',
        'si construction_ou_aménagement_sur_sol_d_autrui et non bail_à_construction_conforme',
        'si non bail_à_construction_conforme',
    ),
    (
        'duree-augmentee',
        'Ajoute un mois à la durée normale d’utilisation.',
        'alors Présent contenu appréciation_durée_normale_d_utilisation',
        'alors Présent contenu (appréciation_durée_normale_d_utilisation + 1 mois)',
    ),
]
