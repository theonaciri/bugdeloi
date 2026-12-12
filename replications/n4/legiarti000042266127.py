"""Référence de l'article R313-24 (LEGIARTI000042266127), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-24.catala_fr"


def ref(i):
    # Connexions électriques : infraction de 3e classe si non conforme à l'arrêté ;
    # immobilisation si équipements non conformes la nuit.
    return {
        "contravention_troisième_classe": bool(i["connexion_non_conforme_arrêté"]),
        "immobilisation_possible": bool(i["équipements_non_conformes"]) and bool(i["nuit_ou_visibilité_insuffisante"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
