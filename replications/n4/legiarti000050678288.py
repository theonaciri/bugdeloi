"""Référence de l'article R313-19 (LEGIARTI000050678288), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-19.catala_fr"


def ref(i):
    # Catadioptres latéraux : obligatoires selon I (catégorie_obligation_i) ; EDPM et cycles sauf pneumatiques
    # rétroréfléchissants (III).
    obligation = bool(i["catégorie_obligation_i"]) or (
        bool(i["edpm_ou_cycle"]) and not bool(i["pneumatiques_rétroréfléchissants"])
    )
    infraction = obligation and not bool(i["catadioptre_latéral_conforme"])
    return {
        "obligation_catadioptre_latéral": obligation,
        "infraction_catadioptre_latéral": infraction,
        "contravention_troisième_classe": infraction and bool(i["véhicule_moteur"]),
        "contravention_première_classe": infraction and bool(i["edpm_ou_cycle"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
