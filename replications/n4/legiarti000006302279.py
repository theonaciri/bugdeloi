"""Rejeu N4 de l'article 39 AA du CGI (LEGIARTI000006302279).

Source : DILA (LEGI), LEGIARTI000006302279, version applicable à compter du 2002-03-31.
Auteur du rejeu : famille google, modèle gemini-4-hydrogen.
"""

from contextlib import redirect_stdout
from datetime import date, timedelta
from random import Random
import sys


VERSION_START = date(2002, 3, 31)
ACQ_START_1977 = date(1977, 1, 1)
ACQ_END_1991 = date(1991, 1, 1)
DEROG_START_2001 = date(2001, 1, 1)
DEROG_END_2003 = date(2003, 1, 1)
ONE_DAY = timedelta(days=1)
SEED = 20261210
SCOPE = "MajorationDegressifMaterielsEnergie"
REFERENCE = (
    "Lecture directe en Python de LEGIARTI000006302279@2002-03-31 "
    "(CGI, art. 39 AA : champ 2° a, exclusion 1991, dérogation 2001-2003, barème 2 / 2,5 / 3)."
)


def reference_outcome(application_date, acq_date, duree_mois, liste_2a, aide_fiscale):
    if application_date < VERSION_START:
        return "hors_version"
    dans_fenetre_1977 = ACQ_START_1977 <= acq_date < ACQ_END_1991
    dans_derog_2001 = DEROG_START_2001 <= acq_date <= DEROG_END_2003
    if not liste_2a or aide_fiscale or not (dans_fenetre_1977 or dans_derog_2001):
        return None
    if duree_mois < 36:
        return None
    if duree_mois < 60:
        return 2.0
    if duree_mois <= 72:
        return 2.5
    return 3.0


def catala_outcome(mod, rt, application_date, acq_date, duree_mois, liste_2a, aide_fiscale):
    inputs = mod.MajorationDegressifMaterielsEnergieIn(
        date_d_application_in=rt.Date(
            application_date.year, application_date.month, application_date.day
        ),
        acquisition_ou_fabrication_in=rt.Date(acq_date.year, acq_date.month, acq_date.day),
        duree_normale_in=rt.Duration((0, duree_mois, 0)),
        materiel_du_2_a_et_liste_in=rt.Bool(liste_2a),
        aide_fiscale_sur_commande_in=rt.Bool(aide_fiscale),
    )
    try:
        with redirect_stdout(sys.stderr):
            res = mod.majoration_degressif_materiels_energie(inputs)
        val = res.coefficient_special.value
        return None if val is None else float(val)
    except rt.AssertionFailed:
        return "hors_version"
    except rt.CatalaError as error:
        return type(error).__name__


