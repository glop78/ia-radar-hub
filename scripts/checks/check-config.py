#!/usr/bin/env python3
"""Vérifie la cohérence réelle des workflows, de wrangler.jsonc et de .env.example.

Contrôles :
  1. syntaxe YAML des workflows (PyYAML) ;
  2. tags d'actions officiels autorisés (aucun SHA non vérifié) ;
  3. permissions minimales (contents: read au global, contents: write uniquement sur le job de commit) ;
  4. noms de secrets cohérents entre workflows, wrangler.jsonc et .env.example ;
  5. aucun secret en clair dans wrangler.jsonc.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS = sorted((ROOT / ".github" / "workflows").glob("*.yml"))
ALLOWED_ACTIONS = {
    "actions/checkout@v7",
    "actions/setup-node@v7",
    "actions/cache@v6",
    "actions/configure-pages@v6",
    "actions/upload-pages-artifact@v5",
    "actions/deploy-pages@v5",
    "actions/upload-artifact@v7",
    "actions/download-artifact@v8",
    "pnpm/action-setup@v6",
}
SECRET_PATTERN = re.compile(r"\$\{\{\s*secrets\.([A-Za-z0-9_]+)\s*\}\}")
VAR_PATTERN = re.compile(r"\$\{\{\s*vars\.([A-Za-z0-9_]+)\s*\}\}")

errors: list[str] = []
checks: list[str] = []


def ok(msg: str) -> None:
    checks.append(msg)


def fail(msg: str) -> None:
    errors.append(msg)


def load_env_example() -> set[str]:
    keys = set()
    for line in (ROOT / ".env.example").read_text(encoding="utf8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        keys.add(line.split("=", 1)[0].strip())
    return keys


def strip_jsonc(text: str) -> str:
    """Retire les commentaires // et /* */ sans toucher aux chaînes (URLs, etc.)."""
    out = []
    i = 0
    in_str = False
    while i < len(text):
        ch = text[i]
        nxt = text[i + 1] if i + 1 < len(text) else ""
        if in_str:
            out.append(ch)
            if ch == "\\" and i + 1 < len(text):
                out.append(nxt)
                i += 2
                continue
            if ch == '"':
                in_str = False
            i += 1
            continue
        if ch == '"':
            in_str = True
            out.append(ch)
            i += 1
            continue
        if ch == "/" and nxt == "/":
            while i < len(text) and text[i] != "\n":
                i += 1
            continue
        if ch == "/" and nxt == "*":
            i += 2
            while i + 1 < len(text) and not (text[i] == "*" and text[i + 1] == "/"):
                i += 1
            i += 2
            continue
        out.append(ch)
        i += 1
    cleaned = "".join(out)
    return re.sub(r",(\s*[}\]])", r"\1", cleaned)


