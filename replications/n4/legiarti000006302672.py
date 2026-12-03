"""Rejeu du scope RenvoiDecret124E pour la version LEGI du 1985-12-15."""

from contextlib import redirect_stdout
from datetime import date, timedelta
from io import StringIO

# Métadonnées de la version LEGIARTI000006302672 dans la projection DILA.
VERSION_START = date(1985, 12, 15)
OPEN_END_SENTINEL = date(2999, 1, 1)
ONE_DAY = timedelta(days=1)

REFERENCE_IMPLEMENTATION = (
    "Interprétation directe du renvoi au décret de LEGIARTI000006302672 "
    "(version du 1985-12-15) et de ses métadonnées de validité, en Python datetime."
)

# L'exécuteur run-n4.ts lit les mutations sous forme de tuples
# (id, description, old, new).
MUTANTS = [
    (
        "124e-debut-exclusif",
        "Exclut le premier jour de validité.",
        "assertion date_d_application >= |1985-12-15|",
        "assertion date_d_application > |1985-12-15|",
    ),
    (
        "124e-renvoi-nie",
        "Nie le renvoi à un décret d'application.",
        "définition modalités_124_b_à_d_fixées_par_décret égal à vrai",
        "définition modalités_124_b_à_d_fixées_par_décret égal à faux",
    ),
]


def reference_outcome(application_date):
    if application_date < VERSION_START:
        return "avant_version"
    # L'alinéa unique établit le renvoi au décret pour cette version.
    return True


def catala_outcome(mod, rt, application_date):
    catala_date = rt.Date(
        application_date.year, application_date.month, application_date.day
    )
    try:
        # Le backend Python imprime les assertions rejetées sur stdout.
        # L'exécuteur réserve ce flux au rapport JSON.
        with redirect_stdout(StringIO()):
            result = mod.renvoi_decret124_e(
                mod.RenvoiDecret124EIn(date_d_application_in=catala_date)
            )
        return bool(result.modalites_124_b_a_d_fixees_par_decret)
    except rt.AssertionFailed:
        return "avant_version"
    except rt.CatalaError as error:
        return type(error).__name__


def run_differential(mod, rt):
    boundary_dates = {
        anchor + offset * ONE_DAY
        for anchor in (VERSION_START, OPEN_END_SENTINEL)
        for offset in (-1, 0, 1)
    }
    # Cas distincts, répartis sur la période ouverte et sur les dates antérieures.
    first_sample = VERSION_START + 2 * ONE_DAY
    span_days = (date(3001, 1, 1) - first_sample).days
    in_version_count = 10_000
    in_version_dates = {
        first_sample + (i * span_days // (in_version_count - 1)) * ONE_DAY
        for i in range(in_version_count)
    }
    before_version_dates = {VERSION_START - i * ONE_DAY for i in range(2, 1_002)}
    dates = boundary_dates | in_version_dates | before_version_dates

    divergences = 0
    samples = []
    for application_date in sorted(dates):
        expected = reference_outcome(application_date)
        actual = catala_outcome(mod, rt, application_date)
        if actual != expected:
            divergences += 1
            if len(samples) < 20:
                samples.append(
                    {"date": application_date.isoformat(), "expected": expected, "actual": actual}
                )

    return {
        "scope": "RenvoiDecret124E",
        "referenceImplementation": REFERENCE_IMPLEMENTATION,
        "totalCases": len(dates),
        "thresholdCasesIncluded": len(boundary_dates),
        "thresholdsTested": [
            "Début inclusif : 1985-12-14 (rejet), 1985-12-15 et 1985-12-16 (renvoi vrai).",
            "Fin ouverte DILA : 2998-12-31, 2999-01-01 et 2999-01-02 (renvoi vrai).",
        ],
        "divergences": divergences,
        "unexplainedDivergences": divergences,
        "samples": samples,
        "note": (
            "Un compte, pas une probabilité. RenvoiDecret124E, Catala 1.3.2 (Python). "
            + REFERENCE_IMPLEMENTATION
            + " Échantillonnage déterministe de dates. Le marqueur DILA 2999-01-01 "
            "signale une fin ouverte. L'interface a une seule entrée, de type date."
        ),
    }
