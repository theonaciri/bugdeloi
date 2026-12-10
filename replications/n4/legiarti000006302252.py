"""Rejeu N4 de l'article 37 du CGI (LEGIARTI000006302252).

Source : DILA (LEGI), LEGIARTI000006302252, version applicable à compter du 1950-04-30.
Auteur du rejeu : famille google, modèle gemini-4-hydrogen.
"""

from contextlib import redirect_stdout
from datetime import date, timedelta
from random import Random
import sys


VERSION_START = date(1950, 4, 30)
ONE_DAY = timedelta(days=1)
SEED = 20261210
SCOPE = "ResultatExercicesAnnee37"
REFERENCE = (
    "Lecture directe en Python de LEGIARTI000006302252@1950-04-30 "
    "(CGI, art. 37 : aucun bilan -> bénéfice jusqu'au 31 déc. ; sinon somme des bilans moins déjà imposés)."
)


def reference_outcome(application_date, bilans_ct, benefice_sans_bilan_ct, deja_imposes_ct):
    if application_date < VERSION_START:
        return "hors_version"
    if len(bilans_ct) == 0:
        return benefice_sans_bilan_ct
    return sum(bilans_ct) - deja_imposes_ct


def catala_outcome(mod, rt, application_date, bilans_ct, benefice_sans_bilan_ct, deja_imposes_ct):
    inputs = mod.ResultatExercicesAnnee37In(
        date_d_application_in=rt.Date(
            application_date.year, application_date.month, application_date.day
        ),
        bilans_clos_dans_l_annee_in=rt.Array([rt.Money(x) for x in bilans_ct]),
        benefice_jusqu_au_31_decembre_sans_bilan_in=rt.Money(benefice_sans_bilan_ct),
        benefices_anterieurs_deja_imposes_inclus_dans_les_bilans_in=rt.Money(deja_imposes_ct),
    )
    try:
        with redirect_stdout(sys.stderr):
            res = mod.resultat_exercices_annee37(inputs)
        return int(res.resultat_retenu)
    except rt.AssertionFailed:
        return "hors_version"
    except rt.CatalaError as error:
        return type(error).__name__


def run_differential(mod, rt):
    rng = Random(SEED)
    boundary_dates = (VERSION_START - ONE_DAY, VERSION_START, VERSION_START + ONE_DAY)
    cases = []

    bilan_patterns = (
        [],
        [0],
        [100],
        [3_000_000],
        [-500_000],
        [1_200_000, 700_000],
        [1_000_000, -200_000, 300_000],
    )
    for d in boundary_dates:
        for bilans in bilan_patterns:
            for sans_bilan in (0, 900_000):
                for deja_imposes in (0, 900_000):
                    cases.append((d, bilans, sans_bilan, deja_imposes))

    threshold_count = len(cases)

    horizon_days = (date(2050, 12, 31) - VERSION_START).days
    for i in range(10_500):
        if i < 500:
            d = VERSION_START - timedelta(days=i + 1)
        else:
            d = VERSION_START + timedelta(days=rng.randint(0, horizon_days))
        n_bilans = i % 4  # 0, 1, 2, 3 bilans
        bilans = [rng.randint(-5_000_000, 20_000_000) for _ in range(n_bilans)]
        sans_bilan = rng.randint(-2_000_000, 20_000_000)
        deja_imposes = rng.randint(0, 10_000_000)
        cases.append((d, bilans, sans_bilan, deja_imposes))

    divergences = 0
    samples = []
    for d, bilans, sans_bilan, deja_imposes in cases:
        expected = reference_outcome(d, bilans, sans_bilan, deja_imposes)
        actual = catala_outcome(mod, rt, d, bilans, sans_bilan, deja_imposes)
        if actual != expected:
            divergences += 1
            if len(samples) < 10:
                samples.append(
                    {
                        "date": d.isoformat(),
                        "bilans_ct": bilans,
                        "sans_bilan_ct": sans_bilan,
                        "deja_imposes_ct": deja_imposes,
                        "expected": expected,
                        "actual": actual,
                    }
                )

    return {
        "scope": SCOPE,
        "referenceImplementation": REFERENCE,
        "totalCases": len(cases),
        "thresholdCasesIncluded": threshold_count,
        "thresholdsTested": [
            "1950-04-29 : veille du début de version, assertion attendue",
            "1950-04-30 : premier jour applicable (début inclusif)",
            "1950-05-01 : lendemain du début de version",
            "Nombre de bilans clos dans l'année : 0 (sans bilan), 1 (exercice unique), 2 et 3 (bilans successifs)",
            "Déduction des bénéfices antérieurs déjà imposés : 0 et > 0",
        ],
        "divergences": divergences,
        "unexplainedDivergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            f"Un compte, pas une probabilité. {SCOPE} (Catala 1.3.2, cible Python) "
            f"comparé à {REFERENCE}."
        ),
    }


MUTANTS = [
    (
        "37-debut-exclusif",
        "Exclut le premier jour de validité de la version (1950-04-30).",
        "assertion date_d_application >= |1950-04-30|",
        "assertion date_d_application > |1950-04-30|",
    ),
    (
        "37-sans-bilan-condition-inversee",
        "Inverse la branche sans bilan / avec bilan(s).",
        "si nombre de bilans_clos_dans_l_année = 0",
        "si nombre de bilans_clos_dans_l_année != 0",
    ),
    (
        "37-ajout-au-lieu-de-deduction",
        "Additionne les bénéfices antérieurs déjà imposés au lieu de les déduire.",
        "- bénéfices_antérieurs_déjà_imposés_inclus_dans_les_bilans",
        "+ bénéfices_antérieurs_déjà_imposés_inclus_dans_les_bilans",
    ),
    (
        "37-sans-deduction",
        "Supprime la déduction des bénéfices antérieurs déjà imposés.",
        "- bénéfices_antérieurs_déjà_imposés_inclus_dans_les_bilans",
        "- 0 €",
    ),
]
