#!/usr/bin/env python3
"""Vérifications déterministes et indépendantes des anomalies, à partir des XML DILA uniquement.

Aucun import de `packages/sweep`, aucun accès PostgreSQL.
Chaque fonction retourne un dictionnaire `{ok: bool, conclusion: str, details: dict, errors: list[str]}`.
"""

from __future__ import annotations

import hashlib
import re
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from dila_reader import LegiArticle, normalize_num, sha256_text

IN_FORCE_ETATS = {"VIGUEUR", "ABROGE_DIFF"}
ENDED_ETATS = {"ABROGE", "TRANSFERE", "PERIME"}
NEVER_IN_FORCE = {"MODIFIE_MORT_NE", "SANS_EFFET"}
TEMPORAL_QUALIFIER_RE = re.compile(
    r"rédaction antérieure|en vigueur (?:au|à|avant)|dispositions? transitoires?|abrogé",
    re.IGNORECASE,
)
FR_MONTHS = {
    "janvier": 1,
    "février": 2,
    "fevrier": 2,
    "mars": 3,
    "avril": 4,
    "mai": 5,
    "juin": 6,
    "juillet": 7,
    "août": 8,
    "aout": 8,
    "septembre": 9,
    "octobre": 10,
    "novembre": 11,
    "décembre": 12,
    "decembre": 12,
}


def verify_dossier_sources_and_citations(
    dossier: dict[str, Any],
    articles: dict[str, LegiArticle],
    check_archive_sha: bool = True,
) -> list[str]:
    """Vérifie présence, absence de suppression, SHA-256 (archive, XML, texte) et citations exactes."""
    errors: list[str] = []
    for src in dossier["sources_officielles"]:
        lid = src["legiarti"]
        art = articles.get(lid)
        if art is None:
            errors.append(f"Article absent des archives DILA : {lid}")
            continue
        if art.deleted_by:
            errors.append(f"Article supprimé par {art.deleted_by} : {lid}")
        if check_archive_sha and art.archive_sha256 != src["archive_sha256"]:
            errors.append(
                f"{lid} archive_sha256 modifié : dossier={src['archive_sha256']} vs lu={art.archive_sha256}"
            )
        if art.xml_sha256 != src["xml_sha256"]:
            errors.append(f"{lid} xml_sha256 modifié : dossier={src['xml_sha256']} vs lu={art.xml_sha256}")
        if art.content_text_sha256 != src["text_sha256"]:
            errors.append(
                f"{lid} text_sha256 modifié : dossier={src['text_sha256']} vs lu={art.content_text_sha256}"
            )
        if art.etat != src["etat"]:
            errors.append(f"{lid} etat modifié : dossier={src['etat']} vs lu={art.etat}")
        if art.date_debut != src["date_debut"] or art.date_fin != src["date_fin"]:
            errors.append(
                f"{lid} dates modifiées : dossier={src['date_debut']}..{src['date_fin']} "
                f"vs lu={art.date_debut}..{art.date_fin}"
            )
        if art.member_path != src["member_path"]:
            errors.append(
                f"{lid} member_path modifié : dossier={src['member_path']} vs lu={art.member_path}"
            )

    for cit in dossier["citations_exactes"]:
        lid = cit["legiarti"]
        extrait = cit["extrait"]
        if hashlib.sha256(extrait.encode("utf-8")).hexdigest() != cit["extrait_sha256"]:
            errors.append(f"Citation {lid} ({cit['role']}) : extrait_sha256 incohérent.")
        art = articles.get(lid)
        if art is None:
            continue
        if extrait not in art.content_text:
            errors.append(f"Citation introuvable verbatim dans {lid} ({cit['role']}) : {extrait!r}")
    return errors


def _words5(text: str) -> set[str]:
    return set(re.findall(r"[a-zàâäéèêëîïôöùûüÿçœæ]{5,}", text.lower()))


def word_overlap_ratio(a: str, b: str) -> tuple[float, list[str]]:
    wa, wb = _words5(a), _words5(b)
    common = sorted(wa & wb)
    denom = min(len(wa), len(wb))
    return (len(common) / denom if denom else 1.0), common


