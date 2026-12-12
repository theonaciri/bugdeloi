"""Référence de l'article R411-18 (LEGIARTI000051682601), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section3/article_r411-18.catala_fr"


def ref(i):
    restriction = bool(
        (
            i["interdiction_prefectorale_temporaire"]
            or i["arrete_ministeriel_periode_ou_matieres_dangereuses"]
        )
        and not i["convoi_militaire_ou_secours"]
    )
    infraction = bool(restriction and i["infraction_restriction_temporaire"])
    return {
        "restriction_applicable": restriction,
        "contravention_4e_classe": infraction,
        "immobilisation_possible": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
