#!/usr/bin/env python3
"""Rejoue Catala 1.3.2 et contrôle le résultat avec un oracle arithmétique distinct."""

import argparse
from fractions import Fraction
from hashlib import sha256
import json
import os
from pathlib import Path
from random import Random
import subprocess

HERE = Path(__file__).resolve().parent
MODEL = HERE / "modeles.catala_fr"
FIXTURES = HERE / "fixtures.json"
RESULTS = HERE / "results.json"
CATALA_VERSION = "1.3.2"
FIELDS = {"reference", "proposition", "ecart"}

IFI = [(800_000, 0), (1_300_000, 50), (2_570_000, 70), (5_000_000, 100),
       (10_000_000, 125), (None, 150)]
SUCCESSION = [(8072, 500), (12_109, 1000), (15_932, 1500), (552_324, 2000),
              (902_838, 3000), (1_805_677, 4000), (None, 4500)]


def arrondi(x):
    """Arrondi demi-supérieur d'un rationnel positif."""
    n = x + Fraction(1, 2)
    return n.numerator // n.denominator


def progressif(base, tranches):
    bas = 0
    total = Fraction(0)
    for haut, taux_bps in tranches:
        taille = max(0, (base if haut is None else min(base, haut)) - bas)
        total += Fraction(taille * taux_bps, 10_000)
        if haut is None or base <= haut:
            break
        bas = haut
    return total


def oracle(scope, inputs):
    # Le moteur Catala est écrit avec des branches par taux marginal et des
    # cumuls. Ici, calcul indépendant depuis les largeurs de tranches.
    if scope == "CsgFoyer":
        salaries = (inputs["salaire_1_centimes"], inputs["salaire_2_centimes"])
        plafond = 4 * 12 * 4005 * 100
        assiettes = [Fraction(brut) - Fraction(min(brut, plafond) * 175, 10_000)
                     for brut in salaries]
        reference = sum(arrondi(x * Fraction(92, 1000)) for x in assiettes)
        proposition = sum(arrondi(x * Fraction(66, 1000)) for x in assiettes)
    elif scope == "IfiSuppression":
        base = inputs["patrimoine_net_euros"]
        apres_decote = progressif(base, IFI) if base > 1_300_000 else Fraction(0)
        if 1_300_000 < base < 1_400_000:
            apres_decote -= 17_500 - Fraction(base, 80)
        reference, proposition = 100 * arrondi(apres_decote), 0
    elif scope == "SuccessionEnfant":
        base = max(0, inputs["part_avant_abattement_euros"] - 100_000)
        reference, proposition = 100 * arrondi(progressif(base, SUCCESSION)), 0
    else:
        raise ValueError(f"Scope inconnu : {scope}")
    return {
        "reference": reference, "proposition": proposition, "ecart": reference - proposition
    }


def commande_catala(executable, scope, inputs):
    return [
        executable, "interpret", "--no-stdlib", "--color=never",
        "--output-format=json", "--scope", scope, "--input", json.dumps(inputs), str(MODEL)
    ]


def verifier(executable, scope, inputs):
    if any(type(v) is not int or v < 0 for v in inputs.values()):
        raise ValueError(f"Entrée invalide : {scope} {inputs}")
    proc = subprocess.run(commande_catala(executable, scope, inputs),
                          text=True, capture_output=True, timeout=20, check=True)
    valeurs = json.loads(proc.stdout)
    if set(valeurs) != FIELDS:
        raise ValueError(f"Sorties Catala inattendues : {scope} {valeurs}")
    mesures = {cle: int(val) for cle, val in valeurs.items()}
    attendues = oracle(scope, inputs)
    if mesures != attendues:
        raise ValueError(f"Divergence : {scope} {inputs}\nCatala : {mesures}\nOracle : {attendues}")
    return mesures