def check_numero_reutilise(dossier: dict[str, Any], articles: dict[str, LegiArticle]) -> dict[str, Any]:
    errors = verify_dossier_sources_and_citations(dossier, articles)
    proj = dossier["dates_effet"]["projection"]
    source_id = next(c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "citant")
    orig_id = next(c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "cible_origine")
    last_id = next(
        (c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "cible_fin"),
        orig_id,
    )
    curr_id = next(c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "cible_actuelle")
    src = articles.get(source_id)
    orig = articles.get(orig_id)
    last = articles.get(last_id)
    curr = articles.get(curr_id)
    details: dict[str, Any] = {}
    if not (src and orig and last and curr):
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    if src.etat not in IN_FORCE_ETATS or not (src.date_debut <= proj < src.date_fin):
        errors.append(f"Source {src.id} non en vigueur au {proj} ({src.etat}, {src.date_debut}..{src.date_fin}).")
    if TEMPORAL_QUALIFIER_RE.search(src.content_text):
        errors.append(f"Source {src.id} contient un qualificatif temporel à vérifier.")
    if last.etat not in ENDED_ETATS:
        errors.append(f"Dernière version d'origine {last.id} non close ({last.etat}).")
    if not (orig.date_debut <= src.date_debut < orig.date_fin):
        errors.append(
            f"Cible d'origine {orig.id} ne couvre pas l'entrée en vigueur du citant ({src.date_debut})."
        )
    if last.date_fin >= curr.date_debut:
        errors.append(
            f"Absence d'interruption entre {last.id} (fin {last.date_fin}) et {curr.id} (début {curr.date_debut})."
        )
    if curr.etat not in IN_FORCE_ETATS or not (curr.date_debut <= proj < curr.date_fin):
        errors.append(f"Cible actuelle {curr.id} non en vigueur au {proj}.")
    if normalize_num(orig.num) != normalize_num(curr.num) or normalize_num(last.num) != normalize_num(curr.num):
        errors.append(f"Numéros différents : {orig.num} / {last.num} vs {curr.num}.")

    ratio, common = word_overlap_ratio(orig.content_text, curr.content_text)
    if ratio >= 0.4:
        errors.append(f"Recouvrement lexical élevé ({ratio:.4f}) : reprise probable du même texte.")
    gap_days = (date.fromisoformat(curr.date_debut) - date.fromisoformat(last.date_fin)).days
    links_to_new = [l.id for l in src.liens if l.typelien == "CITATION" and l.id == curr.id]
    links_to_old = [
        l.id
        for l in src.liens
        if l.typelien == "CITATION"
        and any(v.id == l.id and v.debut <= last.date_debut for v in curr.versions)
    ]
    details = {
        "projection": proj,
        "interruption_jours": gap_days,
        "recouvrement_lexical": round(ratio, 4),
        "mots_communs": common,
        "liens_citation_ancien": links_to_old,
        "liens_citation_nouveau": links_to_new,
    }
    return {
        "ok": not errors,
        "conclusion": "reproduit" if not errors else "indéterminé",
        "details": details,
        "errors": errors,
    }


def _top_level_items(paragraphs: list[str], is_roman: bool) -> list[str]:
    found: list[str] = []
    pat = r"^(X{0,3}(?:IX|IV|V?I{1,3}|V))\s*[.)–—-]" if is_roman else r"^(\d+°)(?![\w°])"
    for p in paragraphs:
        m = re.match(pat, p.strip())
        if m:
            found.append(m.group(1))
    return found


