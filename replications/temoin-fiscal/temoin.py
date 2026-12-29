#!/usr/bin/env python3
"""Témoin fiscal reproductible (`replications/temoin-fiscal/`).

Couvre uniquement `noyau_ir` (`CalculImpôtRevenu@v1` : CGI 193, 194 I/II, 197,
1657 1 bis, revenus 2025) en arithmétique rationnelle exacte (`fractions.Fraction`),
comparé directement aux **sorties brutes** du binaire DGFiP code M protocole v2
(`dgfip-m-presence`, exécuté par `run_noyau_m.ts`), et aux 6 foyers des certificats
`C10-*` consignés.

Ne couvre ni l'assiette IR (voir `replications/ir-assiette/`) ni l'ensemble de l'impôt.
"""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from fractions import Fraction
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
C010_DIR = REPO_ROOT / "replications" / "c0.10-dgfip"
PRESENCE_LOCK_PATH = REPO_ROOT / "infra" / "mlang" / "presence.lock.json"

SITUATIONS_VALIDES = frozenset({"Célibataire", "Divorcé", "Veuf", "ImpositionCommune"})
DOMICILES_VALIDES = frozenset({"Métropole", "GuadeloupeMartiniqueRéunion", "Guyane", "GuyaneMayotte"})
ALLOWED_INPUT_KEYS = frozenset(
    {
        "id",
        "domaine",
        "revenuEuros",
        "situationFamiliale",
        "domicileFiscal",
        "agesEnfants",
        "appreciationVitSeul",
        "chargeExclusive",
    }
)
EXPECTED_NOYAU_SCHEMA = "bugdeloi/temoin-noyau-m@1"
EXPECTED_PROTOCOL = "mlang-presence-v2"
EXPECTED_PERIOD = 2025

# Barème et paramètres revenus 2025 (CGI 197, LEGIARTI000053542636@2026-02-21 ; CGI 1657, LEGIARTI000051219510@2025-02-16)
TRANCHES_2025: tuple[tuple[Fraction | None, Fraction], ...] = (
    (Fraction(11600), Fraction(0)),
    (Fraction(29579), Fraction(11, 100)),
    (Fraction(84577), Fraction(30, 100)),
    (Fraction(181917), Fraction(41, 100)),
    (None, Fraction(45, 100)),
)
PLAFOND_DEMI_PART = Fraction(1807)
PLAFOND_PARENT_ISOLE = Fraction(4262)
PLAFOND_VEUF_ENFANT = Fraction(2011)  # CGI 197 I 2, dernier alinéa (LEGIARTI000053542636@2026-02-21)
DECOTE_SEUL = Fraction(897)
DECOTE_COUPLE = Fraction(1483)
DECOTE_TAUX = Fraction(4525, 10000)
SEUIL_RECOUVREMENT = Fraction(61)
REFACTION: dict[str, tuple[Fraction, Fraction]] = {
    "GuadeloupeMartiniqueRéunion": (Fraction(30, 100), Fraction(2450)),
    "Guyane": (Fraction(40, 100), Fraction(4050)),
    "GuyaneMayotte": (Fraction(40, 100), Fraction(4050)),
}
OUTPUT_KEYS = (
    "parts",
    "bareme",
    "plafonnement_et_refaction",
    "decote",
    "cotisation_arrondie",
    "recouvrement",
)


def _load_presence_lock(arch: str = "arm64") -> str:
    data = json.loads(PRESENCE_LOCK_PATH.read_text(encoding="utf-8"))
    sha = data.get(arch, {}).get("binarySha256")
    if not isinstance(sha, str) or len(sha) != 64:
        raise ValueError(f"Verrou Mlang v2 invalide pour {arch!r} dans {PRESENCE_LOCK_PATH}")
    return sha.lower()


def _is_finite_number(v: Any) -> bool:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return False
    return v == v and v not in (float("inf"), float("-inf"))


def round_half_up(x: Fraction, scale: int = 1) -> Fraction:
    """Arrondi exact demi vers le haut (`0,50 -> 1`, CGI 1657-1)."""
    scaled = x * scale
    num, den = scaled.numerator, scaled.denominator
    if num >= 0:
        q, r = divmod(num, den)
        if 2 * r >= den:
            q += 1
    else:
        q, r = divmod(-num, den)
        if 2 * r >= den:
            q += 1
        q = -q
    return Fraction(q, scale)


