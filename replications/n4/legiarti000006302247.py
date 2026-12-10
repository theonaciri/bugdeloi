"""Rejeu N4 de l'article 33 quinquies du CGI (LEGIARTI000006302247).

Source : DILA (LEGI), LEGIARTI000006302247, version applicable à compter du 1999-03-31.
Auteur du rejeu : famille google, modèle gemini-4-hydrogen.
"""

from contextlib import redirect_stdout
from datetime import date, timedelta
from random import Random
import sys


VERSION_START = date(1999, 3, 31)
ONE_DAY = timedelta(days=1)
SEED = 20261210
SCOPE = "PrixBailRehabilitationFoncier"
REFERENCE = (
    "Lecture directe en Python de LEGIARTI000006302247@1999-03-31 "
    "(CGI, art. 33 quinquies : classement en revenu foncier et exclusion des travaux)."
)


def reference_outcome(application_date, bail_conforme, prix_centimes, travaux_centimes):
    if application_date < VERSION_START:
        return "hors_version"
    if bail_conforme:
        return (prix_centimes, travaux_centimes)
    return (None, None)


def catala_outcome(mod, rt, application_date, bail_conforme, prix_centimes, travaux_centimes):
    inputs = mod.PrixBailRehabilitationFoncierIn(
        date_d_application_in=rt.Date(
            application_date.year, application_date.month, application_date.day
        ),
        bail_conforme_aux_renvois_cch_in=rt.Bool(bail_conforme),
        prix_du_bail_in=rt.Money(prix_centimes),
        valeur_des_travaux_vises_in=rt.Money(travaux_centimes),
    )
    try:
        with redirect_stdout(sys.stderr):
            res = mod.prix_bail_rehabilitation_foncier(inputs)
        prix_out = (
            None if res.prix_classe_foncier.value is None else int(res.prix_classe_foncier.value)
        )
        travaux_out = (
            None
            if res.valeur_des_travaux_exclue_d_imposition.value is None
            else int(res.valeur_des_travaux_exclue_d_imposition.value)
        )
        return (prix_out, travaux_out)
    except rt.AssertionFailed:
        return "hors_version"
    except rt.CatalaError as error:
        return type(error).__name__


def run_differential(mod, rt):
    rng = Random(SEED)
    boundary_dates = (VERSION_START - ONE_DAY, VERSION_START, VERSION_START + ONE_DAY)
    boundary_amounts = (0, 1, 99, 100, 101, 240_000, 5_000_000)

    cases = []
    for d in boundary_dates:
        for conforme in (False, True):
            for amt in boundary_amounts:
                cases.append((d, conforme, amt, amt + 100))

    # Génération déterministe pour dépasser 10 000 cas distincts sur la période ouverte et avant borne.
    horizon_days = (date(2050, 12, 31) - VERSION_START).days
    for i in range(10_500):
        if i < 500:
            d = VERSION_START - timedelta(days=i + 1)
        else:
            d = VERSION_START + timedelta(days=rng.randint(0, horizon_days))
        conforme = (i % 2) == 0
        prix = rng.randint(0, 50_000_000)
        travaux = rng.randint(0, 100_000_000)
        cases.append((d, conforme, prix, travaux))

    divergences = 0
    samples = []
    for d, conforme, prix, travaux in cases:
        expected = reference_outcome(d, conforme, prix, travaux)
        actual = catala_outcome(mod, rt, d, conforme, prix, travaux)
        if actual != expected:
            divergences += 1
            if len(samples) < 10:
                samples.append(
                    {
                        "date": d.isoformat(),
                        "conforme": conforme,
                        "prix_centimes": prix,
                        "travaux_centimes": travaux,
                        "expected": expected,
                        "actual": actual,
                    }
                )

    return {
        "scope": SCOPE,
        "referenceImplementation": REFERENCE,
        "totalCases": len(cases),
        "thresholdCasesIncluded": len(boundary_dates) * 2 * len(boundary_amounts),
        "thresholdsTested": [
            "1999-03-30 : veille du début de version, assertion attendue",
            "1999-03-31 : premier jour applicable (début inclusif)",
            "1999-04-01 : lendemain du début de version",
            "Montants aux bornes 0, 1 ct, 0,99 €, 1,00 €, 1,01 € (pas de seuil monétaire dans le texte)",
            "Conformité CCH (vrai et faux) sur chaque borne",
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
        "33q-debut-exclusif",
        "Exclut le premier jour de validité de la version (1999-03-31).",
        "assertion date_d_application >= |1999-03-31|",
        "assertion date_d_application > |1999-03-31|",
    ),
    (
        "33q-prix-inverse-conforme",
        "Inverse la condition de conformité CCH pour le prix du bail.",
        "définition prix_classé_foncier égal à\n    si bail_conforme_aux_renvois_cch alors Présent contenu prix_du_bail\n    sinon Absent",
        "définition prix_classé_foncier égal à\n    si non bail_conforme_aux_renvois_cch alors Présent contenu prix_du_bail\n    sinon Absent",
    ),
    (
        "33q-travaux-inverse-conforme",
        "Inverse la condition de conformité CCH pour l'exclusion des travaux.",
        "définition valeur_des_travaux_exclue_d_imposition égal à\n    si bail_conforme_aux_renvois_cch alors Présent contenu valeur_des_travaux_visés\n    sinon Absent",
        "définition valeur_des_travaux_exclue_d_imposition égal à\n    si non bail_conforme_aux_renvois_cch alors Présent contenu valeur_des_travaux_visés\n    sinon Absent",
    ),
    (
        "33q-prix-toujours-absent",
        "Supprime le classement en revenu foncier même pour un bail conforme.",
        "si bail_conforme_aux_renvois_cch alors Présent contenu prix_du_bail\n    sinon Absent",
        "Absent",
    ),
    (
        "33q-travaux-toujours-absent",
        "Supprime l'exclusion d'imposition des travaux même pour un bail conforme.",
        "si bail_conforme_aux_renvois_cch alors Présent contenu valeur_des_travaux_visés\n    sinon Absent",
        "Absent",
    ),
]
