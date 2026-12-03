"""Rejeu différentiel et mutations de l'article 890 du CGI.

Source : DILA (LEGI), LEGIARTI000006305595, version du 1979-07-01.
https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006305595
Auteur du rejeu : famille openai, modèle gpt-6.2-sol.
"""

from contextlib import redirect_stdout
from datetime import date, timedelta
from itertools import product
from random import Random
import sys


VERSION_START = date(1979, 7, 1)
SEED = 20261203
ONE_DAY = timedelta(days=1)


def reference(application_date, statutory_exemption):
    """Renvoie la dispense imputable à l'article 890. None indique une autre version."""
    if application_date < VERSION_START:
        return None

    # L'alinéa attache la dispense à toute exemption prévue par la loi fiscale.
    # L'absence d'une telle exemption ne donne aucune dispense au titre de cet article.
    return statutory_exemption


def run_differential(mod, rt):
    boundary_dates = (VERSION_START - ONE_DAY, VERSION_START, VERSION_START + ONE_DAY)
    boundary_cases = list(product(boundary_dates, (False, True)))

    # Tirage sans remise parmi les dates applicables jusqu'à un horizon fixe de test.
    last_test_date = date(2026, 12, 3)
    day_offsets = Random(SEED).sample(range(2, (last_test_date - VERSION_START).days + 1), 5_000)
    sampled_dates = (VERSION_START + timedelta(days=offset) for offset in day_offsets)
    cases = boundary_cases + list(product(sampled_dates, (False, True)))

    divergences = 0
    samples = []
    for application_date, statutory_exemption in cases:
        expected = reference(application_date, statutory_exemption)
        inputs = mod.DispenseFormaliteTimbre890In(
            date_d_application_in=rt.Date(
                application_date.year, application_date.month, application_date.day
            ),
            appreciation_exemption_de_droits_de_timbre_prevue_par_loi_fiscale_in=rt.Bool(
                statutory_exemption
            ),
        )
        try:
            # Catala peut imprimer le contexte d'une assertion sur stdout.
            # L'exécuteur réserve stdout au rapport JSON.
            with redirect_stdout(sys.stderr):
                result = mod.dispense_formalite_timbre890(inputs)
            observed = bool(result.dispense_de_formalite_selon_890)
        except rt.AssertionFailed:
            observed = None
        except rt.CatalaError as error:
            observed = type(error).__name__

        if observed != expected:
            divergences += 1
            if len(samples) < 10:
                samples.append(
                    {
                        "date_d_application": application_date.isoformat(),
                        "exemption_prevue_par_loi_fiscale": statutory_exemption,
                        "expected": expected,
                        "observed": observed,
                    }
                )

    return {
        "totalCases": len(cases),
        "thresholdCasesIncluded": len(boundary_cases),
        "thresholdsTested": [
            "1979-06-30 : avant la version, assertion attendue",
            "1979-07-01 : premier jour applicable",
            "1979-07-02 : lendemain du début de version",
            "Exemption prévue par la loi fiscale : vrai et faux à chaque date",
        ],
        "divergences": divergences,
        "unexplainedDivergences": divergences,
        "samples": samples,
        "seed": SEED,
        "referenceImplementation": "Python indépendant, DILA LEGIARTI000006305595@1979-07-01",
        "scope": "DispenseFormalitéTimbre890",
        "note": (
            "Un compte, pas une probabilité. DispenseFormalitéTimbre890 (Catala 1.3.2, cible Python) "
            "comparé à une lecture indépendante de LEGIARTI000006305595@1979-07-01. "
            "La version n'a pas de fin connue et l'alinéa ne fixe aucun seuil monétaire. "
            "Dans les échantillons, une valeur nulle désigne un rejet par assertion."
        ),
    }


# run-n4.ts lit les mutants sous forme de quadruplets (id, description, old, new).
_DEFINITION = "définition dispense_de_formalité_selon_890 égal à "
_EXEMPTION = "appréciation_exemption_de_droits_de_timbre_prévue_par_loi_fiscale"
_DATE_ASSERTION = "assertion date_d_application >= |1979-07-01|"

MUTANTS = [
    (
        "dispense-inversee",
        "Inverse l'effet de l'exemption sur la formalité.",
        _DEFINITION + _EXEMPTION,
        _DEFINITION + "non " + _EXEMPTION,
    ),
    (
        "dispense-systematique",
        "Accorde la dispense même en l'absence d'exemption.",
        _DEFINITION + _EXEMPTION,
        _DEFINITION + "vrai",
    ),
    (
        "dispense-jamais",
        "Maintient la formalité même lorsqu'une exemption est prévue.",
        _DEFINITION + _EXEMPTION,
        _DEFINITION + "faux",
    ),
    (
        "premier-jour-exclu",
        "Exclut le premier jour de validité de la version.",
        _DATE_ASSERTION,
        "assertion date_d_application > |1979-07-01|",
    ),
    (
        "veille-acceptee",
        "Accepte la veille du début de la version. Le témoin Catala ne couvre pas ce cas.",
        _DATE_ASSERTION,
        "assertion date_d_application >= |1979-06-30|",
    ),
]