def round_half_even(x: Fraction, scale: int = 1) -> Fraction:
    """Arrondi bancaire (au pair), pour mesurer l'écart face au demi-euro vers le haut."""
    scaled = x * scale
    num, den = scaled.numerator, scaled.denominator
    if num >= 0:
        q, r = divmod(num, den)
        if 2 * r > den or (2 * r == den and (q % 2 == 1)):
            q += 1
    else:
        q, r = divmod(-num, den)
        if 2 * r > den or (2 * r == den and (q % 2 == 1)):
            q += 1
        q = -q
    return Fraction(q, scale)


def r_eur(x: Fraction) -> Fraction:
    return round_half_up(x, 1)


def r_pair(x: Fraction) -> Fraction:
    return round_half_even(x, 1)


def r_cent(x: Fraction) -> Fraction:
    return round_half_up(x, 100)


def fmt_frac(x: Fraction) -> str:
    if x.denominator == 1:
        return str(x.numerator)
    d = x.denominator
    twos = fives = 0
    while d % 2 == 0:
        d //= 2
        twos += 1
    while d % 5 == 0:
        d //= 5
        fives += 1
    if d == 1:
        places = max(twos, fives)
        scaled = x * (10**places)
        sign = "-" if scaled.numerator < 0 else ""
        digits = str(abs(scaled.numerator)).zfill(places + 1)
        return f"{sign}{digits[:-places]}.{digits[-places:]}"
    return f"{x.numerator}/{x.denominator}"


def valider_entree_ir(inp: dict[str, Any]) -> None:
    """Contrat fermé : refuse toute clé inconnue ou valeur hors périmètre `CalculImpôtRevenu@v1`."""
    if not isinstance(inp, dict):
        raise ValueError("Entrée foyer invalide : dictionnaire requis.")
    unknown_keys = set(inp.keys()) - ALLOWED_INPUT_KEYS
    if unknown_keys:
        raise ValueError(f"Clés d'entrée inconnues ou hors périmètre : {sorted(unknown_keys)}")
    if "domaine" in inp and inp["domaine"] != "ir":
        raise ValueError(f"domaine hors périmètre ('ir' requis) : {inp['domaine']!r}")
    if "id" in inp and (not isinstance(inp["id"], str) or not inp["id"].strip()):
        raise ValueError(f"id invalide : {inp['id']!r}")
    rni = inp.get("revenuEuros")
    if isinstance(rni, bool) or not isinstance(rni, int) or rni < 0:
        raise ValueError(f"revenuEuros hors périmètre (entier >= 0 requis) : {rni!r}")
    situation = inp.get("situationFamiliale")
    if situation not in SITUATIONS_VALIDES:
        raise ValueError(f"situationFamiliale hors périmètre : {situation!r}")
    domicile = inp.get("domicileFiscal")
    if domicile not in DOMICILES_VALIDES:
        raise ValueError(f"domicileFiscal hors périmètre : {domicile!r}")
    ages = inp.get("agesEnfants", [])
    if not isinstance(ages, (list, tuple)):
        raise ValueError(f"agesEnfants invalide : {ages!r}")
    if len(ages) > 8:
        raise ValueError(f"Plus de 8 enfants mineurs hors périmètre DGFiP : {len(ages)}")
    for age in ages:
        if isinstance(age, bool) or not isinstance(age, int) or age < 0 or age >= 18:
            raise ValueError(f"Âge d'enfant hors périmètre (mineur 0..17 requis) : {age!r}")
    if "chargeExclusive" in inp and inp["chargeExclusive"] is not True:
        raise ValueError(f"Charge non exclusive hors périmètre : {inp['chargeExclusive']!r}")
    if situation in ("Célibataire", "Divorcé") and len(ages) >= 1:
        if "appreciationVitSeul" not in inp or not isinstance(inp["appreciationVitSeul"], bool):
            raise ValueError(
                "appreciationVitSeul (booléen explicite) requis pour un célibataire ou divorcé avec enfant."
            )
    elif "appreciationVitSeul" in inp and not isinstance(inp["appreciationVitSeul"], bool):
        raise ValueError(f"appreciationVitSeul invalide : {inp['appreciationVitSeul']!r}")


