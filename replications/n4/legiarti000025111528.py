"""Référence de l'article R413-15 (LEGIARTI000025111528), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre3/section1/article_r413-15.catala_fr"


def ref(i):
    appareil = bool(
        i["appareil_de_nature_à_déceler_ou_perturber_contrôle"]
        or i["dispositif_avertissant_localisation_contrôle"]
    )
    usage = bool(i["détient_ou_transporte"] or i["fait_usage"])
    infraction = bool(appareil and usage)
    return {
        "infraction": infraction,
        "classe_de_contravention": 5 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "réduction_de_points": 6 if infraction else None,
        "confiscation_dispositif_de_plein_droit": infraction,
        "confiscation_véhicule_possible": bool(
            infraction and i["appareil_placé_sur_véhicule"]
        ),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
