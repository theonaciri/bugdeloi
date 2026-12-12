"""Référence de l'article R433-4 (LEGIARTI000025713440), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre3/section1/article_r433-4.catala_fr"


def ref(i):
    interdiction = bool(
        i["transport_exceptionnel"]
        and (
            (i["dans_plage_weekend"] and not i["derogation_prefet"])
            or i["periode_interdite_arrete_annuel"]
            or i["barriere_degel_fermee"]
            or i["neige_verglas"]
            or i["visibilite_insuffisante"]
        )
    )
    contravention = bool(i["conducteur"] and interdiction)
    return {
        "interdiction_active": interdiction,
        "contravention_quatrieme_classe": contravention,
        "immobilisation_possible": contravention,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
