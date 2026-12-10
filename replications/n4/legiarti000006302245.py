"""Rejeu N4 du CGI, article 33 quater (LEGIARTI000006302245, version du 1991-06-24)."""

from contextlib import redirect_stdout
from datetime import date, timedelta
from io import StringIO
from random import Random

VERSION_START = date(1991, 6, 24)
OPEN_END_SENTINEL = date(2999, 1, 1)
ONE_DAY = timedelta(days=1)
SEED = 20261210

SCOPE = "MontantsFonciersHorsTva"
REFERENCE_IMPLEMENTATION = (
    "Implémentation Python directe du CGI, article 33 quater (LEGIARTI000006302245, "
    "version applicable à compter du 1991-06-24)."
)

MUTANTS = [
    (
        "33quater-debut-exclusif",
        "Exclut le premier jour de validité de la version.",
        "assertion date_d_application >= |1991-06-24|",
        "assertion date_d_application > |1991-06-24|",
    ),
    (
        "33quater-redevable-inverse",
        "Inverse la condition d'assujettissement à la TVA sur les loyers.",
        "si redevable_tva_sur_loyers",
        "si non redevable_tva_sur_loyers",
    ),
    (
        "33quater-toujours-present",
        "Retourne les montants même lorsque la personne n'est pas redevable de la TVA.",
        "si redevable_tva_sur_loyers",
        "si vrai",
    ),
    (
        "33quater-recettes-nulles",
        "Met à zéro les recettes brutes retenues.",
        "-- recettes_brutes: recettes_brutes_ht",
        "-- recettes_brutes: 0 €",
    ),
    (
        "33quater-depenses-nulles",
        "Met à zéro les dépenses déductibles retenues.",
        "-- dépenses_déductibles: dépenses_déductibles_ht",
        "-- dépenses_déductibles: 0 €",
    ),
]


def reference_outcome(application_date, redevable_tva, recettes_cents, depenses_cents):
    if application_date < VERSION_START:
        return "hors_version"
    if not redevable_tva:
        return None
    return (recettes_cents, depenses_cents)


def catala_outcome(
    mod, rt, application_date, redevable_tva, recettes_cents, depenses_cents
):
    args = mod.MontantsFonciersHorsTvaIn(
        date_d_application_in=rt.Date(
            application_date.year, application_date.month, application_date.day
        ),
        redevable_tva_sur_loyers_in=rt.Bool(redevable_tva),
        recettes_brutes_ht_in=rt.Money(recettes_cents),
        depenses_deductibles_ht_in=rt.Money(depenses_cents),
    )
    try:
        with redirect_stdout(StringIO()):
            result = mod.montants_fonciers_hors_tva(args)
        opt = result.montants_retenus_selon_33_quater
        if opt.value is None:
            return None
        return (int(opt.value.recettes_brutes), int(opt.value.depenses_deductibles))
    except rt.AssertionFailed:
        return "hors_version"
    except rt.CatalaError as error:
        return type(error).__name__


def run_differential(mod, rt):
    rng = Random(SEED)
    boundary_dates = (
        VERSION_START - ONE_DAY,
        VERSION_START,
        VERSION_START + ONE_DAY,
        OPEN_END_SENTINEL - ONE_DAY,
        OPEN_END_SENTINEL,
        OPEN_END_SENTINEL + ONE_DAY,
    )
    boundary_amounts = (0, 1, 100, 3_000_000)

    cases = []
    for d in boundary_dates:
        for redevable in (False, True):
            for amt in boundary_amounts:
                cases.append((d, redevable, amt, amt // 3))
    threshold_count = len(cases)

    span_days = (date(2040, 12, 31) - VERSION_START).days
    for _ in range(10_200):
        d = VERSION_START + rng.randint(0, span_days) * ONE_DAY
        redevable = rng.choice((False, True))
        recettes = rng.randint(0, 1_000_000_00)
        depenses = rng.randint(0, 500_000_00)
        cases.append((d, redevable, recettes, depenses))

    divergences = 0
    samples = []
    for case in cases:
        expected = reference_outcome(*case)
        actual = catala_outcome(mod, rt, *case)
        if actual != expected:
            divergences += 1
            if len(samples) < 20:
                samples.append(
                    {
                        "date": case[0].isoformat(),
                        "redevable_tva": case[1],
                        "recettes_ht_cents": case[2],
                        "depenses_ht_cents": case[3],
                        "expected": expected,
                        "actual": actual,
                    }
                )

    return {
        "scope": SCOPE,
        "seed": SEED,
        "referenceImplementation": REFERENCE_IMPLEMENTATION,
        "totalCases": len(cases),
        "thresholdCasesIncluded": threshold_count,
        "thresholdsTested": [
            "Début de version : 1991-06-23 (rejet), 1991-06-24 et 1991-06-25 (admis).",
            "Fin ouverte DILA : 2998-12-31, 2999-01-01 et 2999-01-02 (admis).",
            "Redevable TVA vrai/faux sur montants bornes (0 €, 0,01 €, 1 €).",
        ],
        "divergences": divergences,
        "unexplainedDivergences": divergences,
        "samples": samples,
        "note": (
            f"Un compte, pas une probabilité. {SCOPE}, Catala 1.3.2 (Python). "
            f"{REFERENCE_IMPLEMENTATION}"
        ),
    }
