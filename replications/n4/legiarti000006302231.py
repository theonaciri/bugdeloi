"""Rejeu N4 du CGI, article 29 (LEGIARTI000006302231, version du 2005-01-01)."""

from contextlib import redirect_stdout
from datetime import date, timedelta
from io import StringIO
from random import Random

VERSION_START = date(2005, 1, 1)
OPEN_END_SENTINEL = date(2999, 1, 1)
ONE_DAY = timedelta(days=1)
SEED = 20261210

SCOPE = "RevenuBrutLocation"
REFERENCE_IMPLEMENTATION = (
    "Implémentation Python directe du CGI, article 29 (LEGIARTI000006302231, "
    "version applicable à compter du 2005-01-01)."
)

MUTANTS = [
    (
        "29-debut-exclusif",
        "Exclut le premier jour de validité de la version.",
        "assertion date_d_application >= |2005-01-01|",
        "assertion date_d_application > |2005-01-01|",
    ),
    (
        "29-reserve-inversee",
        "Inverse la condition de réserve des articles 33 ter et 33 quater.",
        "si réserve_33_ter_ou_33_quater alors Absent",
        "si non réserve_33_ter_ou_33_quater alors Absent",
    ),
    (
        "29-reserve-ignoree",
        "Ignore la réserve des articles 33 ter et 33 quater.",
        "si réserve_33_ter_ou_33_quater alors Absent",
        "si faux alors Absent",
    ),
    (
        "29-depenses-soustraites",
        "Soustrait les dépenses du propriétaire mises à la charge des locataires au lieu de les ajouter.",
        "+ dépenses_propriétaire_transférées",
        "- dépenses_propriétaire_transférées",
    ),
    (
        "29-subventions-omises",
        "Omet les subventions et indemnités destinées à financer des charges déductibles.",
        "+ subventions_et_indemnités_pour_charges_déductibles)",
        ")",
    ),
]


def reference_outcome(
    application_date,
    recettes_cents,
    depenses_cents,
    subventions_cents,
    reserve_33_ter_ou_quater,
):
    if application_date < VERSION_START:
        return "hors_version"
    if reserve_33_ter_ou_quater:
        return None
    return recettes_cents + depenses_cents + subventions_cents


def catala_outcome(
    mod,
    rt,
    application_date,
    recettes_cents,
    depenses_cents,
    subventions_cents,
    reserve_33_ter_ou_quater,
):
    args = mod.RevenuBrutLocationIn(
        date_d_application_in=rt.Date(
            application_date.year, application_date.month, application_date.day
        ),
        recettes_brutes_proprietaire_in=rt.Money(recettes_cents),
        depenses_proprietaire_transferees_in=rt.Money(depenses_cents),
        subventions_et_indemnites_pour_charges_deductibles_in=rt.Money(
            subventions_cents
        ),
        reserve_33_ter_ou_33_quater_in=rt.Bool(reserve_33_ter_ou_quater),
    )
    try:
        with redirect_stdout(StringIO()):
            result = mod.revenu_brut_location(args)
        opt = result.revenu_brut_selon_29
        return None if opt.value is None else int(opt.value)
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
    boundary_amounts = (0, 1, 100, 100_00, 960_000)

    cases = []
    for d in boundary_dates:
        for reserve in (False, True):
            for amt in boundary_amounts:
                cases.append((d, amt, amt, amt, reserve))
    threshold_count = len(cases)

    span_days = (date(2040, 12, 31) - VERSION_START).days
    for _ in range(10_200):
        d = VERSION_START + rng.randint(0, span_days) * ONE_DAY
        recettes = rng.randint(0, 500_000_00)
        depenses = rng.randint(0, 50_000_00)
        subventions = rng.randint(0, 50_000_00)
        reserve = rng.choice((False, True))
        cases.append((d, recettes, depenses, subventions, reserve))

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
                        "recettes_cents": case[1],
                        "depenses_cents": case[2],
                        "subventions_cents": case[3],
                        "reserve": case[4],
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
            "Début de version : 2004-12-31 (rejet), 2005-01-01 et 2005-01-02 (admis).",
            "Fin ouverte DILA : 2998-12-31, 2999-01-01 et 2999-01-02 (admis).",
            "Bornes monétaires (0 €, 0,01 €, 1 €) croisées avec réserve vrai/faux.",
        ],
        "divergences": divergences,
        "unexplainedDivergences": divergences,
        "samples": samples,
        "note": (
            f"Un compte, pas une probabilité. {SCOPE}, Catala 1.3.2 (Python). "
            f"{REFERENCE_IMPLEMENTATION}"
        ),
    }
