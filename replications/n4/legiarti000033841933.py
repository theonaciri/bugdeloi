"""Référence de l'article R435-3 (LEGIARTI000033841933), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre5/section2/article_r435-3.catala_fr"


def ref(i):
    """R. 435-3 : ensembles forains d'attraction dont la longueur dépasse les limites
    sans excéder 30 mètres (30 m inclus). Règles particulières par arrêté conjoint.

    Chaque élément doit respecter les limites réglementaires ; le non-respect de ces
    limites ou de l'arrêté est une contravention de quatrième classe (II).
    """
    longueur = i["longueur_m"]
    if longueur < 0:
        return None

    regime = (
        i["ensemble_forain_attraction"]
        and i["depasse_limite_longueur"]
        and longueur <= 30
    )
    contravention = regime and (
        (not i["elements_respectent_limites"]) or i["non_respect_regles_arrete"]
    )

    return {
        "regime_particulier_r435_3": regime,
        "contravention_quatrieme_classe": contravention,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
