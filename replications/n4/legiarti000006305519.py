"""Rejeu du CGI, article 817 B (LEGIARTI000006305519, version du 2002-03-31).

Référence : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006305519
Famille openai, modèle gpt-6.2-sol.
"""

import sys
from contextlib import redirect_stdout
from datetime import date, timedelta
from itertools import product


# Dates de la projection LEGI. La seconde indique une fin inconnue.
VERSION_START = date(2002, 3, 31)
OPEN_END_MARKER = date(2999, 1, 1)
DAY = timedelta(days=1)
SCOPE = "ExtensionRégime816SurAgrément817B"
REFERENCE = (
    "Table de décision Python d’après LEGIARTI000006305519, version du 2002-03-31 : "
    "hors version avant sa date d’effet, extension du régime de l’article 816 "
    "pour la seule branche de l’agrément prévu au 3 de l’article 210 B."
)


def reference(application_date, approved):
    if application_date < VERSION_START:
        return "hors_version"
    return {False: False, True: True}[approved]


def run_differential(mod, rt):
    boundary_dates = (
        VERSION_START - DAY,
        VERSION_START,
        VERSION_START + DAY,
        OPEN_END_MARKER - DAY,
        OPEN_END_MARKER,
        OPEN_END_MARKER + DAY,
    )
    # Parcours déterministe de dates distinctes, croisé avec les deux décisions.
    generated_dates = (VERSION_START + offset * DAY for offset in range(2, 5002))
    threshold_cases = list(product(boundary_dates, (False, True)))
    cases = threshold_cases + list(product(generated_dates, (False, True)))

    samples = []
    divergences = 0
    for application_date, approved in cases:
        expected = reference(application_date, approved)
        inputs = mod.ExtensionRegime816SurAgrement817BIn(
            date_d_application_in=rt.Date(
                application_date.year, application_date.month, application_date.day
            ),
            appreciation_operation_agreee_dans_les_conditions_du_210_b_3_in=rt.Bool(approved),
        )
        try:
            # Catala imprime les détails des assertions échouées sur stdout.
            # L’exécuteur réserve ce flux au rapport JSON.
            with redirect_stdout(sys.stderr):
                result = mod.extension_regime816_sur_agrement817_b(inputs)
            actual = bool(result.renvoi_au_regime_de_l_article_816)
        except rt.AssertionFailed:
            actual = "hors_version"
        if actual != expected:
            divergences += 1
            if len(samples) < 10:
                samples.append({
                    "date": application_date.isoformat(),
                    "approved": approved,
                    "expected": expected,
                    "actual": actual,
                })

    return {
        "totalCases": len(cases),
        "thresholdCasesIncluded": len(threshold_cases),
        "thresholdsTested": [
            "Début de version : 2002-03-30 rejeté, 2002-03-31 et 2002-04-01 admis.",
            "Fin inconnue : 2998-12-31, 2999-01-01 (sentinelle LEGI) et 2999-01-02 admis.",
            "Chaque date est croisée avec agrément faux et vrai. L’interface ne comporte aucun seuil monétaire ni énumération.",
        ],
        "divergences": divergences,
        "unexplainedDivergences": divergences,
        "samples": samples,
        "seed": 0,
        "scope": SCOPE,
        "referenceImplementation": REFERENCE,
        "note": f"Un compte, pas une probabilité. {SCOPE}. {REFERENCE} Balayage déterministe, sans tirage.",
    }


RULE = (
    "définition renvoi_au_régime_de_l_article_816 égal à "
    "appréciation_opération_agréée_dans_les_conditions_du_210_b_3"
)
GUARD = "assertion date_d_application >= |2002-03-31|"

# L’exécuteur attend des quadruplets (id, description, old, new).
MUTANTS = [
    (
        "extension-systematique",
        "Étendre le régime aux opérations sans agrément.",
        RULE,
        "définition renvoi_au_régime_de_l_article_816 égal à vrai",
    ),
    (
        "extension-supprimee",
        "Supprimer l’extension pour les opérations agréées.",
        RULE,
        "définition renvoi_au_régime_de_l_article_816 égal à faux",
    ),
    (
        "agrement-inverse",
        "Inverser le critère d’agrément.",
        RULE,
        RULE.replace("égal à ", "égal à non "),
    ),
    (
        "debut-exclusif",
        "Exclure le premier jour de validité de la version.",
        GUARD,
        "assertion date_d_application > |2002-03-31|",
    ),
    (
        "debut-anticipe",
        "Admettre aussi la veille de l’entrée en vigueur.",
        GUARD,
        "assertion date_d_application >= |2002-03-30|",
    ),
]
