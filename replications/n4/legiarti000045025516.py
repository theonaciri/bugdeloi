"""Référence de l'article R412-19 (LEGIARTI000045025516), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section3/article_r412-19.catala_fr"


def ref(i):
    ligne = i["ligne_continue_axiale_ou_séparative"]
    depassement_permis = bool(
        i["dépassement_edpm_cyclomobile_ou_cycle"] and i["dépassement_conforme_R414_4"]
    )
    franchi = bool(ligne and i["franchissement"])
    chevauche = bool(ligne and i["chevauchement"] and not depassement_permis)
    infraction = franchi or chevauche
    if franchi:
        points = 3
    elif chevauche:
        points = 1
    else:
        points = None
    return {
        "chevauchement_sanctionné": chevauche,
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "suspension_hors_activité_professionnelle": bool(
            infraction and i["suspension_limitée_hors_activité_professionnelle"]
        ),
        "réduction_de_points": points,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
