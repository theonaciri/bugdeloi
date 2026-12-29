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
CODE_NAMES = {
    "code de la sécurité sociale": "CSS",
    "code du travail": "CT",
    "code de la construction et de l'habitation": "CCH",
    "code de l'action sociale et des familles": "CASF",
    "code de la consommation": "CCONS",
    "code monétaire et financier": "CMF",
    "code général des impôts": "CGI",
    "code rural et de la pêche maritime": "CR",
}
FR_ORDINALS = {
    "premier": 1,
    "1er": 1,
    "deuxième": 2,
    "second": 2,
    "2e": 2,
    "2ème": 2,
    "troisième": 3,
    "3e": 3,
    "3ème": 3,
    "quatrième": 4,
    "4e": 4,
    "4ème": 4,
    "cinquième": 5,
    "5e": 5,
    "5ème": 5,
    "sixième": 6,
    "6e": 6,
    "6ème": 6,
    "septième": 7,
    "7e": 7,
    "7ème": 7,
    "huitième": 8,
    "8e": 8,
    "8ème": 8,
    "neuvième": 9,
    "9e": 9,
    "9ème": 9,
    "dixième": 10,
    "10e": 10,
    "10ème": 10,
    "onzième": 11,
    "11e": 11,
    "11ème": 11,
    "douzième": 12,
    "12e": 12,
    "12ème": 12,
    "treizième": 13,
    "13e": 13,
    "13ème": 13,
    "quatorzième": 14,
    "14e": 14,
    "14ème": 14,
    "quinzième": 15,
    "15e": 15,
    "15ème": 15,
}
ARTICLE_REF_RE = re.compile(
    r"\barticle\s+([LRDA]\.?\s*\d+(?:-\d+)*|\d+(?:\s+(?:bis|ter|quater))?)"
    r"(?:\s+du\s+(présent code|code\s+[a-zàâäéèêëîïôöùûüÿç'’ -]{3,55}))?",
    re.IGNORECASE,
)


def _resolve_code_from_phrase(phrase: str | None, default_code: str) -> str:
    if not phrase:
        return default_code
    low = re.sub(r"\s+", " ", phrase.replace("’", "'").strip().lower()).rstrip(".,;")
    if low == "présent code":
        return default_code
    for name, code in CODE_NAMES.items():
        if low.startswith(name):
            return code
    return "UNKNOWN"


def _extract_article_refs(text: str, default_code: str) -> list[tuple[str, str]]:
    refs: list[tuple[str, str]] = []
    for m in ARTICLE_REF_RE.finditer(text):
        num = normalize_num(m.group(1))
        code = _resolve_code_from_phrase(m.group(2), default_code)
        refs.append((num, code))
    return refs


def _code_of_source(dossier: dict[str, Any], legiarti: str) -> str:
    for s in dossier.get("sources_officielles", []):
        if s.get("legiarti") == legiarti:
            return str(s.get("code", ""))
    return ""


def _verify_ref_matches_target(
    extrait: str,
    citant_code: str,
    target_num: str,
    target_code: str,
) -> bool:
    norm_target = normalize_num(target_num)
    refs = _extract_article_refs(extrait, citant_code)
    return any(num == norm_target and code == target_code for num, code in refs)


def verify_claim_publie_consistency(
    dossier: dict[str, Any],
    *,
    expected_reemploi: str | None = None,
    expected_abrogation: str | None = None,
) -> list[str]:
    """Vérifie que les faits du dossier ne contredisent pas silencieusement `claim_publie`."""
    claim = dossier.get("claim_publie")
    if not isinstance(claim, str) or not claim.strip():
        return []
    disclosed = dossier.get("contradiction_claim_publie")
    has_disclosure = isinstance(disclosed, str) and bool(disclosed.strip())
    errors: list[str] = []

    if expected_reemploi is not None:
        m_re = re.search(r"désigne depuis le\s+(\d{4}-\d{2}-\d{2})", claim)
        if m_re and m_re.group(1) != expected_reemploi and not has_disclosure:
            errors.append(
                f"Contradiction non déclarée avec claim_publie : réemploi publié {m_re.group(1)} "
                f"vs dossier {expected_reemploi} (remplir contradiction_claim_publie si intentionnel)."
            )
    if expected_abrogation is not None:
        m_ab = re.search(r"(?:abrogé|transféré|périmé)\s+le\s+(\d{4}-\d{2}-\d{2})", claim)
        if m_ab and m_ab.group(1) != expected_abrogation and not has_disclosure:
            errors.append(
                f"Contradiction non déclarée avec claim_publie : fin publiée {m_ab.group(1)} "
                f"vs dossier {expected_abrogation}."
            )
    return errors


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


