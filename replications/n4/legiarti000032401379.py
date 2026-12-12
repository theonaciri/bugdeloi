"""Référence de l'article R316-3 (LEGIARTI000032401379), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre6/article_r316-3.catala_fr"


def ref(i):
    # R. 316-3 : vitres. Transparence présumée suffisante à 70 % ou plus (hypothèse : seuil de présomption).
    t = i["transmission_lumiere_pourcent"]
    if t < 0 or t > 100:
        return None
    violation = (i["vitre_avant_ou_pare_brise"] and t < 70) or i["arrete_transparence_viole"]
    interdite = i["operation_realisee_sur_vitre"] and i["appreciation_operation_reduit_securite"]
    infraction = (
        i["arrete_non_transparence_viole"]
        or i["appreciation_vitre_non_conforme_securite"]
        or interdite
    )
    return {
        "violation_transparence": violation,
        "operation_interdite": interdite,
        "infraction_vitre": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
