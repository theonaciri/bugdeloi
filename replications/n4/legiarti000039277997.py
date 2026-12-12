"""Référence de l'article R313-33 (LEGIARTI000039277997), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section2/article_r313-33.catala_fr"


def ref(i):
    # Avertisseur sonore, R. 313-33.
    vm = i["véhicule_moteur"]
    ed = i["edpm_ou_cycle"]
    # Véhicule à moteur : avertisseur de route présent et homologué.
    manque_vm = vm and not (i["avertisseur_route_présent"] and i["avertisseur_homologué"])
    # EDPM ou cycle : timbre ou grelot audible à 50 mètres au moins.
    manque_ed = ed and not i["timbre_ou_grelot_audible_50_m"]
    # Tout autre signal sonore est interdit.
    autre_signal = i["autre_signal_sonore_utilisé"]
    infraction = manque_vm or manque_ed or autre_signal
    return {
        "infraction_avertisseur": infraction,
        "contravention_troisième_classe": infraction and vm,
        "contravention_première_classe": infraction and ed,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