def _in_same_versions_lineage(a: LegiArticle, b: LegiArticle) -> bool:
    if a.id == b.id:
        return True
    a_ids = {v.id for v in a.versions}
    b_ids = {v.id for v in b.versions}
    return b.id in a_ids and a.id in b_ids


def check_numero_reutilise(dossier: dict[str, Any], articles: dict[str, LegiArticle]) -> dict[str, Any]:
    errors = verify_dossier_sources_and_citations(dossier, articles)
    proj = dossier["dates_effet"]["projection"]
    cit_src = next(c for c in dossier["citations_exactes"] if c["role"] == "citant")
    orig_id = next(c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "cible_origine")
    last_id = next(
        (c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "cible_fin"),
        orig_id,
    )
    curr_id = next(c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "cible_actuelle")
    src = articles.get(cit_src["legiarti"])
    orig = articles.get(orig_id)
    last = articles.get(last_id)
    curr = articles.get(curr_id)
    details: dict[str, Any] = {}
    if not (src and orig and last and curr):
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    src_code = _code_of_source(dossier, src.id)
    target_code = _code_of_source(dossier, orig.id)
    if _code_of_source(dossier, last.id) != target_code or _code_of_source(dossier, curr.id) != target_code:
        errors.append("Incohérence de code entre cible_origine, cible_fin et cible_actuelle.")

    # 1. Relier la cible au renvoi réellement lu dans la citation verbatim du citant.
    if not _verify_ref_matches_target(cit_src["extrait"], src_code, orig.num, target_code):
        errors.append(
            f"La citation du citant ({cit_src['extrait']!r}) ne renvoie pas à {target_code} {orig.num}."
        )

    # 2. Identité de lignée entre orig, last et curr (même text_id + liens <VERSIONS> réciproques).
    if orig.text_id != last.text_id or orig.text_id != curr.text_id:
        errors.append(
            f"text_id divergents entre les cibles : orig={orig.text_id}, fin={last.text_id}, curr={curr.text_id}."
        )
    if not _in_same_versions_lineage(orig, last):
        errors.append(f"cible_fin ({last.id}) n'est pas liée réciproquement à la lignée de cible_origine ({orig.id}).")
    if orig.date_debut > last.date_debut:
        errors.append(f"cible_fin ({last.id}, {last.date_debut}) est antérieure à cible_origine ({orig.id}, {orig.date_debut}).")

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
    if normalize_num(orig.num) != normalize_num(curr.num) or normalize_num(last.num) != normalize_num(curr.num):
        errors.append(f"Numéros différents : {orig.num} / {last.num} vs {curr.num}.")

    # 3. Détecter la PREMIÈRE version réattribuée dans <VERSIONS> après la fin de la lignée d'origine.
    all_vers = {v.id: v for v in [*orig.versions, *last.versions, *curr.versions]}
    # Exclure les versions jamais entrées en vigueur et vérifier la continuité orig -> last.
    norm_num = normalize_num(last.num)
    eligible = sorted(
        (v for v in all_vers.values() if v.etat not in NEVER_IN_FORCE and (not v.num or normalize_num(v.num) == norm_num) and v.debut and v.fin),
        key=lambda v: v.debut,
    )
    if not eligible:
        errors.append("Aucune version exploitable dans <VERSIONS>.")
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    # Vérifier qu'aucune version intermédiaire entre orig et last ne contredit la clôture de last.
    orig_to_last = [v for v in eligible if orig.date_debut <= v.debut <= last.date_debut]
    for i in range(1, len(orig_to_last)):
        if orig_to_last[i - 1].fin != orig_to_last[i].debut:
            errors.append(
                f"Discontinuité dans la lignée d'origine entre {orig_to_last[i - 1].id} "
                f"({orig_to_last[i - 1].fin}) et {orig_to_last[i].id} ({orig_to_last[i].debut})."
            )
        if orig_to_last[i - 1].etat in ENDED_ETATS:
            errors.append(
                f"Version intermédiaire close avant cible_fin : {orig_to_last[i - 1].id} ({orig_to_last[i - 1].etat})."
            )

    post_versions = [v for v in eligible if v.debut >= last.date_fin]
    if not post_versions:
        errors.append(f"Aucune version postérieure à la fin de {last.id} ({last.date_fin}) dans <VERSIONS>.")
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    first_v = post_versions[0]
    if last.date_fin >= first_v.debut:
        errors.append(
            f"Absence d'interruption entre {last.id} (fin {last.date_fin}) et la première version suivante "
            f"{first_v.id} (début {first_v.debut})."
        )
    if curr.etat not in IN_FORCE_ETATS or not (curr.date_debut <= proj < curr.date_fin):
        errors.append(f"Cible actuelle {curr.id} non en vigueur au {proj}.")

    # Vérifier la continuité de la lignée réemployée de first_v jusqu'à curr.
    reused_chain = [v for v in post_versions if first_v.debut <= v.debut <= curr.date_debut]
    for i in range(1, len(reused_chain)):
        if reused_chain[i - 1].fin != reused_chain[i].debut:
            errors.append(
                f"Discontinuité dans la lignée réemployée entre {reused_chain[i - 1].id} "
                f"({reused_chain[i - 1].fin}) et {reused_chain[i].id} ({reused_chain[i].debut})."
            )

    first_reused = articles.get(first_v.id)
    if first_reused is None:
        errors.append(
            f"La première version réemployée ({first_v.id}, début {first_v.debut}) doit être chargée dans le dossier."
        )
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    # Vérifier les dates et la durée de vacance déclarées dans le dossier contre first_reused.
    gap_days = (date.fromisoformat(first_reused.date_debut) - date.fromisoformat(last.date_fin)).days
    declared_reemploi = dossier["dates_effet"].get("reemploi_numero")
    if declared_reemploi != first_reused.date_debut:
        errors.append(
            f"dates_effet.reemploi_numero ({declared_reemploi}) != première version réemployée "
            f"{first_reused.id} ({first_reused.date_debut})."
        )
    # Contrôler aussi toute mention explicite « vacance de N jours » dans faits_du_cas / resultat_obtenu.
    for text_field in [*dossier.get("faits_du_cas", []), dossier.get("resultat_obtenu", "")]:
        for m_gap in re.finditer(r"vacance de\s+([\d\s\u00a0\u202f]+)\s+jours?", text_field, re.IGNORECASE):
            val = int(re.sub(r"\s+", "", m_gap.group(1)))
            if val != gap_days:
                errors.append(
                    f"Durée de vacance incohérente dans le dossier : {val} jours déclarés vs {gap_days} jours réels "
                    f"({last.date_fin} -> {first_reused.date_debut})."
                )

    ratio_first, common_first = word_overlap_ratio(orig.content_text, first_reused.content_text)
    ratio_curr, common_curr = word_overlap_ratio(orig.content_text, curr.content_text)
    if ratio_first >= 0.4:
        errors.append(
            f"Recouvrement lexical élevé avec la première version réemployée {first_reused.id} ({ratio_first:.4f})."
        )
    if ratio_curr >= 0.4:
        errors.append(f"Recouvrement lexical élevé avec la version actuelle {curr.id} ({ratio_curr:.4f}).")

    # Vérifier les liens CITATION LEGI s'ils existent sur le numéro visé.
    matching_links = [
        l for l in src.liens if l.typelien == "CITATION" and l.num and normalize_num(l.num) == norm_num
    ]
    links_to_new = [l.id for l in matching_links if l.id == curr.id or l.id == first_reused.id]
    links_to_old = [
        l.id
        for l in matching_links
        if any(v.id == l.id and v.debut <= last.date_debut for v in all_vers.values())
    ]
    # Cohérence avec claim_publie.
    errors.extend(
        verify_claim_publie_consistency(
            dossier,
            expected_reemploi=first_reused.date_debut,
            expected_abrogation=last.date_fin,
        )
    )

    details = {
        "projection": proj,
        "premiere_version_reemployee": first_reused.id,
        "date_reemploi": first_reused.date_debut,
        "date_version_actuelle": curr.date_debut,
        "interruption_jours": gap_days,
        "recouvrement_lexical_premier_reemploi": round(ratio_first, 4),
        "mots_communs_premier_reemploi": common_first,
        "recouvrement_lexical_actuel": round(ratio_curr, 4),
        "mots_communs_actuel": common_curr,
        "liens_citation_ancien": links_to_old,
        "liens_citation_nouveau": links_to_new,
    }
    return {
        "ok": not errors,
        "conclusion": "reproduit" if not errors else "indéterminé",
        "details": details,
        "errors": errors,
    }


