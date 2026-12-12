"""Référence de l'article R434-2 (LEGIARTI000006842367), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre4/article_r434-2.catala_fr"


def ref(i):
    """R. 434-2 : convois de deux ou trois véhicules attelés.

    Convoi de deux : au plus quatre animaux au premier, deux (de front) au second.
    Convoi de trois : au plus deux au premier, un au deuxième, un au troisième.
    Animaux du deuxième et du troisième attachés à l'arrière du véhicule qui précède.
    Le texte ne règle pas les convois de quatre véhicules ou plus : ils ne sont pas
    constatés ici (résultats faux). Contravention de deuxième classe.
    """
    n = i["nombre_vehicules"]
    a1 = i["animaux_premier"]
    a2 = i["animaux_second"]
    a3 = i["animaux_troisieme"]

    if n < 1 or min(a1, a2, a3) < 0:
        return None
    # Des animaux sur un véhicule qui n'existe pas : entrée impossible.
    if n < 3 and a3 > 0:
        return None
    if n < 2 and a2 > 0:
        return None

    deux = n == 2 and (a1 > 4 or a2 > 2)
    trois = n == 3 and (a1 > 2 or a2 > 1 or a3 > 1)
    attache = n >= 2 and not i["attaches_arriere_precedent"] and (a2 > 0 or a3 > 0)

    return {
        "non_conforme_deux_vehicules": deux,
        "non_conforme_trois_vehicules": trois,
        "non_conforme_attache": attache,
        "contravention_deuxieme_classe": deux or trois or attache,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
