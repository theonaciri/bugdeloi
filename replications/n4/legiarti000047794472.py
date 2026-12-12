"""Référence de l'article R412-25 (LEGIARTI000047794472), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section3/article_r412-25.catala_fr"


def ref(i):
    ptac = i["ptac_tonnes"]
    longueur = i["longueur_mètres"]
    if ptac < 0 or longueur < 0:
        return None
    lourd = ptac > Fraction(7, 2) or longueur > 7
    neige = bool(i["voie_neige_ou_verglas"])
    infraction = bool(
        i["route_3_voies_ou_plus_même_sens"]
        and lourd
        and i["emprunte_autre_que_deux_voies_droite"]
        and not (
            i["préparation_changement_direction_ou_voie_réservée"]
            and i["appréciation_entrave_minimale"]
        )
    )
    if not infraction:
        classe = None
    elif neige:
        classe = 5
    else:
        classe = 2
    return {
        "infraction": infraction,
        "classe_de_contravention": classe,
        "suspension_permis_maximale_années": 3 if (infraction and neige) else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