def check_subdivision_absente(dossier: dict[str, Any], articles: dict[str, LegiArticle]) -> dict[str, Any]:
    errors = verify_dossier_sources_and_citations(dossier, articles)
    proj = dossier["dates_effet"]["projection"]
    source_id = next(c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "citant")
    curr_id = next(c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "cible_actuelle")
    prev_ids = [c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "cible_anterieure"]
    fut_ids = [c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "citant_futur"]
    src = articles.get(source_id)
    curr = articles.get(curr_id)
    details: dict[str, Any] = {}
    if not (src and curr):
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    if src.etat not in IN_FORCE_ETATS or not (src.date_debut <= proj < src.date_fin):
        errors.append(f"Source {src.id} non en vigueur au {proj} ({src.etat}, {src.date_debut}..{src.date_fin}).")
    if curr.etat not in IN_FORCE_ETATS or not (curr.date_debut <= proj < curr.date_fin):
        errors.append(f"Cible {curr.id} non en vigueur au {proj}.")

    cited_sub = next(
        (
            m.group(1)
            for c in dossier["citations_exactes"]
            if c["role"] == "citant"
            and (
                m := (
                    re.search(r"(?<!\d)(\d+°)(?![\w°])", c["extrait"])
                    or re.search(
                        r"\b(?:du|au|le|et du)\s+(X{0,3}(?:IX|IV|V?I{1,3}|V))\s+de l'article",
                        c["extrait"],
                    )
                )
            )
        ),
        None,
    )
    if not cited_sub:
        errors.append("Subdivision citée non extraite de la citation du citant.")
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    is_roman = not cited_sub.endswith("°")
    curr_items = _top_level_items(curr.paragraphs, is_roman)
    if cited_sub in curr_items:
        errors.append(f"La subdivision {cited_sub} est en fait présente dans {curr.id} ({curr_items}).")
    prev_items: dict[str, list[str]] = {}
    for pid in prev_ids:
        pa = articles.get(pid)
        if pa:
            prev_items[pid] = _top_level_items(pa.paragraphs, is_roman)
            if cited_sub not in prev_items[pid]:
                errors.append(f"Subdivision {cited_sub} introuvable dans la version antérieure {pid} ({prev_items[pid]}).")
    fut_persists: dict[str, bool] = {}
    for fid in fut_ids:
        fa = articles.get(fid)
        if fa:
            fut_persists[fid] = cited_sub in fa.content_text and normalize_num(curr.num).lstrip("LRDA") in fa.content_text

    details = {
        "projection": proj,
        "subdivision_citee": cited_sub,
        "subdivisions_actuelles": curr_items,
        "subdivisions_anterieures": prev_items,
        "persistance_version_future": fut_persists,
    }
    return {
        "ok": not errors,
        "conclusion": "reproduit" if not errors else "indéterminé",
        "details": details,
        "errors": errors,
    }


def _round_eur(value: Decimal) -> Decimal:
    return value.quantize(Decimal("1"), rounding=ROUND_HALF_UP)


def _parse_fr_decimal(s: str) -> Decimal:
    return Decimal(s.replace("\u00a0", "").replace("\u202f", "").replace(" ", "").replace(",", "."))


