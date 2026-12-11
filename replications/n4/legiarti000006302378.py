"""Rejeu N4 de l'article 39 quindecies A du CGI.

Source : DILA (LEGI), LEGIARTI000006302378@1979-07-01.
https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006302378
Auteur du rejeu : famille openai, modèle gpt-6.2-sol.
"""

from datetime import date, timedelta
from itertools import product
from random import Random


VERSION_START = date(1979, 7, 1)
DAY = timedelta(days=1)
SEED = 20261210
HORS_VERSION = "hors version"


def reference(application, eligible, apport, montant, evenement):
    if application < VERSION_START:
        return HORS_VERSION
    if not eligible or apport >= date(1980, 7, 1):
        return (False, None)
    return (True, evenement.isoformat() if evenement else None)


def catala(mod, rt, application, eligible, apport, montant, evenement):
    inputs = mod.ReportApportCourtageMaritimeIn(
        date_d_application_in=rt.Date(application.timetuple()[:3]),
        apport_courtier_maritime_a_societe_visee_in=rt.Bool(eligible),
        date_d_apport_in=rt.Date(apport.timetuple()[:3]),
        plus_value_d_apport_in=rt.Money(montant),
        transmission_ou_rachat_des_droits_in=rt.Option(
            None if evenement is None else rt.Date(evenement.timetuple()[:3])
        ),
    )
    result = mod.report_apport_courtage_maritime(inputs)
    end = result.evenement_de_fin_du_report.value
    if end is None:
        return (bool(result.report_applicable), None)
    return (
        bool(result.report_applicable),
        date(end.value.year, end.value.month, end.value.day).isoformat(),
    )


def run_differential(mod, rt):
    versions = (VERSION_START - DAY, VERSION_START, VERSION_START + DAY)
    cutoff = date(1980, 7, 1)
    boundary_cases = [
        (d, True, VERSION_START - 2 * DAY, 100_000, None) for d in versions
    ]
    boundary_cases.extend(
        (date(1986, 4, 2), eligible, apport, 100_000, evenement)
        for eligible, apport in product((False, True), (cutoff - DAY, cutoff, cutoff + DAY))
        for evenement in (None, apport, date(1986, 4, 2))
    )
    rng = Random(SEED)
    # Tirage sans remise de dates applicables au-delà des trois jours de borne.
    horizon = (date(2026, 12, 10) - VERSION_START).days
    dates = [VERSION_START + offset * DAY for offset in rng.sample(range(2, horizon + 1), 2_500)]
    generated_cases = []
    for application in dates:
        latest_apport = min(application, cutoff + 365 * DAY)
        for eligible, transmission in product((False, True), repeat=2):
            apport = VERSION_START + rng.randint(0, (latest_apport - VERSION_START).days) * DAY
            evenement = (
                apport + rng.randint(0, (application - apport).days) * DAY if transmission else None
            )
            montant = rng.randint(1, 25_000_000)
            generated_cases.append((application, eligible, apport, montant, evenement))

    divergences = 0
    samples = []
    for case in (*boundary_cases, *generated_cases):
        expected = reference(*case)
        try:
            actual = catala(mod, rt, *case)
        except rt.AssertionFailed:
            actual = HORS_VERSION
        except rt.CatalaError as error:
            actual = type(error).__name__
        if actual != expected:
            divergences += 1
            if len(samples) < 10:
                samples.append({"inputs": repr(case), "expected": expected, "actual": actual})

    return {
        "totalCases": len(boundary_cases) + len(generated_cases),
        "thresholdCasesIncluded": len(boundary_cases),
        "thresholdsTested": [
            "1979-07-01 : veille, jour et lendemain du début de la version.",
            '1980-07-01 : veille, jour et lendemain de la date limite de l’apport.',
            'Apport visé ou hors champ, pas d’événement, transmission ou rachat le jour de l’apport ou après.',
        ],
        "divergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            "Un compte, pas une probabilité. ReportApportCourtageMaritime (Catala 1.3.2, cible Python) "
            "comparé à une lecture indépendante de LEGIARTI000006302378@1979-07-01."
            ' Les entrées respectent la chronologie de l’apport et de la transmission.'
        ),
    }


MUTANTS = [
    (
        'debut-exclusif',
        'Exclut le premier jour de validité de la version.',
        'assertion date_d_application >= |1979-07-01|',
        'assertion date_d_application > |1979-07-01|',
    ),
    (
        'terme-inclus',
        'Étend le régime aux apports effectués le jour exclu.',
        'date_d_apport < |1980-07-01|',
        'date_d_apport <= |1980-07-01|',
    ),
    (
        'apport-elargi',
        'Étend le report aux apports hors champ.',
        'apport_courtier_maritime_à_société_visée et date_d_apport',
        'date_d_apport',
    ),
    (
        'fin-omise',
        'Omet la transmission ou le rachat qui termine le report.',
        'si report_applicable alors transmission_ou_rachat_des_droits sinon Absent',
        'Absent',
    ),
]
