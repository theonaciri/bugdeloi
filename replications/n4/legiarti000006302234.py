"""Rejeu N4 du CGI, article 30 (LEGIARTI000006302234, version du 2005-01-01)."""

from contextlib import redirect_stdout
from datetime import date, timedelta
from io import StringIO
from random import Random

VERSION_START = date(2005, 1, 1)
OPEN_END_SENTINEL = date(2999, 1, 1)
ONE_DAY = timedelta(days=1)
SEED = 20261210

SCOPE = "RevenuBrutJouissanceReservee"
REFERENCE_IMPLEMENTATION = (
    "Implémentation Python directe du CGI, article 30 (LEGIARTI000006302234, "
    "version applicable à compter du 2005-01-01)."
)

MUTANTS = [
    (
        "30-debut-exclusif",
        "Exclut le premier jour de validité de la version.",
        "assertion date_d_application >= |2005-01-01|",
        "assertion date_d_application > |2005-01-01|",
    ),
    (
        "30-et-au-lieu-de-ou",
        "Exige simultanément la réserve 15-II et le droit de chasse pour exclure le revenu.",
        "si réserve_15_ii ou évaluation_de_la_jouissance_du_droit_de_chasse alors Absent",
        "si réserve_15_ii et évaluation_de_la_jouissance_du_droit_de_chasse alors Absent",
    ),
    (
        "30-chasse-non-exclue",
        "Supprime l'exclusion de la jouissance du droit de chasse.",
        "si réserve_15_ii ou évaluation_de_la_jouissance_du_droit_de_chasse alors Absent",
        "si réserve_15_ii alors Absent",
    ),
    (
        "30-comparaison-ignoree",
        "Ignore le loyer estimé par comparaison même lorsqu'il est présent.",
        "-- Présent contenu loyer : loyer",
        "-- Présent contenu loyer : appréciation_loyer_direct",
    ),
    (
        "30-recettes-soustraites",
        "Soustrait les recettes de l'article 29 alinéa 2 au lieu de les ajouter.",
        "+ recettes_29_alinéa_2)",
        "- recettes_29_alinéa_2)",
    ),
]


def reference_outcome(
    application_date,
    reserve_15_ii,
    loyer_comparaison_cents,
    loyer_direct_cents,
    recettes_29_al2_cents,
    evaluation_chasse,
):
    if application_date < VERSION_START:
        return "hors_version"
    if reserve_15_ii or evaluation_chasse:
        return None
    base = (
        loyer_comparaison_cents
        if loyer_comparaison_cents is not None
        else loyer_direct_cents
    )
    return base + recettes_29_al2_cents


def catala_outcome(
    mod,
    rt,
    application_date,
    reserve_15_ii,
    loyer_comparaison_cents,
    loyer_direct_cents,
    recettes_29_al2_cents,
    evaluation_chasse,
):
    opt_comp = (
        rt.Option(None)
        if loyer_comparaison_cents is None
        else rt.Option(rt.Money(loyer_comparaison_cents))
    )
    args = mod.RevenuBrutJouissanceReserveeIn(
        date_d_application_in=rt.Date(
            application_date.year, application_date.month, application_date.day
        ),
        reserve_15_ii_in=rt.Bool(reserve_15_ii),
        appreciation_loyer_par_comparaison_in=opt_comp,
        appreciation_loyer_direct_in=rt.Money(loyer_direct_cents),
        recettes_29_alinea_2_in=rt.Money(recettes_29_al2_cents),
        evaluation_de_la_jouissance_du_droit_de_chasse_in=rt.Bool(evaluation_chasse),
    )
    try:
        with redirect_stdout(StringIO()):
            result = mod.revenu_brut_jouissance_reservee(args)
        opt = result.revenu_brut_selon_30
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

    cases = []
    for d in boundary_dates:
        for reserve in (False, True):
            for chasse in (False, True):
                for comp in (None, 0, 100, 720_000):
                    cases.append((d, reserve, comp, 600_000, 30_000, chasse))
    threshold_count = len(cases)

    span_days = (date(2040, 12, 31) - VERSION_START).days
    for _ in range(10_200):
        d = VERSION_START + rng.randint(0, span_days) * ONE_DAY
        reserve = rng.choice((False, True))
        chasse = rng.choice((False, True))
        comp = None if rng.random() < 0.4 else rng.randint(0, 200_000_00)
        direct = rng.randint(0, 200_000_00)
        recettes = rng.randint(0, 50_000_00)
        cases.append((d, reserve, comp, direct, recettes, chasse))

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
                        "reserve_15_ii": case[1],
                        "loyer_comparaison_cents": case[2],
                        "loyer_direct_cents": case[3],
                        "recettes_29_al2_cents": case[4],
                        "evaluation_chasse": case[5],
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
            "Croisement complet réserve 15-II, droit de chasse, loyer par comparaison (absent/0/1 €) et appréciation directe.",
        ],
        "divergences": divergences,
        "unexplainedDivergences": divergences,
        "samples": samples,
        "note": (
            f"Un compte, pas une probabilité. {SCOPE}, Catala 1.3.2 (Python). "
            f"{REFERENCE_IMPLEMENTATION}"
        ),
    }
