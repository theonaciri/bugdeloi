"""Rejoue les différences de l'export EDIFIS, sans réseau ni dépendance."""
import csv
import hashlib
import json
from decimal import Decimal
from pathlib import Path

CSV = Path(__file__).with_name("edifis-2026.csv")
SHA256_ORIGINAL = "fcdb112762a5b1c39ab30f6f7b267f50dccf42aad629ea278a625d8b58a1b72b"
SMIC = "Revenus primaires bruts en % du Smic brut temps plein"
POSTES = (
    SMIC,
    "Salaire brut (PR)",
    "Salaire net (PR)",
    "Revenu net imposable du ménage (N)",
    "RSA - Montant",
    "AL - Montant",
    "PA - Montant",
    "Prime de Noël - Montant",
    "Allocations familiales - Montant",
    "Allocation de rentrée scolaire - Montant",
    "Total des prestations",
    "Total des impôts",
    "Revenu disponible",
)


def lire():
    contenu = CSV.read_bytes().decode("utf-8")
    original = contenu.encode("latin-1")
    if hashlib.sha256(original).hexdigest() != SHA256_ORIGINAL:
        raise ValueError("Empreinte de l'export original différente")
    lignes = [
        {cle: Decimal(v.replace(",", ".")) for cle, v in ligne.items()}
        for ligne in csv.DictReader(contenu.splitlines(), delimiter=";")
    ]
    if [ligne[SMIC] for ligne in lignes] != [
        Decimal(i) / 10 for i in range(701)
    ]:
        raise ValueError("Balayage inattendu")
    return lignes


def rejouer():
    lignes = lire()
    sorties = [
        (avant, apres)
        for avant, apres in zip(lignes, lignes[1:])
        if avant["RSA - Montant"] > 0 and apres["RSA - Montant"] == 0
    ]
    if len(sorties) != 1:
        raise ValueError("Nombre inattendu de sorties du RSA")
    avant, apres = sorties[0]
    ecarts = {cle: apres[cle] - avant[cle] for cle in POSTES}
    return {
        "nombre_de_cas": len(lignes),
        "unite": "euros mensuels sauf pourcentage du SMIC",
        "avant": {cle: avant[cle] for cle in POSTES},
        "apres": {cle: apres[cle] for cle in POSTES},
        "ecarts": ecarts,
    }


if __name__ == "__main__":
    print(json.dumps(rejouer(), ensure_ascii=False, indent=2, default=str))