def calcul_parts(situation: str, nb_enfants: int, vit_seul: bool) -> Fraction:
    """CGI 194 I & II : célibataire/divorcé/veuf/couple, enfants mineurs en charge exclusive uniquement."""
    base = Fraction(2) if (situation == "ImpositionCommune" or (situation == "Veuf" and nb_enfants >= 1)) else Fraction(1)
    if nb_enfants == 0:
        return base
    if nb_enfants == 1:
        extra = Fraction(1, 2)
    elif nb_enfants == 2:
        extra = Fraction(1)
    else:
        extra = Fraction(nb_enfants - 1)
    if vit_seul and situation not in ("ImpositionCommune", "Veuf"):
        extra += Fraction(1, 2)
    return base + extra


def bareme_une_part(rni_par_part: Fraction) -> Fraction:
    total = Fraction(0)
    bas = Fraction(0)
    for haut, taux in TRANCHES_2025:
        if rni_par_part <= bas:
            break
        borne = rni_par_part if haut is None else min(rni_par_part, haut)
        total += (borne - bas) * taux
        if haut is not None:
            bas = haut
    return total


def calculer_ir_2025(inp: dict[str, Any], mode_arrondi: str = "cgi_1657_etapes") -> dict[str, Fraction]:
    """Calcule l'impôt dans le périmètre `CalculImpôtRevenu@v1` en rationnels exacts."""
    valider_entree_ir(inp)
    rni = Fraction(inp["revenuEuros"])
    situation = inp["situationFamiliale"]
    nb_enfants = len(inp.get("agesEnfants", []))
    domicile = inp["domicileFiscal"]
    vit_seul = bool(inp.get("appreciationVitSeul", False))

    parts = calcul_parts(situation, nb_enfants, vit_seul)
    base_parts = Fraction(2) if situation == "ImpositionCommune" else Fraction(1)
    veuf_avec_enfants = situation == "Veuf" and nb_enfants >= 1
    b_part = bareme_une_part(rni / parts)
    b_base = bareme_une_part(rni / base_parts)

    arr = r_pair if mode_arrondi == "cgi_1657_etapes_pair" else r_eur

    if mode_arrondi == "arrondi_centime_par_part":
        bareme = r_cent(b_part) * parts
        bareme_ref = r_cent(b_base) * base_parts
    elif mode_arrondi in ("cgi_1657_etapes", "cgi_1657_etapes_pair"):
        bareme = arr(b_part * parts)
        bareme_ref = arr(b_base * base_parts)
    elif mode_arrondi == "sans_arrondi_intermediaire":
        bareme = b_part * parts
        bareme_ref = b_base * base_parts
    else:
        raise ValueError(f"Mode d'arrondi inconnu : {mode_arrondi!r}")

    if parts > base_parts:
        demi_parts = (parts - base_parts) * 2
        if vit_seul and situation not in ("ImpositionCommune", "Veuf") and nb_enfants >= 1:
            plafond = PLAFOND_PARENT_ISOLE + (demi_parts - 2) * PLAFOND_DEMI_PART
        else:
            plafond = demi_parts * PLAFOND_DEMI_PART
        if veuf_avec_enfants:
            plafond += PLAFOND_VEUF_ENFANT
        impot_qf = max(bareme, bareme_ref - plafond)
    else:
        impot_qf = bareme

    apres_ref = impot_qf
    if domicile in REFACTION:
        taux_ref, plaf_ref = REFACTION[domicile]
        if mode_arrondi in ("cgi_1657_etapes", "cgi_1657_etapes_pair"):
            ref = min(plaf_ref, arr(impot_qf * taux_ref))
        elif mode_arrondi == "arrondi_centime_par_part":
            ref = min(plaf_ref, r_cent(impot_qf * taux_ref))
        else:
            ref = min(plaf_ref, impot_qf * taux_ref)
        apres_ref = impot_qf - ref

    fixe = DECOTE_COUPLE if situation == "ImpositionCommune" else DECOTE_SEUL
    decote_brute = max(Fraction(0), fixe - DECOTE_TAUX * apres_ref)
    if mode_arrondi in ("cgi_1657_etapes", "cgi_1657_etapes_pair"):
        decote = min(apres_ref, arr(decote_brute))
        cotisation = max(Fraction(0), apres_ref - decote)
    elif mode_arrondi == "arrondi_centime_par_part":
        decote = min(apres_ref, r_cent(decote_brute))
        cotisation = r_eur(max(Fraction(0), apres_ref - decote))
    else:
        decote = min(apres_ref, decote_brute)
        cotisation = max(Fraction(0), apres_ref - decote)

    recouvrement = Fraction(0) if cotisation < SEUIL_RECOUVREMENT else cotisation
    return {
        "parts": parts,
        "bareme": bareme,
        "plafonnement_et_refaction": apres_ref,
        "decote": decote,
        "cotisation_arrondie": cotisation,
        "recouvrement": recouvrement,
    }


