"""Rejeu N4 de la version LEGIARTI000006305206 applicable depuis le 1979-07-01."""

import sys
from contextlib import redirect_stdout
from datetime import date, timedelta
from random import Random


# LEGIARTI000006305206, date de début de version publiée par la DILA.
VERSION_START = date(1979, 7, 1)
ONE_DAY = timedelta(days=1)
SEED = 20261203
SCOPE = "RenvoiFormalitéFusionnée659"
REFERENCE = "Python datetime, lecture directe de LEGIARTI000006305206@1979-07-01"

# Le score porte sur la mutation de frontière de la condition du scope.
# Le test Catala existant ne détecte pas la suppression de cette assertion
# (diagnostic séparé). Le différentiel exerce aussi le rejet de la veille.
# L'énumération de sortie comporte un seul cas.
MUTANTS = [
    (
        "debut-exclusif",
        "Exclure le premier jour de validité de la version LEGI",
        "assertion date_d_application >= |1979-07-01|",
        "assertion date_d_application > |1979-07-01|",
    ),
]


def reference_source(application_date):
    if application_date < VERSION_START:
        return "hors version"
    # LEGIARTI000006305206, alinéa unique : les modalités relèvent d'un décret.
    return "DecretDeLArticle659"


def run_differential(mod, rt):
    boundary_dates = (VERSION_START - ONE_DAY, VERSION_START, VERSION_START + ONE_DAY)
    # Horizon synthétique pour échantillonner des dates distinctes après la
    # borne. La version LEGI ne comporte aucune date de fin connue.
    horizon = date(2100, 12, 31)
    offsets = Random(SEED).sample(range(2, (horizon - VERSION_START).days + 1), 10_000)
    dates = [*boundary_dates, *(VERSION_START + timedelta(days=n) for n in offsets)]

    divergences = 0
    samples = []
    for application_date in dates:
        expected = reference_source(application_date)
        args = mod.RenvoiFormaliteFusionnee659In(
            date_d_application_in=rt.Date(
                application_date.year, application_date.month, application_date.day
            ),
        )
        try:
            # Catala écrit le diagnostic de l'assertion sur stdout.
            # Le harnais réserve ce flux au rapport JSON.
            with redirect_stdout(sys.stderr):
                result = mod.renvoi_formalite_fusionnee659(args)
            actual = result.source_des_modalites_de_la_formalite_fusionnee.code.name
        except rt.AssertionFailed:
            actual = "hors version"
        except rt.CatalaError as error:
            actual = type(error).__name__

        if actual != expected:
            divergences += 1
            if len(samples) < 10:
                samples.append(
                    {"date": application_date.isoformat(), "expected": expected, "actual": actual}
                )

    return {
        "totalCases": len(dates),
        "thresholdCasesIncluded": len(boundary_dates),
        "thresholdsTested": [
            "1979-06-30 : veille du début de version, assertion attendue",
            "1979-07-01 : début inclus de la version, sortie DécretDeLArticle659",
            "1979-07-02 : lendemain du début de version, sortie DécretDeLArticle659",
        ],
        "divergences": divergences,
        "unexplainedDivergences": divergences,
        "samples": samples,
        "seed": SEED,
        "referenceImplementation": REFERENCE,
        "scope": SCOPE,
        "note": (
            f"Un compte, pas une probabilité. {SCOPE} calculé par Catala 1.3.2 "
            f"(cible Python) contre {REFERENCE}. La date est la seule entrée. "
            "La version est sans date de fin connue et la sortie est univoque."
        ),
    }
