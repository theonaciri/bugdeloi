"""Référence de l'article R412-6-1 (LEGIARTI000041910422), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2/article_r412-6-1.catala_fr"


def ref(i):
    exempt_oreille = i["véhicule_intérêt_général_prioritaire_conducteur"] or i[
        "enseignement_ou_examen_deux_roues_motorisés"
    ]
    infraction = bool(
        i["véhicule_en_circulation"]
        and (
            i["usage_téléphone_tenu_en_main"]
            or (
                i["porte_dispositif_sonore_à_l_oreille"]
                and not i["appareil_correcteur_de_surdité"]
                and not exempt_oreille
            )
        )
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "suspension_hors_activité_professionnelle": bool(
            infraction and i["suspension_limitée_hors_activité_professionnelle"]
        ),
        "réduction_de_points": 3 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
