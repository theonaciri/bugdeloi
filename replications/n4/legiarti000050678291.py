"""Référence de l'article R313-20 (LEGIARTI000050678291), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-20.catala_fr"


def ref(i):
    # Catadioptres avant : remorques de véhicules à moteur 4 roues (2 blancs) ; EDPM et cycles (1 blanc) ;
    # animaux de trait grands (2 blancs).
    infr_remorque = bool(i["remorque_obligatoire_i"]) and i["catadioptres_avant_blancs_présents"] < 2
    infr_edpm = bool(i["edpm_ou_cycle"]) and not bool(i["catadioptre_avant_blanc_présent"])
    infr_trac = bool(i["traction_animale_grande"]) and i["catadioptres_avant_animal_présents"] < 2
    return {
        "infraction_avant_remorque": infr_remorque,
        "infraction_edpm_cycle": infr_edpm,
        "infraction_traction_animale": infr_trac,
        "contravention_troisième_classe": infr_remorque or infr_trac,
        "contravention_première_classe": infr_edpm,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
