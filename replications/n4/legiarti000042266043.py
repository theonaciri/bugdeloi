"""Référence de l'article R317-24-1 (LEGIARTI000042266043), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section6/article_r317-24-1.catala_fr"


def ref(i):
    # R. 317-24-1 : ceintures de sécurité dans les autocars, à partir d'une date fixée par arrêté.
    db = i["date_debut_obligation_ceintures"]
    dt = i["date_transport"]
    obligation = i["transport_autocar"] and dt >= db and not i["vehicule_collection"]
    infraction = obligation and not i["autocar_equipe_ceintures"]
    return {
        "obligation_ceintures": obligation,
        "infraction_ceintures": infraction,
        "immobilisation_possible": infraction and i["appreciation_immobilisation_justifiee"],
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
