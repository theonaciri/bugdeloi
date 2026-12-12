"""Référence de l'article R412-24 (LEGIARTI000050965715), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section3/article_r412-24.catala_fr"


def ref(i):
    cas_inter_files = i["cas_inter_files_R412_11_3"]
    changement_permis = bool(
        i["changement_pour_préparer_changement_de_direction"]
        and i["appréciation_entrave_minimale"]
    )
    infraction = bool(
        i["route_sens_unique_ou_plus_de_deux_voies"]
        and i["file_ininterrompue_toutes_voies"]
        and i["change_de_voie"]
        and not changement_permis
        and not cas_inter_files
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 2 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
