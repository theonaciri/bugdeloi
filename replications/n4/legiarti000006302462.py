"""Rejeu N4 de l'article 54 octies du CGI.

Source : DILA (LEGI), LEGIARTI000006302462@2006-12-31.
https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006302462
Auteur du rejeu : famille openai, modèle gpt-6.2-sol.
"""

from datetime import date, timedelta
from itertools import product
from random import Random


VERSION_START = date(2006, 12, 31)
DAY = timedelta(days=1)
SEED = 20261210
HORS_VERSION = "hors version"


def reference(application, vise, debut):
    if application < VERSION_START:
        return HORS_VERSION
    # Le texte exige une déclaration de cette catégorie et fixe un délai relatif.
    return (True, (0, 1, 0)) if vise else (False, None)


def catala(mod, rt, application, vise, debut):
    inputs = mod.DeclarationAmortissement54OctiesIn(
        date_d_application_in=rt.Date(application.timetuple()[:3]),
        contribuable_vise_par_39_c_in=rt.Bool(vise),
        debut_de_l_amortissement_admis_in=rt.Date(debut.timetuple()[:3]),
    )
    result = mod.declaration_amortissement54_octies(inputs)
    duration = result.delai_relatif.value
    if duration is None:
        return (bool(result.declaration_requise), None)
    period = duration.value
    return (bool(result.declaration_requise), (period.years, period.months, period.days))


def run_differential(mod, rt):
    versions = (VERSION_START - DAY, VERSION_START, VERSION_START + DAY)
    boundary_cases = [
        (d, vise, d - DAY * jours)
        for d, vise, jours in product(versions, (False, True), (0, 1, 31))
    ]
    rng = Random(SEED)
    # Tirage sans remise de dates applicables au-delà des trois jours de borne.
    horizon = (date(2026, 12, 10) - VERSION_START).days
    dates = [VERSION_START + offset * DAY for offset in rng.sample(range(2, horizon + 1), 5_000)]
    generated_cases = [
        (d, vise, d - DAY * rng.randint(0, 366)) for d, vise in product(dates, (False, True))
    ]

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
            "2006-12-31 : veille, jour et lendemain du début de la version.",
            'Contribuable visé et hors champ, délai relatif d’un mois quand la déclaration est due.',
            'Débuts d’amortissement à la date d’application, la veille et 31 jours avant.',
        ],
        "divergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            "Un compte, pas une probabilité. DeclarationAmortissement54Octies (Catala 1.3.2, cible Python) "
            "comparé à une lecture indépendante de LEGIARTI000006302462@2006-12-31."
        ),
    }


MUTANTS = [
    (
        'debut-exclusif',
        'Exclut le premier jour de validité de la version.',
        'assertion date_d_application >= |2006-12-31|',
        'assertion date_d_application > |2006-12-31|',
    ),
    (
        'delai-double',
        'Porte le délai de déclaration à deux mois.',
        'alors Présent contenu 1 mois',
        'alors Présent contenu 2 mois',
    ),
    (
        'exigence-elargie',
        'Étend la déclaration aux contribuables non visés.',
        'égal à contribuable_visé_par_39_c',
        'égal à vrai',
    ),
    (
        'delai-hors-champ',
        'Donne un délai de déclaration au contribuable hors champ.',
        'sinon Absent',
        'sinon Présent contenu 1 mois',
    ),
]
