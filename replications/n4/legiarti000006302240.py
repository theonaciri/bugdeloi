"""Rejeu N4 du CGI, article 33 bis (LEGIARTI000006302240, version du 2005-12-31)."""

from contextlib import redirect_stdout
from datetime import date, timedelta
from io import StringIO
from random import Random

VERSION_START = date(2005, 12, 31)
OPEN_END_SENTINEL = date(2999, 1, 1)
ONE_DAY = timedelta(days=1)
SEED = 20261210

SCOPE = "PrixBailConstructionFoncier"
REFERENCE_IMPLEMENTATION = (
    "Implémentation Python directe du CGI, article 33 bis (LEGIARTI000006302240, "
    "version applicable à compter du 2005-12-31)."
)

MUTANTS = [
    (
        "33bis-debut-exclusif",
        "Exclut le premier jour de validité de la version.",
        "assertion date_d_application >= |2005-12-31|",
        "assertion date_d_application > |2005-12-31|",
    ),
    (
        "33bis-reserve-ignoree",
        "Ignore la réserve de l'article 151 quater.",
        "si bail_conforme_aux_renvois_cch et non réserve_151_quater",
        "si bail_conforme_aux_renvois_cch",
    ),
    (
        "33bis-conformite-ignoree",
        "Ignore la conformité aux articles L 251-1 à L 251-8 du CCH.",
        "si bail_conforme_aux_renvois_cch et non réserve_151_quater",
        "si non réserve_151_quater",
    ),
    (
        "33bis-ou-au-lieu-de-et",
        "Remplace la conjonction par une disjonction entre conformité CCH et absence de réserve.",
        "si bail_conforme_aux_renvois_cch et non réserve_151_quater",
        "si bail_conforme_aux_renvois_cch ou non réserve_151_quater",
    ),
    (
        "33bis-prix-nul",
        "Force le prix classé en revenus fonciers à 0 €.",
        "alors Présent contenu prix_constitué_de_loyers_et_prestations",
        "alors Présent contenu 0 €",
    ),
]


def reference_outcome(application_date, bail_conforme, reserve_151_quater, prix_cents):
    if application_date < VERSION_START:
        return "hors_version"
    if bail_conforme and not reserve_151_quater:
        return prix_cents
    return None


def catala_outcome(
    mod, rt, application_date, bail_conforme, reserve_151_quater, prix_cents
):
    args = mod.PrixBailConstructionFoncierIn(
        date_d_application_in=rt.Date(
            application_date.year, application_date.month, application_date.day
        ),
        bail_conforme_aux_renvois_cch_in=rt.Bool(bail_conforme),
        reserve_151_quater_in=rt.Bool(reserve_151_quater),
        prix_constitue_de_loyers_et_prestations_in=rt.Money(prix_cents),
    )
    try:
        with redirect_stdout(StringIO()):
            result = mod.prix_bail_construction_foncier(args)
        opt = result.prix_classe_en_revenus_fonciers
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
    boundary_amounts = (0, 1, 100, 480_000)

    cases = []
    for d in boundary_dates:
        for conforme in (False, True):
            for reserve in (False, True):
                for amt in boundary_amounts:
                    cases.append((d, conforme, reserve, amt))
    threshold_count = len(cases)

    span_days = (date(2040, 12, 31) - VERSION_START).days
    for _ in range(10_200):
        d = VERSION_START + rng.randint(0, span_days) * ONE_DAY
        conforme = rng.choice((False, True))
        reserve = rng.choice((False, True))
        prix = rng.randint(0, 1_000_000_00)
        cases.append((d, conforme, reserve, prix))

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
                        "bail_conforme": case[1],
                        "reserve_151_quater": case[2],
                        "prix_cents": case[3],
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
            "Début de version : 2005-12-30 (rejet), 2005-12-31 et 2006-01-01 (admis).",
            "Fin ouverte DILA : 2998-12-31, 2999-01-01 et 2999-01-02 (admis).",
            "Table de vérité complète (conformité CCH x réserve 151 quater) sur montants bornes (0 €, 0,01 €, 1 €).",
        ],
        "divergences": divergences,
        "unexplainedDivergences": divergences,
        "samples": samples,
        "note": (
            f"Un compte, pas une probabilité. {SCOPE}, Catala 1.3.2 (Python). "
            f"{REFERENCE_IMPLEMENTATION}"
        ),
    }