ROMAN_TOKEN = r"X{0,3}(?:IX|IV|V?I{1,3}|V)"
ROMAN_MARKER_RE = re.compile(rf"^({ROMAN_TOKEN})\s*[.):–—-]")
PLAUSIBLE_UNPARSED_ROMAN_RE = re.compile(rf"^({ROMAN_TOKEN})(?=\s|$|[^A-Za-zÀ-ÿ])")


def _top_level_items(paragraphs: list[str], is_roman: bool) -> tuple[list[str], list[str]]:
    """Retourne (marqueurs_reconnus, marqueurs_romains_plausibles_non_reconnus)."""
    found: list[str] = []
    unparsed: list[str] = []
    for p in paragraphs:
        s = p.strip()
        if is_roman:
            m = ROMAN_MARKER_RE.match(s)
            if m:
                found.append(m.group(1))
            else:
                pm = PLAUSIBLE_UNPARSED_ROMAN_RE.match(s)
                # Exclure les mots français courants commençant par I/V/X suivis de lettres (déjà exclus par le lookahead),
                # mais signaler tout marqueur isolé non classé comme "IV …".
                if pm and not s.startswith(("I'", "I’")):
                    unparsed.append(s[:30])
        else:
            m = re.match(r"^(\d+°)(?![\w°])", s)
            if m:
                found.append(m.group(1))
    return found, unparsed


