"""Référence de l'article L317-5 (LEGIARTI000039784399), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre3/titre1/chapitre7/article_l317-5.catala_fr"


def ref(i):
    # Texte : professionnel vendant un dispositif de dépassement (I) ou réalisant une transformation (II) :
    # 2 ans et 30 000 € ; saisie du dispositif (I) ; véhicule saisissable si le dispositif y est installé.
    cible = bool(i["professionnel"] and i["vehicule_categorie_visee"])
    delit_i = bool(cible and i["activite_vente_ou_incitation_dispositif"] and i["dispositif_depassement_limites"])
    delit_ii = bool(cible and i["transformation_depassement_limites"])
    delit = bool(delit_i or delit_ii)
    return {
        "delit": delit,
        "emprisonnement_ans": 2 if delit else 0,
        "amende": Fraction(30000) if delit else Fraction(0),
        "saisie_dispositif": delit_i,
        "saisie_vehicule_possible": bool(delit_i and i["dispositif_installe_sur_vehicule"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