def run_differential(mod, rt):
    rng = Random(SEED)
    app_boundaries = (VERSION_START - ONE_DAY, VERSION_START, VERSION_START + ONE_DAY)
    acq_boundaries = [
        anchor + offset * ONE_DAY
        for anchor in (ACQ_START_1977, ACQ_END_1991, DEROG_START_2001, DEROG_END_2003)
        for offset in (-1, 0, 1)
    ]
    dur_boundaries = (24, 35, 36, 37, 48, 59, 60, 61, 71, 72, 73, 84)

    cases = []
    for app_d in app_boundaries:
        for acq_d in acq_boundaries:
            for dur in dur_boundaries:
                cases.append((app_d, acq_d, dur, True, False))
        # Cas avec exclusions sur les fenêtres 1985 et 2002
        for acq_d in (date(1985, 6, 1), date(2002, 6, 15)):
            for liste_2a in (False, True):
                for aide in (False, True):
                    cases.append((app_d, acq_d, 60, liste_2a, aide))

    threshold_count = len(cases)

    app_horizon = (date(2040, 12, 31) - VERSION_START).days
    acq_min = date(1970, 1, 1)
    acq_span = (date(2015, 12, 31) - acq_min).days
    for i in range(10_500):
        if i < 500:
            app_d = VERSION_START - timedelta(days=i + 1)
        else:
            app_d = VERSION_START + timedelta(days=rng.randint(0, app_horizon))
        acq_d = acq_min + timedelta(days=rng.randint(0, acq_span))
        dur = rng.randint(1, 120)
        liste_2a = rng.random() > 0.2
        aide = rng.random() < 0.25
        cases.append((app_d, acq_d, dur, liste_2a, aide))

    divergences = 0
    samples = []
    for app_d, acq_d, dur, liste_2a, aide in cases:
        expected = reference_outcome(app_d, acq_d, dur, liste_2a, aide)
        actual = catala_outcome(mod, rt, app_d, acq_d, dur, liste_2a, aide)
        if actual != expected:
            divergences += 1
            if len(samples) < 10:
                samples.append(
                    {
                        "date_d_application": app_d.isoformat(),
                        "acquisition_ou_fabrication": acq_d.isoformat(),
                        "duree_mois": dur,
                        "liste_2a": liste_2a,
                        "aide_fiscale": aide,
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
            "Date d'application : 2002-03-30 (rejet), 2002-03-31 (début inclusif), 2002-04-01",
            "Acquisition 1977-01-01 ± 1 j : 1976-12-31, 1977-01-01, 1977-01-02",
            "Exclusion 1991-01-01 ± 1 j : 1990-12-31, 1991-01-01, 1991-01-02",
            "Dérogation 2001-01-01 ± 1 j et 2003-01-01 ± 1 j (bornes comprises)",
            "Durées normales : 35/36/37 mois (3 ans), 59/60/61 mois (5 ans), 71/72/73 mois (6 ans)",
            "Conditions booléennes : matériel listé 2° a et aide fiscale sur commande",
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
        "39aa-debut-exclusif",
        "Exclut le premier jour de validité de la version (2002-03-31).",
        "assertion date_d_application >= |2002-03-31|",
        "assertion date_d_application > |2002-03-31|",
    ),
    (
        "39aa-aide-fiscale-ignoree",
        "Supprime l'exclusion liée à l'aide fiscale sur commande.",
        "et (aide_fiscale_sur_commande ou acquisition_ou_fabrication >= |1991-01-01|)",
        "et (acquisition_ou_fabrication >= |1991-01-01|)",
    ),
    (
        "39aa-exclusion-1991-decalee",
        "Décale la date d'exclusion du 1er janvier 1991 au 1er janvier 1996.",
        "et (aide_fiscale_sur_commande ou acquisition_ou_fabrication >= |1991-01-01|)",
        "et (aide_fiscale_sur_commande ou acquisition_ou_fabrication >= |1996-01-01|)",
    ),
    (
        "39aa-derog-2001-exclusif",
        "Rend la borne 2001-01-01 de la dérogation stricte.",
        "et acquisition_ou_fabrication >= |2001-01-01| et acquisition_ou_fabrication <= |2003-01-01|",
        "et acquisition_ou_fabrication > |2001-01-01| et acquisition_ou_fabrication <= |2003-01-01|",
    ),
    (
        "39aa-derog-2003-exclusif",
        "Rend la borne 2003-01-01 de la dérogation stricte.",
        "et acquisition_ou_fabrication >= |2001-01-01| et acquisition_ou_fabrication <= |2003-01-01|",
        "et acquisition_ou_fabrication >= |2001-01-01| et acquisition_ou_fabrication < |2003-01-01|",
    ),
    (
        "39aa-derog-aide-levee",
        "Lève l'exclusion de l'aide fiscale pendant la dérogation 2001-2003.",
        "et acquisition_ou_fabrication >= |2001-01-01| et acquisition_ou_fabrication <= |2003-01-01|\n    et non aide_fiscale_sur_commande",
        "et acquisition_ou_fabrication >= |2001-01-01| et acquisition_ou_fabrication <= |2003-01-01|",
    ),
    (
        "39aa-seuil-3ans-baisse",
        "Abaisse le seuil minimal de durée de 3 ans à 2 ans.",
        "sinon si durée_normale < 3 an alors Absent",
        "sinon si durée_normale < 2 an alors Absent",
    ),
    (
        "39aa-seuil-5ans-inclusif",
        "Inclut 5 ans dans la tranche à 2,0 au lieu de 2,5.",
        "sinon si durée_normale < 5 an alors Présent contenu 2,0",
        "sinon si durée_normale <= 5 an alors Présent contenu 2,0",
    ),
    (
        "39aa-coeff-25-faux",
        "Remplace le coefficient 2,5 par 3,0 pour la tranche 5-6 ans.",
        "sinon si durée_normale <= 6 an alors Présent contenu 2,5",
        "sinon si durée_normale <= 6 an alors Présent contenu 3,0",
    ),
    (
        "39aa-coeff-30-absent",
        "Supprime le coefficient 3,0 au-delà de 6 ans.",
        "sinon Présent contenu 3,0",
        "sinon Absent",
    ),
]
