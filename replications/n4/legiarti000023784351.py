"""Référence de l'article R433-20 (LEGIARTI000023784351), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre3/section5/article_r433-20.catala_fr"


def ref(i):
    manquement = bool(
        i["conducteur_protection_ou_guidage"]
        and i["demande_agents"]
        and not i["attestation_presentee_valide_immediatement"]
    )
    return {
        "contravention_quatrieme_classe": manquement,
        "immobilisation_convoi_possible": manquement,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
