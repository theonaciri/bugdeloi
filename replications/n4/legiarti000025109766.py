"""Référence de l'article R234-6 (LEGIARTI000025109766), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre3/chapitre4/article_r234-6.catala_fr"


def ref(i):
    """R234-6 : éthylotest anti-démarrage obligatoire, conduite après contournement."""
    contravention = bool(
        i["conduit_véhicule_équipé"]
        and (i["démarrage_par_tiers"] or i["dispositif_neutralisé_ou_détérioré"] or i["usage_empêchant_mesure"])
    )
    return {
        # Obligation d'utiliser le dispositif avant démarrage : elle s'applique si le véhicule est équipé.
        "obligation_utilisation_avant_démarrage": bool(i["équipement_obligatoire"]),
        "contravention_quatrième_classe": contravention,
        "facilitation_punie": bool(i["facilite_sciemment"] and contravention),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