def check_falaise_ir(dossier: dict[str, Any], articles: dict[str, LegiArticle]) -> dict[str, Any]:
    errors = verify_dossier_sources_and_citations(dossier, articles)
    proj = dossier["dates_effet"]["projection"]
    for src in dossier["sources_officielles"]:
        art = articles.get(src["legiarti"])
        if art and (art.etat not in IN_FORCE_ETATS or not (art.date_debut <= proj < art.date_fin)):
            errors.append(f"Article CGI {art.num} ({art.id}) non en vigueur au {proj}.")

    art_197 = articles.get("LEGIARTI000053542636")
    art_1657 = articles.get("LEGIARTI000051219510")
    details: dict[str, Any] = {}
    if not (art_197 and art_1657):
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    # Extraction directe des paramètres depuis le texte officiel DILA (aucune constante muette).
    m_seuil0 = re.search(r"excède\s+([\d ]+)\s*€", art_197.content_text)
    m_t1 = re.search(r"([\d,]+)\s*%\s*pour la fraction supérieure à\s*([\d ]+)\s*€\s*et inférieure ou égale à\s*([\d ]+)\s*€", art_197.content_text)
    m_dec = re.search(r"différence entre\s*([\d ]+)\s*€\s*et\s*([\d,]+)\s*%\s*de son montant pour les contribuables célibataires", art_197.content_text)
    m_rec = re.search(r"inférieur à\s*([\d ]+)\s*€", art_1657.content_text)
    if not (m_seuil0 and m_t1 and m_dec and m_rec):
        errors.append("Impossible d'extraire les constantes fiscales depuis CGI 197 / 1657.")
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    seuil0 = _parse_fr_decimal(m_seuil0.group(1))
    taux1 = _parse_fr_decimal(m_t1.group(1)) / Decimal("100")
    plafond1 = _parse_fr_decimal(m_t1.group(3))
    decote_fixe = _parse_fr_decimal(m_dec.group(1))
    decote_taux = _parse_fr_decimal(m_dec.group(2)) / Decimal("100")
    seuil_rec = _parse_fr_decimal(m_rec.group(1))

    def calc_h1(rni_raw: Decimal) -> dict[str, str]:
        rni_arr = _round_eur(rni_raw)
        tranche = max(Decimal("0"), min(rni_arr, plafond1) - seuil0)
        brut_exact = tranche * taux1
        brut_arr = _round_eur(brut_exact)
        dec_exact = max(Decimal("0"), decote_fixe - decote_taux * brut_arr)
        dec_arr = _round_eur(dec_exact)
        net = max(Decimal("0"), brut_arr - dec_arr)
        rec = Decimal("0") if net < seuil_rec else net
        return {
            "rni_arr": str(rni_arr),
            "brut_exact": f"{brut_exact:.2f}",
            "brut_arr": str(brut_arr),
            "decote_exact": f"{dec_exact:.4f}",
            "decote_arr": str(dec_arr),
            "net": str(net),
            "recouvrement": str(rec),
        }

    def calc_h2_sans_arrondi_intermediaire(rni_raw: Decimal) -> dict[str, str]:
        rni_arr = _round_eur(rni_raw)
        tranche = max(Decimal("0"), min(rni_arr, plafond1) - seuil0)
        brut_exact = tranche * taux1
        dec_exact = max(Decimal("0"), decote_fixe - decote_taux * brut_exact)
        net_exact = max(Decimal("0"), brut_exact - dec_exact)
        net = _round_eur(net_exact)
        rec = Decimal("0") if net < seuil_rec else net
        return {"brut_exact": f"{brut_exact:.2f}", "net_exact": f"{net_exact:.4f}", "net": str(net), "recouvrement": str(rec)}

    res_a = calc_h1(Decimal("17595.49"))
    res_b = calc_h1(Decimal("17596.31"))
    h2_a = calc_h2_sans_arrondi_intermediaire(Decimal("17595.49"))
    h2_b = calc_h2_sans_arrondi_intermediaire(Decimal("17596.31"))

    net_avant_a = Decimal("18855.43")
    net_avant_b = Decimal("18856.22")
    delta_apres_ir = (net_avant_b - Decimal(res_b["recouvrement"])) - (net_avant_a - Decimal(res_a["recouvrement"]))

    if res_a["recouvrement"] != "0" or res_b["recouvrement"] != "62":
        errors.append(f"Écart de recouvrement H1 : A={res_a['recouvrement']}, B={res_b['recouvrement']}.")
    if delta_apres_ir != Decimal("-61.21"):
        errors.append(f"Écart de variation nette après IR : {delta_apres_ir} € (attendu -61.21 €).")

    details = {
        "parametres_extraits": {
            "seuil_0": str(seuil0),
            "taux_tranche_1": str(taux1),
            "plafond_tranche_1": str(plafond1),
            "decote_fixe": str(decote_fixe),
            "decote_taux": str(decote_taux),
            "seuil_recouvrement": str(seuil_rec),
        },
        "scenario_a_h1": res_a,
        "scenario_b_h1": res_b,
        "delta_net_apres_ir_h1": str(delta_apres_ir),
        "sensibilite_h2_sans_arrondi_intermediaire": {"a": h2_a, "b": h2_b},
    }
    return {
        "ok": not errors,
        "conclusion": "reproduit" if not errors else "indéterminé",
        "details": details,
        "errors": errors,
    }


def _parse_fr_date_expr(text: str) -> date | None:
    m = re.search(r"jusqu'au\s+(\d{1,2})(?:er)?\s+([a-zàâäéèêëîïôöùûü]+)\s+(\d{4})", text, re.IGNORECASE)
    if not m:
        return None
    month = FR_MONTHS.get(m.group(2).lower())
    if not month:
        return None
    return date(int(m.group(3)), month, int(m.group(1)))


