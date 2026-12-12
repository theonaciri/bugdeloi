"""Référence de l'article R412-37 (LEGIARTI000023095943), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section6/article_r412-37.catala_fr"


def ref(i):
    distance = i["distance_passage_piéton_mètres"]
    if distance < 0:
        return None
    aire = i["aire_piétonne_zone_rencontre"]
    manquement = bool(
        not aire
        and i["passage_piéton_existe"]
        and distance < 50
        and i["traverse_hors_passage"]
    )
    requise = bool(not aire and i["intersection_sans_passage_piéton"])
    return {
        "manquement_passage_piéton": manquement,
        "traversée_par_prolongement_du_trottoir_requise": requise,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