def charger_certificats_c010() -> list[dict[str, Any]]:
    certs = []
    for p in sorted((C010_DIR / "certificates").glob("C10-*.json")):
        raw = p.read_bytes()
        data = json.loads(raw)
        data["_file"] = str(p.relative_to(REPO_ROOT))
        data["_file_sha256"] = hashlib.sha256(raw).hexdigest()
        certs.append(data)
    return certs


def valider_noyau_live(noyau_data: dict[str, Any], expected_binary_sha256: str | None = None) -> None:
    """Valide le schéma fermé des sorties brutes produites par `run_noyau_m.ts` (aucun résumé pré-agrégé)."""
    if not isinstance(noyau_data, dict):
        raise ValueError("Artefact noyau_ir invalide : objet JSON requis.")
    if noyau_data.get("schema") != EXPECTED_NOYAU_SCHEMA:
        raise ValueError(f"Schéma noyau_ir invalide : {noyau_data.get('schema')!r}")
    if noyau_data.get("protocol") != EXPECTED_PROTOCOL:
        raise ValueError(f"Protocole noyau_ir invalide : {noyau_data.get('protocol')!r}")
    arch = noyau_data.get("arch")
    if arch != "arm64":
        raise ValueError(f"Architecture noyau_ir non verrouillée : {arch!r}")
    expected_sha = (expected_binary_sha256 or _load_presence_lock(arch)).lower()
    actual_sha = noyau_data.get("binarySha256")
    if not isinstance(actual_sha, str) or actual_sha.lower() != expected_sha:
        raise ValueError(f"Empreinte du binaire noyau_ir invalide : {actual_sha!r} (attendu {expected_sha})")
    if noyau_data.get("period") != EXPECTED_PERIOD:
        raise ValueError(f"Millésime noyau_ir invalide : {noyau_data.get('period')!r} (attendu {EXPECTED_PERIOD})")
    foyers = noyau_data.get("foyers")
    if not isinstance(foyers, list):
        raise ValueError("Champ foyers absent ou non-liste dans noyau_ir.")
    total_decl = noyau_data.get("totalFoyers")
    if isinstance(total_decl, bool) or not isinstance(total_decl, int) or total_decl != len(foyers):
        raise ValueError(f"totalFoyers ({total_decl!r}) ne correspond pas à len(foyers) ({len(foyers)}).")
    seen_ids: set[str] = set()
    expected_m_keys = set(OUTPUT_KEYS)
    for row in foyers:
        if not isinstance(row, dict):
            raise ValueError("Entrée foyer non-objet dans noyau_ir.")
        fid = row.get("id")
        if not isinstance(fid, str) or not fid.strip() or fid in seen_ids:
            raise ValueError(f"Identifiant foyer invalide ou dupliqué dans noyau_ir : {fid!r}")
        seen_ids.add(fid)
        valider_entree_ir(row.get("input"))  # type: ignore[arg-type]
        m_out = row.get("m")
        if not isinstance(m_out, dict) or set(m_out.keys()) != expected_m_keys:
            raise ValueError(f"Sorties M incomplètes ou inconnues pour {fid!r}.")
        for k, v in m_out.items():
            if v is not None and not _is_finite_number(v):
                raise ValueError(f"Sortie M non numérique pour {fid!r}.{k} : {v!r}")