def main() -> int:
    env_keys = load_env_example()
    used_secrets: set[str] = set()
    used_vars: set[str] = set()

    if len(WORKFLOWS) != 4:
        fail(f"4 workflows attendus, trouvés : {len(WORKFLOWS)}")

    for wf in WORKFLOWS:
        raw = wf.read_text(encoding="utf8")
        try:
            doc = yaml.safe_load(raw)
        except yaml.YAMLError as exc:
            fail(f"{wf.name}: YAML invalide — {exc}")
            continue
        if not isinstance(doc, dict) or "jobs" not in doc:
            fail(f"{wf.name}: structure invalide (jobs manquant)")
            continue
        ok(f"{wf.name}: YAML valide ({len(doc['jobs'])} job(s))")

        # permissions globales
        perms = doc.get("permissions")
        if not isinstance(perms, dict) or perms.get("contents") != "read":
            fail(f"{wf.name}: permissions globales attendues 'contents: read' (trouvé {perms!r})")

        for job_name, job in doc["jobs"].items():
            job_perms = job.get("permissions")
            if isinstance(job_perms, dict) and job_perms.get("contents") == "write":
                if job_name != "commit-snapshot":
                    fail(f"{wf.name}#{job_name}: contents: write interdit hors job commit-snapshot")
                else:
                    ok(f"{wf.name}#{job_name}: contents: write autorisé (commit snapshot conditionnel)")
            for step in job.get("steps", []):
                uses = step.get("uses")
                if not uses:
                    continue
                if uses not in ALLOWED_ACTIONS:
                    fail(f"{wf.name}: action non autorisée '{uses}' (tags officiels vérifiés uniquement)")
        ok(f"{wf.name}: actions conformes")

        used_secrets |= set(SECRET_PATTERN.findall(raw))
        used_vars |= set(VAR_PATTERN.findall(raw))

        # pnpm install sans scripts de cycle de vie
        if "pnpm install" in raw and "--ignore-scripts" not in raw:
            fail(f"{wf.name}: pnpm install doit inclure --ignore-scripts")
        if "pnpm install" in raw and "--frozen-lockfile" not in raw:
            fail(f"{wf.name}: pnpm install doit inclure --frozen-lockfile")

    # wrangler.jsonc
    wrangler_path = ROOT / "cloudflare" / "wrangler.jsonc"
    try:
        wrangler = json.loads(strip_jsonc(wrangler_path.read_text(encoding="utf8")))
    except json.JSONDecodeError as exc:
        fail(f"wrangler.jsonc: JSONC invalide — {exc}")
        wrangler = {}

    if wrangler:
        bindings = set()
        bindings.add("DB") if wrangler.get("d1_databases") else fail("wrangler.jsonc: binding D1 manquant")
        if wrangler.get("assets", {}).get("binding") == "ASSETS":
            bindings.add("ASSETS")
        else:
            fail("wrangler.jsonc: binding ASSETS manquant")
        if wrangler.get("r2_buckets"):
            fail("wrangler.jsonc: R2 doit rester optionnel (bloc commenté, carte bancaire requise)")
        else:
            ok("wrangler.jsonc: R2 non requis (optionnel, conforme 0 € sans CB)")
        crons = wrangler.get("triggers", {}).get("crons", [])
        if not crons:
            fail("wrangler.jsonc: cron manquant")
        else:
            ok(f"wrangler.jsonc: cron {crons}")
        vars_ = set(wrangler.get("vars", {}).keys())
        known_vars = {"ALLOWED_ORIGINS", "RADAR_VERSION", "IMG_ALLOWED_HOSTS", "ACCESS_TEAM_DOMAIN", "ADMIN_AUD", "GITHUB_REPO"}
        unknown = vars_ - known_vars
        if unknown:
            fail(f"wrangler.jsonc: vars inconnues {sorted(unknown)}")
        if not vars_.issubset(env_keys):
            fail(f"wrangler.jsonc: vars absentes de .env.example : {sorted(vars_ - env_keys)}")
        # secrets attendus côté worker
        worker_secrets = {"RADAR_INGEST_TOKEN", "GITHUB_DISPATCH_TOKEN", "CF_ACCOUNT_ID", "CF_API_TOKEN"}
        if not worker_secrets.issubset(env_keys):
            fail(f".env.example: secrets worker manquants {sorted(worker_secrets - env_keys)}")
        ok(f"wrangler.jsonc: bindings {sorted(bindings)} + {len(vars_)} vars cohérents")

        text = wrangler_path.read_text(encoding="utf8")
        if re.search(r"(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,})", text):
            fail("wrangler.jsonc: secret en clair détecté")

    # cohérence secrets workflows <-> .env.example
    missing = sorted(used_secrets - env_keys)
    if missing:
        fail(f"Secrets utilisés dans les workflows absents de .env.example : {missing}")
    else:
        ok(f"Secrets workflows ({len(used_secrets)}) tous documentés dans .env.example")
    missing_vars = sorted(used_vars - env_keys)
    if missing_vars:
        fail(f"Variables (vars.*) absentes de .env.example : {missing_vars}")
    else:
        ok(f"Variables workflows ({len(used_vars)}) documentées")

    # .env.example ne doit contenir aucune valeur de secret
    for line in (ROOT / ".env.example").read_text(encoding="utf8").splitlines():
        s = line.strip()
        if s and not s.startswith("#") and "=" in s:
            k, v = s.split("=", 1)
            if re.search(r"(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,})", v):
                fail(f".env.example: valeur de secret en clair pour {k}")

    print("\n".join(f"  OK   {c}" for c in checks))
    if errors:
        print("\n".join(f"  FAIL {e}" for e in errors))
        print(f"\n{len(errors)} erreur(s).")
        return 1
    print(f"\n{len(checks)} contrôles OK, 0 erreur.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