def check_subdivision_absente(dossier: dict[str, Any], articles: dict[str, LegiArticle]) -> dict[str, Any]:
    errors = verify_dossier_sources_and_citations(dossier, articles)
    proj = dossier["dates_effet"]["projection"]
    cit_src = next(c for c in dossier["citations_exactes"] if c["role"] == "citant")
    curr_id = next(c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "cible_actuelle")
    prev_ids = [c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "cible_anterieure"]
    fut_ids = [c["legiarti"] for c in dossier["citations_exactes"] if c["role"] == "citant_futur"]
    src = articles.get(cit_src["legiarti"])
    curr = articles.get(curr_id)
    details: dict[str, Any] = {}
    if not (src and curr):
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    src_code = _code_of_source(dossier, src.id)
    target_code = _code_of_source(dossier, curr.id)
    if not _verify_ref_matches_target(cit_src["extrait"], src_code, curr.num, target_code):
        errors.append(
            f"La citation du citant ({cit_src['extrait']!r}) ne renvoie pas à {target_code} {curr.num}."
        )

    if src.etat not in IN_FORCE_ETATS or not (src.date_debut <= proj < src.date_fin):
        errors.append(f"Source {src.id} non en vigueur au {proj} ({src.etat}, {src.date_debut}..{src.date_fin}).")
    if curr.etat not in IN_FORCE_ETATS or not (curr.date_debut <= proj < curr.date_fin):
        errors.append(f"Cible {curr.id} non en vigueur au {proj}.")

    cited_sub = next(
        (
            m.group(1)
            for m in [
                re.search(r"(?<!\d)(\d+°)(?![\w°])", cit_src["extrait"])
                or re.search(
                    rf"\b(?:du|au|le|et du)\s+({ROMAN_TOKEN})\s+de l'article",
                    cit_src["extrait"],
                )
            ]
            if m
        ),
        None,
    )
    if not cited_sub:
        errors.append("Subdivision citée non extraite de la citation du citant.")
        return {"ok": False, "conclusion": "indéterminé", "details": details, "errors": errors}

    is_roman = not cited_sub.endswith("°")
    curr_items, unparsed = _top_level_items(curr.paragraphs, is_roman)
    if unparsed:
        errors.append(f"Marqueurs romains plausibles non classés dans {curr.id} : {unparsed}.")
    if cited_sub in curr_items:
        errors.append(f"La subdivision {cited_sub} est en fait présente dans {curr.id} ({curr_items}).")

    prev_items: dict[str, list[str]] = {}
    for pid in prev_ids:
        pa = articles.get(pid)
        if pa:
            if pa.text_id != curr.text_id:
                errors.append(f"text_id divergent entre cible_anterieure ({pid}) et cible_actuelle ({curr.id}).")
            items, p_unparsed = _top_level_items(pa.paragraphs, is_roman)
            prev_items[pid] = items
            if p_unparsed:
                errors.append(f"Marqueurs romains plausibles non classés dans {pid} : {p_unparsed}.")
            if cited_sub not in items:
                errors.append(
                    f"Subdivision {cited_sub} introuvable dans la version antérieure {pid} ({items})."
                )
    fut_persists: dict[str, bool] = {}
    for fid in fut_ids:
        fa = articles.get(fid)
        if fa:
            fut_persists[fid] = cited_sub in fa.content_text and normalize_num(curr.num).lstrip("LRDA") in fa.content_text

    errors.extend(verify_claim_publie_consistency(dossier))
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

    m_seuil0 = re.search(r"excède\s+([\d ]+)\s*€", art_197.content_text)
    m_t1 = re.search(
        r"([\d,]+)\s*%\s*pour la fraction supérieure à\s*([\d ]+)\s*€\s*et inférieure ou égale à\s*([\d ]+)\s*€",
        art_197.content_text,
    )
    m_dec = re.search(
        r"différence entre\s*([\d ]+)\s*€\s*et\s*([\d,]+)\s*%\s*de son montant pour les contribuables célibataires",
        art_197.content_text,
    )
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
        dec_arr = min(brut_arr, _round_eur(dec_exact))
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
        net_exact = max(Decimal("0"), brut_exact - min(brut_exact, dec_exact))
        net = _round_eur(net_exact)
        rec = Decimal("0") if net < seuil_rec else net
        return {
            "brut_exact": f"{brut_exact:.2f}",
            "net_exact": f"{net_exact:.4f}",
            "net": str(net),
            "recouvrement": str(rec),
        }

    res_a = calc_h1(Decimal("17595.49"))
    res_b = calc_h1(Decimal("17596.31"))
    h2_a = calc_h2_sans_arrondi_intermediaire(Decimal("17595.49"))
    h2_b = calc_h2_sans_arrondi_intermediaire(Decimal("17596.31"))

    net_avant_a = Decimal("18855.43")
    net_avant_b = Decimal("18856.22")
    delta_apres_ir = (net_avant_b - Decimal(res_b["recouvrement"])) - (
        net_avant_a - Decimal(res_a["recouvrement"])
    )

    if res_a["recouvrement"] != "0" or res_b["recouvrement"] != "62":
        errors.append(f"Écart de recouvrement H1 : A={res_a['recouvrement']}, B={res_b['recouvrement']}.")
    if delta_apres_ir != Decimal("-61.21"):
        errors.append(f"Écart de variation nette après IR : {delta_apres_ir} € (attendu -61.21 €).")

    errors.extend(verify_claim_publie_consistency(dossier))
    details = {
        "projection": proj,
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
    errors.extend(verify_claim_publie_consistency(dossier))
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


def _extract_ordinal_rank(extrait: str) -> int | None:
    m = re.search(
        r"\b(premier|deuxième|second|troisième|quatrième|cinquième|sixième|septième|"
        r"huitième|neuvième|dixième|onzième|douzième|treizième|quatorzième|quinzième|"
        r"\d+(?:er|e|ème))\s+alinéa\b",
        extrait,
        re.IGNORECASE,
    )
    if not m:
        return None
    token = m.group(1).lower()
    if token in FR_ORDINALS:
        return FR_ORDINALS[token]
    m_num = re.match(r"^(\d+)", token)
    return int(m_num.group(1)) if m_num else None


def check_alinea_deplace(dossier: dict[str, Any], articles: dict[str, LegiArticle]) -> dict[str, Any]:
    errors = verify_dossier_sources_and_citations(dossier, articles)
    proj = dossier["dates_effet"]["projection"]
    cit_src = next(c for c in dossier["citations_exactes"] if c["role"] == "citant")
    src = articles.get(cit_src["legiarti"])
    if not src:
        return {"ok": False, "conclusion": "indéterminé", "details": {}, "errors": errors}
    if src.etat not in IN_FORCE_ETATS or not (src.date_debut <= proj < src.date_fin):
        errors.append(f"Source {src.id} non en vigueur au {proj}.")

    chain_ids = [s["legiarti"] for s in dossier["sources_officielles"] if s.get("role") == "cible_chaine"]
    chain = [articles[cid] for cid in chain_ids if cid in articles]
    if len(chain) != len(chain_ids) or len(chain) < 2:
        errors.append(f"Chaîne de versions cible incomplète ({len(chain)}/{len(chain_ids)}).")
        return {"ok": False, "conclusion": "indéterminé", "details": {}, "errors": errors}
    chain.sort(key=lambda a: a.date_debut)

    src_code = _code_of_source(dossier, src.id)
    target_code = _code_of_source(dossier, chain[0].id)
    if not _verify_ref_matches_target(cit_src["extrait"], src_code, chain[0].num, target_code):
        errors.append(
            f"La citation du citant ({cit_src['extrait']!r}) ne renvoie pas à {target_code} {chain[0].num}."
        )
    if any(a.text_id != chain[0].text_id for a in chain):
        errors.append("text_id divergents dans la chaîne de versions cible.")

    rank_cited = _extract_ordinal_rank(cit_src["extrait"])
    if rank_cited is None:
        errors.append(f"Rang ordinal non extrait depuis la citation : {cit_src['extrait']!r}.")
        return {"ok": False, "conclusion": "indéterminé", "details": {}, "errors": errors}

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

    if not (1 <= rank_cited <= len(chain[0].paragraphs)):
        errors.append(f"Rang cité ({rank_cited}) hors bornes dans {chain[0].id} ({len(chain[0].paragraphs)} alinéas).")
        return {"ok": False, "conclusion": "indéterminé", "details": {}, "errors": errors}
    if not (1 <= rank_cited <= len(chain[-1].paragraphs)):
        errors.append(f"Rang cité ({rank_cited}) hors bornes dans {chain[-1].id} ({len(chain[-1].paragraphs)} alinéas).")
        return {"ok": False, "conclusion": "indéterminé", "details": {}, "errors": errors}

    anchor = chain[0].paragraphs[rank_cited - 1]
    ranks_per_version: list[dict[str, Any]] = []
    for v in chain:
        hits = [i + 1 for i, p in enumerate(v.paragraphs) if p == anchor]
        if len(hits) != 1:
            errors.append(f"Passage ancre non unique dans {v.id} : {hits}.")
        ranks_per_version.append({"legiarti": v.id, "debut": v.date_debut, "fin": v.date_fin, "rang": hits})
    final_hits = ranks_per_version[-1]["rang"]
    if final_hits == [rank_cited]:
        errors.append(f"Le passage ancre (rang {rank_cited}) est resté au même rang.")
    current_at_cited = chain[-1].paragraphs[rank_cited - 1]
    if current_at_cited == anchor:
        errors.append("Le texte actuel au rang cité est identique au passage ancre.")

    errors.extend(verify_claim_publie_consistency(dossier))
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
