"""Référence de l'article R411-19 (LEGIARTI000034621583), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section3/article_r411-19.catala_fr"


def ref(i):
    heure = i["heure_transmission_heures"]
    jours = i["jours_avant_mise_en_oeuvre"]
    if jours < 0 or heure < 0 or heure > 24 or i["nombre_journaux_informes"] < 0 or i["nombre_radios_tv_informees"] < 0:
        return None
    requis = not i["reduction_vitesse_ou_deviation_signalee"]
    delai_ok = jours >= 2 or (jours == 1 and heure <= 19)
    destinataires_ok = i["nombre_journaux_informes"] >= 2 and i["nombre_radios_tv_informees"] >= 2
    infraction = bool(i["contrevient_mesure_suspension_restriction"] or i["circule_sans_identification_l318_1"])
    return {
        "communique_requis": requis,
        "communication_conforme": bool(not requis or (delai_ok and destinataires_ok)),
        "contravention_4e_classe": bool(infraction and i["categorie_m2_m3_n2_n3"]),
        "contravention_3e_classe": bool(infraction and i["categorie_m1_n1_l"]),
        "immobilisation_possible": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