def comparer_noyau_live(
    noyau_data: dict[str, Any],
    expected_binary_sha256: str | None = None,
) -> dict[str, Any]:
    """Compare le calcul exact en Fraction aux sorties brutes `dgfip-m-presence` v2.

    Une sortie M à `None` (`NA`) rend le foyer `indéterminé` : elle est comptée à part,
    jamais comme une divergence numérique.
    """
    valider_noyau_live(noyau_data, expected_binary_sha256=expected_binary_sha256)
    foyers = noyau_data["foyers"]
    modes = (
        "cgi_1657_etapes",
        "cgi_1657_etapes_pair",
        "sans_arrondi_intermediaire",
        "arrondi_centime_par_part",
    )
    ecarts_par_mode: dict[str, int] = {m: 0 for m in modes}
    ecarts_par_sortie_etapes: Counter[str] = Counter()
    absentes_m: Counter[str] = Counter()
    indetermines_m = 0
    comparables = 0
    exemples_ecarts_etapes: list[dict[str, Any]] = []

    for row in foyers:
        inp = row["input"]
        m_out = row["m"]
        missing_keys = [k for k in OUTPUT_KEYS if m_out[k] is None]
        if missing_keys:
            indetermines_m += 1
            for k in missing_keys:
                absentes_m[k] += 1
            continue
        comparables += 1

        for mode in modes:
            res = calculer_ir_2025(inp, mode)
            diff_keys = [k for k in OUTPUT_KEYS if res[k] != Fraction(str(m_out[k]))]
            if diff_keys:
                ecarts_par_mode[mode] += 1
                if mode == "cgi_1657_etapes":
                    for k in diff_keys:
                        ecarts_par_sortie_etapes[k] += 1
                    if len(exemples_ecarts_etapes) < 10:
                        exemples_ecarts_etapes.append(
                            {
                                "id": row["id"],
                                "input": inp,
                                "diff_keys": diff_keys,
                                "fraction": {k: fmt_frac(res[k]) for k in OUTPUT_KEYS},
                                "dgfip_m": m_out,
                            }
                        )

    return {
        "schema": noyau_data["schema"],
        "protocol": noyau_data["protocol"],
        "arch": noyau_data["arch"],
        "binary_sha256": noyau_data["binarySha256"],
        "period": noyau_data["period"],
        "seed": noyau_data.get("seed"),
        "total_foyers": len(foyers),
        "foyers_comparables": comparables,
        "foyers_indetermines_m": indetermines_m,
        "sorties_m_non_definies": dict(absentes_m),
        "ecarts_par_mode_vs_dgfip_m": ecarts_par_mode,
        "ecarts_par_sortie_cgi_1657_etapes": dict(ecarts_par_sortie_etapes),
        "exemples_ecarts_cgi_1657_etapes": exemples_ecarts_etapes,
    }


def comparer_c010_consignes() -> dict[str, Any]:
    """Compare aussi les 6 foyers (a/b) des 3 certificats historiques C0.10."""
    certs = charger_certificats_c010()
    ecarts_etapes = 0
    ecarts_openfisca = 0
    ecarts_catala_pre283 = 0
    cas = []
    for c in certs:
        for side in ("a", "b"):
            inp = c["evidence"][f"inputs_{side}"]
            outs = c["evidence"][f"outputs_{side}"]
            res = calculer_ir_2025(inp, "cgi_1657_etapes")
            if any(res[k] != Fraction(str(outs[k]["dgfip_m"])) for k in OUTPUT_KEYS):
                ecarts_etapes += 1
            if outs["recouvrement"].get("openfisca") != outs["recouvrement"]["dgfip_m"]:
                ecarts_openfisca += 1
            if outs["recouvrement"].get("catala") != outs["recouvrement"]["dgfip_m"]:
                ecarts_catala_pre283 += 1
            cas.append(
                {
                    "cert_id": c["id"],
                    "side": side,
                    "foyer": inp["id"],
                    "fraction_cgi_1657_etapes": {k: fmt_frac(res[k]) for k in OUTPUT_KEYS},
                    "dgfip_m_consigne": {k: outs[k]["dgfip_m"] for k in OUTPUT_KEYS},
                    "openfisca_consigne_recouvrement": outs["recouvrement"].get("openfisca"),
                    "catala_pre283_consigne_recouvrement": outs["recouvrement"].get("catala"),
                }
            )
    return {
        "total_foyers": len(cas),
        "ecarts_fraction_vs_dgfip_m_consigne": ecarts_etapes,
        "ecarts_openfisca_recouvrement": ecarts_openfisca,
        "ecarts_catala_pre283_recouvrement": ecarts_catala_pre283,
        "cas": cas,
    }


