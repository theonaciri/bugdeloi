"""Référence de l'article R433-3 (LEGIARTI000025713435), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre3/section1/article_r433-3.catala_fr"


def ref(i):
    possible = bool(i["besoins_locaux_permanents"] and i["categorie_autorisee_r433_3"])
    hors_ok = bool(i["departement_limitrophe"] and i["mesures_similaires_arretees"])
    manquement = bool(possible and not i["arrete_prefectoral_respecte"])
    return {
        "reglementation_possible": possible,
        "deplacement_hors_departement_ok": hors_ok,
        "manquement_prescriptions_arrete": manquement,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
