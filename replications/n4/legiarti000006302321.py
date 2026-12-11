"""Rejeu N4 de l'article 39 B du CGI.

Source : DILA (LEGI), LEGIARTI000006302321@2003-12-31.
https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006302321
Auteur du rejeu : famille openai, modèle gpt-6.2-sol.
"""

from datetime import date, timedelta
from itertools import product
from random import Random


VERSION_START = date(2003, 12, 31)
DAY = timedelta(days=1)
SEED = 20261210
HORS_VERSION = "hors version"


def reference(application, pratique, lineaire, historique):
    if application < VERSION_START:
        return HORS_VERSION
    # La seconde phrase retire le droit de déduire la fraction manquante.
    fraction_differee = max(0, lineaire - pratique)
    return (fraction_differee == 0, fraction_differee, historique)


def catala(mod, rt, application, pratique, lineaire, historique):
    inputs = mod.MinimumAmortissementLineaireIn(
        date_d_application_in=rt.Date(application.timetuple()[:3]),
        amortissement_pratique_cumule_in=rt.Money(pratique),
        amortissement_lineaire_cumule_in=rt.Money(lineaire),
        fractions_deja_definitivement_non_deductibles_in=rt.Array([
            mod.MinimumAmortissementLineaireFraction(
                exercice_de_la_perte=rt.Integer(year), montant=rt.Money(amount)
            )
            for year, amount in historique
        ]),
    )
    result = mod.minimum_amortissement_lineaire(inputs)
    fractions = tuple(
        (int(item.exercice_de_la_perte), int(item.montant))
        for item in result.fractions_anterieures_non_deductibles
    )
    return (bool(result.obligation_respectee), int(result.insuffisance_a_la_cloture), fractions)


def run_differential(mod, rt):
    versions = (VERSION_START - DAY, VERSION_START, VERSION_START + DAY)
    # Le seuil est le cumul linéaire propre à l'élément. Les montants sont en centimes.
    historiques = ((), ((2002, 5_000),), ((2001, 2_500), (2002, 5_000)))
    boundary_cases = [
        (d, 100_000 + delta, 100_000, historique)
        for d, delta, historique in product(versions, (-100, -1, 0, 1, 100), historiques)
    ]
    rng = Random(SEED)
    # Tirage sans remise de dates applicables au-delà des trois jours de borne.
    horizon = (date(2026, 12, 10) - VERSION_START).days
    dates = [VERSION_START + offset * DAY for offset in rng.sample(range(2, horizon + 1), 2_500)]
    generated_cases = [
        (d, linear + delta, linear, historique)
        for d in dates
        for linear in (rng.randint(100_000, 20_000_000),)
        for delta, historique in zip(
            (-50_000, 0, 50_000, 10_000), (*historiques, ()), strict=True
        )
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
            "2003-12-31 : veille, jour et lendemain du début de la version.",
            'Cumul pratiqué comparé au cumul linéaire : égalité et écarts de ± 1 centime et ± 1 €.',
            'Historique vide, une fraction et plusieurs fractions définitivement perdues.',
        ],
        "divergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            "Un compte, pas une probabilité. MinimumAmortissementLineaire (Catala 1.3.2, cible Python) "
            "comparé à une lecture indépendante de LEGIARTI000006302321@2003-12-31."
        ),
    }


MUTANTS = [
    (
        'debut-exclusif',
        'Exclut le premier jour de validité de la version.',
        'assertion date_d_application >= |2003-12-31|',
        'assertion date_d_application > |2003-12-31|',
    ),
    (
        'egalite-exclue',
        'Traite un cumul exactement linéaire comme insuffisant.',
        'amortissement_pratiqué_cumulé >= amortissement_linéaire_cumulé',
        'amortissement_pratiqué_cumulé > amortissement_linéaire_cumulé',
    ),
    (
        'insuffisance-doublee',
        'Double la fraction différée.',
        'sinon amortissement_linéaire_cumulé - amortissement_pratiqué_cumulé',
        'sinon (amortissement_linéaire_cumulé - amortissement_pratiqué_cumulé) * 2',
    ),
    (
        'pertes-effacees',
        'Efface les fractions antérieures définitivement non déductibles.',
        'égal à\n    fractions_déjà_définitivement_non_déductibles',
        'égal à\n    []',
    ),
]
