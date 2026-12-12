"""Référence de l'article R435-6 (LEGIARTI000033839761), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre5/section3/article_r435-6.catala_fr"


def ref(i):
    """R. 435-6 : bateaux amphibies (déclaration préalable et récépissé).

    Sans déclaration ni récépissé : cinquième classe (II, 1er alinéa).
    Sans respecter les prescriptions du récépissé ou de l'arrêté : quatrième classe
    (indépendant de la déclaration, car l'arrêté s'applique à tout bateau amphibie).
    Récépissé non présenté immédiatement : première classe (récépissé existant seulement).
    Immobilisation possible en cas d'infraction (III).
    """
    amphibie = i["bateau_amphibie"]
    recepisse = i["declaration_et_recepisse_obtenus"]
    presente = i["recepisse_presente_immediatement"]
    respectees = i["prescriptions_respectees"]

    sans_declaration = amphibie and not recepisse
    prescriptions = amphibie and not respectees
    non_presente = amphibie and recepisse and not presente

    return {
        "contravention_cinquieme_sans_declaration": sans_declaration,
        "contravention_quatrieme_prescriptions": prescriptions,
        "contravention_premiere_presentation": non_presente,
        "immobilisation_possible": sans_declaration or prescriptions or non_presente,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
