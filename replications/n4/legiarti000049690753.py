"""Référence de l'article R412-6-4 (LEGIARTI000049690753), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2/article_r412-6-4.catala_fr"


def ref(i):
    infraction = bool(
        i["véhicule_terrestre_à_moteur"]
        and i["voie_ouverte_circulation_publique"]
        and i["position_ou_manoeuvre_non_conforme_usage_normal"]
        and i["appréciation_imprudence"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 3 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "suspension_hors_activité_professionnelle": bool(
            infraction and i["suspension_limitée_hors_activité_professionnelle"]
        ),
        "stage_sensibilisation_encouru": infraction,
        "réduction_de_points": 2 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
