"""Référence de l'article R433-16 (LEGIARTI000020791450), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre3/section4/article_r433-16.catala_fr"


def ref(i):
    bois = bool(i["bois_ronds"])
    interdiction_autoroute = bool(bois and i["autoroute"] and i["vitesse_palier_km_h"] < 50)
    interdiction_calendrier = bool(
        bois and i["dans_plage_interdiction_weekend"] and not i["derogation_prefet"]
    )
    interdiction_meteo = bool(bois and (i["neige_verglas"] or i["visibilite_insuffisante"]))
    contravention = bool(
        i["conducteur"]
        and (interdiction_autoroute or interdiction_calendrier or interdiction_meteo)
    )
    return {
        "interdiction_autoroute": interdiction_autoroute,
        "interdiction_calendrier": interdiction_calendrier,
        "interdiction_meteo": interdiction_meteo,
        "contravention_quatrieme_classe": contravention,
        "immobilisation_possible": contravention,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
