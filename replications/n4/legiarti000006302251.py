"""Rejeu N4 de l'article 36 du CGI (LEGIARTI000006302251).

Source : DILA (LEGI), LEGIARTI000006302251, version applicable à compter du 1979-07-01.
Auteur du rejeu : famille google, modèle gemini-4-hydrogen.
"""

from contextlib import redirect_stdout
from datetime import date, timedelta
from random import Random
import sys


VERSION_START = date(1979, 7, 1)
ONE_DAY = timedelta(days=1)
SEED = 20261210
SCOPE = "PeriodeBeneficeImposable36"
REFERENCE = (
    "Lecture directe en Python de LEGIARTI000006302251@1979-07-01 "
    "(CGI, art. 36 : bénéfice de l'année civile ou du dernier bilan de 12 mois)."
)


def reference_outcome(
    application_date, annee_imposition, bilan_debut, bilan_fin, resultat_bilan_ct, benefice_annuel_ct
):
    if application_date < VERSION_START:
        return "hors_version"
    # L'année civile de l'imposition s'étend du 1er janvier au 31 décembre.
    if bilan_debut == date(annee_imposition, 1, 1) and bilan_fin == date(annee_imposition, 12, 31):
        return benefice_annuel_ct
    return resultat_bilan_ct


def catala_outcome(
    mod, rt, application_date, annee_imposition, bilan_debut, bilan_fin, resultat_bilan_ct, benefice_annuel_ct
):
    inputs = mod.PeriodeBeneficeImposable36In(
        date_d_application_in=rt.Date(
            application_date.year, application_date.month, application_date.day
        ),
        annee_d_imposition_in=rt.Integer(annee_imposition),
        dernier_bilan_in=mod.PeriodeBeneficeImposable36Bilan(
            periode=mod.period_fr.Periode(
                debut=rt.Date(bilan_debut.year, bilan_debut.month, bilan_debut.day),
                fin=rt.Date(bilan_fin.year, bilan_fin.month, bilan_fin.day),
            ),
            resultat_du_bilan=rt.Money(resultat_bilan_ct),
        ),
        benefice_annuel_in=rt.Money(benefice_annuel_ct),
    )
    try:
        with redirect_stdout(sys.stderr):
            res = mod.periode_benefice_imposable36(inputs)
        return int(res.benefice_retenu)
    except rt.AssertionFailed:
        return "hors_version"
    except rt.CatalaError as error:
        return type(error).__name__


def run_differential(mod, rt):
    rng = Random(SEED)
    boundary_dates = (VERSION_START - ONE_DAY, VERSION_START, VERSION_START + ONE_DAY)
    cases = []

    # Bornes exactes autour de l'année civile (1er janvier ± 1 j, 31 décembre ± 1 j) et exercice décalé.
    for d in boundary_dates:
        for year in (2024, 2025):  # 2024 bissextile, 2025 non bissextile
            jan1 = date(year, 1, 1)
            dec31 = date(year, 12, 31)
            period_variants = (
                (jan1, dec31),
                (jan1 + ONE_DAY, dec31),
                (jan1 - ONE_DAY, dec31),
                (jan1, dec31 - ONE_DAY),
                (jan1, dec31 + ONE_DAY),
                (date(year - 1, 7, 1), date(year, 6, 30)),
                (date(year - 1, 1, 1), date(year - 1, 12, 31)),
            )
            for p_start, p_end in period_variants:
                cases.append((d, year, p_start, p_end, 2_100_000, 1_950_000))

    threshold_count = len(cases)

    # Échantillonnage déterministe pour dépasser 10 000 cas.
    horizon_days = (date(2050, 12, 31) - VERSION_START).days
    for i in range(10_500):
        if i < 500:
            d = VERSION_START - timedelta(days=i + 1)
        else:
            d = VERSION_START + timedelta(days=rng.randint(0, horizon_days))
        year = rng.randint(1980, 2040)
        mode = i % 5
        if mode == 0:
            p_start, p_end = date(year, 1, 1), date(year, 12, 31)
        elif mode == 1:
            p_start, p_end = date(year - 1, 7, 1), date(year, 6, 30)
        elif mode == 2:
            p_start, p_end = date(year, 1, 2), date(year, 12, 31)
        elif mode == 3:
            p_start, p_end = date(year, 1, 1), date(year, 12, 30)
        else:
            m = rng.randint(2, 12)
            p_start = date(year - 1, m, 1)
            p_end = date(year, m, 1) - ONE_DAY
        res_bilan = rng.randint(-5_000_000, 50_000_000)
        ben_annuel = rng.randint(-5_000_000, 50_000_000)
        cases.append((d, year, p_start, p_end, res_bilan, ben_annuel))

    divergences = 0
    samples = []
    for d, year, p_start, p_end, res_bilan, ben_annuel in cases:
        expected = reference_outcome(d, year, p_start, p_end, res_bilan, ben_annuel)
        actual = catala_outcome(mod, rt, d, year, p_start, p_end, res_bilan, ben_annuel)
        if actual != expected:
            divergences += 1
            if len(samples) < 10:
                samples.append(
                    {
                        "date": d.isoformat(),
                        "annee": year,
                        "periode": [p_start.isoformat(), p_end.isoformat()],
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
            "1979-06-30 : veille du début de version, assertion attendue",
            "1979-07-01 : premier jour applicable (début inclusif)",
            "1979-07-02 : lendemain du début de version",
            "Coïncidence année civile (1er janv. ± 1 j, 31 déc. ± 1 j) sur année bissextile (2024) et normale (2025)",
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
        "36-debut-exclusif",
        "Exclut le premier jour de validité de la version (1979-07-01).",
        "assertion date_d_application >= |1979-07-01|",
        "assertion date_d_application > |1979-07-01|",
    ),
    (
        "36-condition-inversee",
        "Inverse la condition de coïncidence entre période du bilan et année civile.",
        "si dernier_bilan.période = Période.depuis_année de année_d_imposition",
        "si dernier_bilan.période != Période.depuis_année de année_d_imposition",
    ),
    (
        "36-toujours-bilan",
        "Retient le résultat du bilan même lorsque la période coïncide avec l'année civile.",
        "alors bénéfice_annuel\n    sinon dernier_bilan.résultat_du_bilan",
        "alors dernier_bilan.résultat_du_bilan\n    sinon dernier_bilan.résultat_du_bilan",
    ),
    (
        "36-toujours-annuel",
        "Retient le bénéfice annuel même lorsque le bilan est décalé.",
        "alors bénéfice_annuel\n    sinon dernier_bilan.résultat_du_bilan",
        "alors bénéfice_annuel\n    sinon bénéfice_annuel",
    ),
]
