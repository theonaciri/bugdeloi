"""Référence de l'article R313-3 (LEGIARTI000042266177), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-3.catala_fr"


def ref(i):
    # Feux de croisement : 2 pour véhicule à moteur (par défaut) ; motocyclettes et cyclomoteurs 2 roues : 1 ou 2 ;
    # tricycles/quadricycles/cyclomoteurs 3 roues : 1 ou 2, 2 si largeur > 1,30 m.
    # Codes non fournis : le cas par défaut est le véhicule à moteur à quatre roues.
    largeur = i["largeur_m"]
    if i["motocyclette_ou_cyclomoteur_deux_roues"]:
        allowed = {1, 2}
    elif i["tricycle_quadricycle_ou_cyclomoteur_trois_roues"]:
        allowed = {2} if largeur > Fraction("1.3") else {1, 2}
    else:
        allowed = {2}
    n = i["feux_croisement_avant"]
    infraction = bool(n not in allowed)
    return {
        "seuil_requis_feux_croisement": min(allowed),
        "infraction_feux_croisement": infraction,
        "contravention_troisième_classe": infraction,
        "immobilisation_possible": infraction and bool(i["nuit_ou_visibilité_insuffisante"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