def tests_limites(executable):
    # Centime à la frontière CSG, euro aux frontières fiscales, cas sans salaire
    # et deux salariés dont les plafonds ne doivent jamais être mutualisés.
    bornes_ifi = (800_000, 1_300_000, 1_400_000, 2_570_000, 5_000_000, 10_000_000)
    bornes_succ = [100_000 + (b or 0) for b, _ in SUCCESSION]
    bornes_succ.extend((100_010, 150_000, 250_000))
    bornes_csg = (19224000, 3000000, 2187636, 5000000)
    controle = []
    for b in bornes_ifi:
        controle.extend(("IfiSuppression", {"patrimoine_net_euros": b + d}) for d in (-1, 0, 1))
    for b in sorted(set(bornes_succ)):
        controle.extend(("SuccessionEnfant", {"part_avant_abattement_euros": b + d})
                         for d in (-1, 0, 1))
    for b in bornes_csg:
        controle.extend(("CsgFoyer", {"salaire_1_centimes": b + d,
                                        "salaire_2_centimes": s2})
                         for s2 in (0, 2_500_000, 21_000_000) for d in (-1, 0, 1))
    rng = Random(20261216)
    for _ in range(15):
        controle.extend((
            ("IfiSuppression", {"patrimoine_net_euros": rng.randrange(0, 20_000_001)}),
            ("SuccessionEnfant", {"part_avant_abattement_euros": rng.randrange(0, 3_000_001)}),
            ("CsgFoyer", {"salaire_1_centimes": rng.randrange(0, 25_000_001),
                          "salaire_2_centimes": rng.randrange(0, 25_000_001)}),
        ))
    for scope, inputs in controle:
        verifier(executable, scope, inputs)
    invalides = [
        ("IfiSuppression", {"patrimoine_net_euros": -1}),
        ("SuccessionEnfant", {"part_avant_abattement_euros": -1}),
        ("CsgFoyer", {"salaire_1_centimes": -1, "salaire_2_centimes": 0}),
    ]
    for scope, inputs in invalides:
        proc = subprocess.run(commande_catala(executable, scope, inputs), text=True,
                              capture_output=True, timeout=20)
        if proc.returncode == 0 or "assertion" not in proc.stderr.lower():
            raise ValueError(f"Le moteur doit rejeter par assertion : {scope} {inputs}")
    return len(controle), len(invalides)


def produire(executable):
    if subprocess.check_output([executable, "--version"], text=True).strip() != CATALA_VERSION:
        raise ValueError(f"Le rejeu exige Catala {CATALA_VERSION}.")
    donnees = json.loads(FIXTURES.read_text(encoding="utf-8"))
    fixtures_canon = json.dumps(donnees, ensure_ascii=False, sort_keys=True,
                               separators=(",", ":")).encode("utf-8")
    donnees["provenance"] = {
        "compiler": f"Catala {CATALA_VERSION}",
        "modelSha256": sha256(MODEL.read_bytes()).hexdigest(),
        "fixturesSha256": sha256(fixtures_canon).hexdigest(),
        "referenceDate": "2026-12-15",
        "caseKind": "Profils synthétiques, ancres réglementaires et résultats calculés.",
    }
    for scenario in donnees["scenarios"]:
        scope = scenario.pop("scope")
        for cas in scenario["cases"]:
            resultat = verifier(executable, scope, cas["inputs"])
            cas.update(
                reference=resultat["reference"] / 100,
                proposal=resultat["proposition"] / 100,
                difference=resultat["ecart"] / 100,
            )
    return donnees


