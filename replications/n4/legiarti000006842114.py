"""Référence de l'article R412-3 (LEGIARTI000006842114), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section1/article_r412-3.catala_fr"


def ref(i):
    exception = bool(
        i["face_arrière_système_avant_coussin_désactivé"]
        or i["pas_de_siège_arrière_ou_non_ceinturé"]
        or (i["sièges_arrière_inutilisables_ou_occupés_par_enfants"] and i["chaque_enfant_retenu_R412_2_II"])
    )
    infraction = bool(i["enfant_moins_10_ans_sur_siège_avant"] and not exception)
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