def check_caduc_date(dossier: dict[str, Any], articles: dict[str, LegiArticle]) -> dict[str, Any]:
    errors = verify_dossier_sources_and_citations(dossier, articles)
    proj_str = dossier["dates_effet"]["projection"]
    proj = date.fromisoformat(proj_str)
    source_id = next(c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "citant")
    src = articles.get(source_id)
    details: dict[str, Any] = {}
    if not src:
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    if src.etat not in IN_FORCE_ETATS or not (src.date_debut <= proj_str < src.date_fin):
        errors.append(f"Article {src.id} non en vigueur au {proj_str}.")
    borne = _parse_fr_date_expr(src.content_text)
    if borne is None:
        errors.append(f"Borne temporelle introuvable dans {src.id}.")
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}
    if not (borne < proj):
        errors.append(f"Borne {borne.isoformat()} non antérieure à {proj_str}.")
    newer = [
        v.id
        for v in src.versions
        if v.id != src.id and v.etat not in NEVER_IN_FORCE and v.debut > src.date_debut
    ]
    if newer:
        errors.append(f"Version plus récente présente dans <VERSIONS> : {newer}.")
    details = {
        "projection": proj_str,
        "borne_extraite": borne.isoformat(),
        "jours_ecoules": (proj - borne).days,
        "versions_ulterieures": newer,
    }
    return {
        "ok": not errors,
        "conclusion": "reproduit" if not errors else "indéterminé",
        "details": details,
        "errors": errors,
    }


def check_alinea_deplace(dossier: dict[str, Any], articles: dict[str, LegiArticle]) -> dict[str, Any]:
    errors = verify_dossier_sources_and_citations(dossier, articles)
    proj = dossier["dates_effet"]["projection"]
    source_id = next(c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "citant")
    src = articles.get(source_id)
    if not src:
        return {"ok": False, "conclusion": "indéterminé", "details": {}, "errors": errors}
    if src.etat not in IN_FORCE_ETATS or not (src.date_debut <= proj < src.date_fin):
        errors.append(f"Source {src.id} non en vigueur au {proj}.")

    # Ordonner les versions de l'article cible par date_debut.
    chain_ids = [s["legiarti"] for s in dossier["sources_officielles"] if s.get("role") == "cible_chaine"]
    chain = [articles[cid] for cid in chain_ids if cid in articles]
    if len(chain) != len(chain_ids) or len(chain) < 2:
        errors.append(f"Chaîne de versions cible incomplète ({len(chain)}/{len(chain_ids)}).")
        return {"ok": False, "conclusion": "indéterminé", "details": {}, "errors": errors}
    chain.sort(key=lambda a: a.date_debut)

    for i in range(1, len(chain)):
        if chain[i - 1].date_fin != chain[i].date_debut:
            errors.append(
                f"Discontinuité entre {chain[i - 1].id} (fin {chain[i - 1].date_fin}) "
                f"et {chain[i].id} (début {chain[i].date_debut})."
            )
    if not (chain[0].date_debut <= src.date_debut < chain[0].date_fin):
        errors.append(
            f"La première version cible {chain[0].id} ne couvre pas l'entrée en vigueur du citant ({src.date_debut})."
        )
    if chain[-1].etat not in IN_FORCE_ETATS or not (chain[-1].date_debut <= proj < chain[-1].date_fin):
        errors.append(f"La dernière version cible {chain[-1].id} n'est pas en vigueur au {proj}.")

    rank_cited = 3
    anchor = chain[0].paragraphs[rank_cited - 1]
    ranks_per_version: list[dict[str, Any]] = []
    for v in chain:
        hits = [i + 1 for i, p in enumerate(v.paragraphs) if p == anchor]
        if len(hits) != 1:
            errors.append(f"Passage ancre non unique dans {v.id} : {hits}.")
        ranks_per_version.append({"legiarti": v.id, "debut": v.date_debut, "fin": v.date_fin, "rang": hits})
    final_hits = ranks_per_version[-1]["rang"]
    if final_hits == [rank_cited]:
        errors.append(f"Le passage ancre est resté au rang {rank_cited}.")
    current_at_cited = chain[-1].paragraphs[rank_cited - 1]
    if current_at_cited == anchor:
        errors.append("Le texte actuel au rang cité est identique au passage ancre.")

    details = {
        "projection": proj,
        "rang_cite": rank_cited,
        "rang_final": final_hits[0] if len(final_hits) == 1 else final_hits,
        "ancre_sha256": sha256_text(anchor),
        "texte_actuel_au_rang_cite_sha256": sha256_text(current_at_cited),
        "historique": ranks_per_version,
    }
    return {
        "ok": not errors,
        "conclusion": "reproduit" if not errors else "indéterminé",
        "details": details,
        "errors": errors,
    }


CHECKERS = {
    "numero_reutilise": check_numero_reutilise,
    "subdivision_absente": check_subdivision_absente,
    "falaise_ir": check_falaise_ir,
    "caduc_date": check_caduc_date,
    "alinea_deplace": check_alinea_deplace,
}