def _nature(comparables: int, indetermines: int, ecarts: int) -> str:
    """Qualification unique : 0 comparable -> donnee_manquante ; non défini -> indéterminé."""
    if indetermines > 0 and ecarts == 0:
        return "indéterminé"
    if comparables == 0:
        return "donnee_manquante"
    if ecarts > 0:
        return "divergence"
    return "couvert_et_compare"


def construire_inventaire(
    noyau_live: dict[str, Any] | None,
    c010: dict[str, Any],
) -> dict[str, Any]:
    """Construit l'inventaire `noyau_ir` et millésimes depuis les seules sorties brutes validées."""
    n_comp = noyau_live["foyers_comparables"] if noyau_live else 0
    n_ind = noyau_live["foyers_indetermines_m"] if noyau_live else 0
    n_div = noyau_live["ecarts_par_mode_vs_dgfip_m"]["cgi_1657_etapes"] if noyau_live else 0
    return {
        "par_scope": [
            {
                "scope": "noyau_ir (CalculImpôtRevenu@v1 : CGI 193, 194 I/II, 197, 1657 1 bis)",
                "nature": _nature(n_comp, n_ind, n_div),
                "mesures": {
                    "foyers": noyau_live["total_foyers"] if noyau_live else 0,
                    "foyers_comparables": n_comp,
                    "foyers_indetermines_m": n_ind,
                    "ecarts_fraction_etapes_vs_m": n_div,
                },
            },
            {
                "scope": "hors_perimetre_ir (résidence alternée 194, art. 195, rattachements 196 B/196 A bis, quarts de part, réductions/crédits 197 I 5, seuil 12 € 1657 2, CHR 223 sexies ; assiette : voir replications/ir-assiette)",
                "nature": "donnee_manquante",
                "mesures": {"foyers_compares": 0},
            },
        ],
        "par_millesime": [
            {
                "millesime": "revenus 2025 (liquidation 2026)",
                "nature": _nature(n_comp, n_ind, 0),
                "mesures": {"noyau_live_foyers_comparables": n_comp},
            },
            {
                "millesime": "revenus 2024 (liquidation 2025)",
                "nature": _nature(0, 0, 0),
                "mesures": {"foyers_compares": 0},
            },
            {
                "millesime": "revenus 2026 (liquidation 2027)",
                "nature": _nature(0, 0, 0),
                "mesures": {"foyers_compares": 0},
            },
        ],
        "c010_consigne_6_foyers": {
            "openfisca_nature": _nature(c010["total_foyers"], 0, c010["ecarts_openfisca_recouvrement"]),
            "catala_pre283_nature": _nature(c010["total_foyers"], 0, c010["ecarts_catala_pre283_recouvrement"]),
        },
    }


def executer_temoin(noyau_m_path: Path | None = None) -> dict[str, Any]:
    noyau_live = (
        comparer_noyau_live(json.loads(noyau_m_path.read_text(encoding="utf-8")))
        if noyau_m_path is not None
        else None
    )
    c010 = comparer_c010_consignes()
    return {
        "note": "Un compte, pas une probabilité. Périmètre restreint : noyau_ir (CalculImpôtRevenu@v1), revenus 2025, comparé aux sorties brutes du moteur DGFiP code M v2.",
        "noyau_live_dgfip_m_v2": noyau_live,
        "c010_certificats_consignes": c010,
        "inventaire": construire_inventaire(noyau_live, c010),
    }


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Témoin fiscal noyau_ir sur sorties brutes Mlang v2.")
    parser.add_argument("--noyau-m", type=Path, default=None, help="JSON brut produit par run_noyau_m.ts")
    args = parser.parse_args()
    print(json.dumps(executer_temoin(args.noyau_m), ensure_ascii=False, indent=2))
