"""Référence de l'article R234-1 (LEGIARTI000038954545), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre3/chapitre4/article_r234-1.catala_fr"


def ref(i):
    """R234-1 : conduite sous l'empire d'un état alcoolique caractérisé (seuils selon le conducteur)."""
    sang = i["alcool_dans_le_sang"]
    air = i["alcool_dans_l_air_expiré"]
    if sang < 0 or air < 0:
        return None
    special = bool(
        i["transport_en_commun"] or i["antidémarrage_imposé"] or i["permis_probatoire_ou_apprentissage"]
    )
    if special:
        seuil_sang, seuil_air = Fraction(1, 5), Fraction(1, 10)
    else:
        seuil_sang, seuil_air = Fraction(1, 2), Fraction(1, 4)
    contravention = bool(
        i["inférieur_seuils_L234_1"] and (sang >= seuil_sang or air >= seuil_air)
    )
    return {
        "contravention_quatrième_classe": contravention,
        "réduction_points": 6 if contravention else 0,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