def tester_corpus(executable, corpus_root, repertoire_clerk):
    """Contrôle deux noyaux de droit en vigueur déjà traduits par BugDeLoi."""
    date = "2026-12-15"
    csg = corpus_root / "css/livre1/titre3/chapitre6/section5/article_l136-8.catala_fr"
    liquidation = corpus_root / "cgi/livre2/chapitre1/section5/article_1724.catala_fr"
    csg_input = {
        "date_d_application": "2026-12-15",
        "contribution_de_base": "ContributionL136_1",
        "nature_du_revenu": "AutreRevenu",
        "appartient_au_1_du_II_de_L136_1_2": False,
        "appartient_au_premier_alinéa_du_4_du_II_de_L136_1_2": False,
        "revenu_fiscal_avant_dernière_année": None,
        "revenu_fiscal_antépénultième_année": None,
        "appréciation_III_2_lu_avec_antépénultième_année": False,
        "appréciation_quart_de_part_majoration_proportionnelle": None,
        "appréciation_coefficient_porte_sur_le_seul_montant_de_base": None,
        "nombre_de_parts": 1,
        "zone_géographique": "Métropole",
        "coefficient_de_revalorisation": 1
    }
    liquidation_input = {
        "date_d_application": date,
        "décompte_de_l_impôt_ou_de_la_taxe_avant_arrondissement": "0.50",
    }
    for fichier, scope, inputs, id_legifrance, no_stdlib in (
        (csg, "TauxContributionSociale", csg_input, "LEGIARTI000054336623", False),
        (liquidation, "ArrondissementLiquidation1724", liquidation_input,
         "LEGIARTI000006312863", True),
    ):
        if id_legifrance not in fichier.read_text(encoding="utf-8"):
            raise ValueError(f"La version de référence a changé : {fichier}")
        commande = [executable, "interpret", "--output-format=json", "--scope", scope,
                    "--input", json.dumps(inputs), str(fichier)]
        if no_stdlib:
            commande.append("--no-stdlib")
        if repertoire_clerk is not None and os.sep in executable:
            commande[0] = str(Path(executable).resolve())
        proc = subprocess.run(commande, cwd=repertoire_clerk,
                              text=True, capture_output=True, timeout=20, check=True)
        resultat = json.loads(proc.stdout)
        if id_legifrance == "LEGIARTI000054336623":
            taux = Fraction(resultat["taux_applicable"]["TauxDéterminé"])
            if resultat["lecture_à_qualifier"] or taux != Fraction(92, 1000):
                raise ValueError(f"Taux de référence inattendu dans le corpus : {resultat}")
            # Même taux, par exemple sur l’assiette de 30 000 € × 98,25 %.
            cas = {"salaire_1_centimes": 3_000_000, "salaire_2_centimes": 0}
            attendu = arrondi(3_000_000 * Fraction(9825, 10_000) * taux)
        else:
            # Le modèle contrefactuel appelle le même arrondi dans le cas
            # publié de la part héritée de 100 010 € (droit exact de 0,50 €).
            attendu = 100 * Fraction(resultat["décompte_arrondi_à_l_euro"])
            cas = {"part_avant_abattement_euros": 100_010}
        mode = "CsgFoyer" if id_legifrance == "LEGIARTI000054336623" else "SuccessionEnfant"
        if verifier(executable, mode, cas)["reference"] != attendu:
            raise ValueError(f"Le scénario diverge du corpus : {scope} {resultat}")
    print("Corpus : deux cas concordants (taux CSS L. 136-8 et arrondi CGI 1724).")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catala", default=os.environ.get("CATALA_BIN", "catala"),
                        help="Chemin du binaire Catala 1.3.2")
    parser.add_argument("--write", action="store_true",
                        help="Régénère results.json ; vérifie seulement par défaut")
    parser.add_argument("--corpus", type=Path, help="Facultatif : dossier corpus du dépôt")
    parser.add_argument("--clerk-workdir", type=Path,
                        help="Dossier où Clerk a préparé _build/libcatala")
    args = parser.parse_args()
    donnees = produire(args.catala)
    bornes, invalides = tests_limites(args.catala)
    rendu = json.dumps(donnees, ensure_ascii=False, indent=2) + "\n"
    if args.write:
        RESULTS.write_text(rendu, encoding="utf-8")
    elif json.loads(RESULTS.read_text(encoding="utf-8")) != donnees:
        raise SystemExit("results.json ne correspond pas au rejeu ; régénérer et revoir le diff.")
    n = sum(len(s["cases"]) for s in donnees["scenarios"])
    print(f"Catala {CATALA_VERSION} et oracle concordants : {n} cas publiés, "
          f"{bornes} cas supplémentaires et {invalides} entrées invalides rejetées.")
    if args.corpus:
        tester_corpus(args.catala, args.corpus.resolve(), args.clerk_workdir)


if __name__ == "__main__":
    main()
