"""Différentiel du CGI art. 796-0, famille openai (gpt-6.2-sol)."""

from contextlib import redirect_stdout
from datetime import date, timedelta
from random import Random
import sys


SCOPE = "ExonérationSuccessionSansDéclaration796Zéro"
REFERENCE = "LEGIARTI000006305479, version du 2003-12-31 (LEGI/DILA)"
# https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006305479
VERSION_START = date(2003, 12, 31)
SEED = 20261203
SAMPLE_END = date(2026, 12, 3)  # Fin de l'échantillon, sans portée juridique.


def reference_exemption(application_date, filing_waiver):
    """Exonération accordée par cette version de l'article 796-0."""
    if application_date < VERSION_START:
        return "hors_version"
    return filing_waiver


def run_differential(mod, rt):
    day = timedelta(days=1)
    boundary_dates = (VERSION_START - day, VERSION_START, VERSION_START + day)
    offsets = Random(SEED).sample(range(2, (SAMPLE_END - VERSION_START).days + 1), 4_998)
    dates = (*boundary_dates, *(VERSION_START + offset * day for offset in sorted(offsets)))
    divergences = 0
    samples = []
    for application_date in dates:
        for filing_waiver in (False, True):
            expected = reference_exemption(application_date, filing_waiver)
            inputs = mod.ExonerationSuccessionSansDeclaration796ZeroIn(
                date_d_application_in=rt.Date(
                    application_date.year, application_date.month, application_date.day
                ),
                appreciation_personne_dispensee_de_declaration_de_succession_selon_800_in=(
                    rt.Bool(filing_waiver)
                ),
            )
            try:
                # Catala imprime les valeurs d'une assertion échouée sur stdout.
                # L'exécuteur N4 réserve ce flux au rapport JSON.
                with redirect_stdout(sys.stderr):
                    output = mod.exoneration_succession_sans_declaration796_zero(inputs)
                actual = bool(output.exoneration_de_droits_de_mutation_par_deces_selon_796_0)
            except rt.AssertionFailed:
                actual = "hors_version"
            if actual != expected:
                divergences += 1
                if len(samples) < 10:
                    samples.append({
                        "date": application_date.isoformat(),
                        "dispensee_selon_800": filing_waiver,
                        "expected": expected,
                        "actual": actual,
                    })

    return {
        "scope": SCOPE,
        "referenceImplementation": REFERENCE,
        "totalCases": 2 * len(dates),
        "thresholdCasesIncluded": 2 * len(boundary_dates),
        "thresholdsTested": [
            f"{boundary_dates[0]} : veille du début de version, rejet attendu pour vrai et faux",
            f"{boundary_dates[1]} : début inclus, dispense vraie et fausse",
            f"{boundary_dates[2]} : lendemain du début, dispense vraie et fausse",
        ],
        "divergences": divergences,
        "unexplainedDivergences": divergences,
        "samples": samples,
        "seed": SEED,
        "note": (
            f"Un compte, pas une probabilité. Catala 1.3.2, scope {SCOPE}, contre "
            f"la règle Python dérivée de {REFERENCE}. Les 5 000 dates dans la version "
            "et la veille de son début sont croisées avec les deux valeurs de dispense. "
            "Pas de seuil monétaire ni de date de fin connue pour cette version."
        ),
    }


RULE = (
    "définition exonération_de_droits_de_mutation_par_décès_selon_796_0 égal à "
)
WAIVER = "appréciation_personne_dispensée_de_déclaration_de_succession_selon_800"
DATE_GUARD = "  assertion date_d_application >= |2003-12-31|\n"

# L'exécuteur lit des quadruplets (id, description, old, new).
MUTANTS = [
    (
        "exoneration-generale",
        "Accorder l'exonération quelle que soit la dispense.",
        RULE + WAIVER,
        RULE + "vrai",
    ),
    (
        "exoneration-supprimee",
        "Refuser l'exonération même lorsque la dispense s'applique.",
        RULE + WAIVER,
        RULE + "faux",
    ),
    (
        "dispense-inversee",
        "Accorder l'exonération aux seules personnes tenues de déclarer.",
        RULE + WAIVER,
        RULE + "non " + WAIVER,
    ),
    (
        "debut-exclu",
        "Exclure le premier jour de validité de la version.",
        DATE_GUARD,
        DATE_GUARD.replace(">=", ">"),
    ),
    (
        "borne-supprimee",
        "Accepter les dates antérieures en supprimant l'assertion de début de version.",
        DATE_GUARD,
        "",
    ),
]
