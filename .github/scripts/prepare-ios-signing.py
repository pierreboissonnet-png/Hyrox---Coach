#!/usr/bin/env python3
"""Configure CI-only Manual signing, synced versions, and ExportOptions.plist
for the Hyrox Coach iOS + watchOS Xcode project without mutating git history."""

from __future__ import annotations

import argparse
import datetime as dt
import os
import plistlib
import re
import shutil
import subprocess
import sys
from pathlib import Path

APP_GROUP = "group.fr.boissonnet.hyroxcoach"


def parse_mobileprovision(path: Path) -> dict:
    raw = path.read_bytes()
    if not raw:
        raise ValueError(
            f"Le profil {path.name} est vide (0 octet). "
            "Vérifiez que le secret BASE64 correspondant n'est pas vide ou mal encodé."
        )

    # Les fichiers .mobileprovision embarquent directement un plist XML dans une enveloppe CMS/DER.
    # L'extraction directe évite les erreurs de `security cms -D` liées au trousseau temporaire sur macOS 26.
    start = raw.find(b"<?xml")
    end = raw.find(b"</plist>")
    if start != -1 and end != -1 and end > start:
        return plistlib.loads(raw[start : end + len(b"</plist>")])

    # Fallback via `security cms -D` avec affichage de stderr en cas d'échec
    proc = subprocess.run(
        ["security", "cms", "-D", "-i", str(path)],
        capture_output=True,
    )
    if proc.returncode == 0 and proc.stdout:
        return plistlib.loads(proc.stdout)

    stderr = proc.stderr.decode("utf-8", errors="replace").strip()
    raise ValueError(
        f"Impossible de lire le profil {path.name} ({len(raw)} octets) : "
        f"aucun plist XML trouvé et `security cms -D` a échoué ({stderr or f'code {proc.returncode}'}). "
        "Vérifiez que le secret GitHub contient bien le fichier .mobileprovision encodé en base64."
    )


def validate_profile(profile: dict, expected_bundle_id: str, label: str) -> tuple[str, str, str]:
    uuid = profile.get("UUID")
    name = profile.get("Name", "")
    teams = profile.get("TeamIdentifier") or []
    entitlements = profile.get("Entitlements") or {}
    app_id = entitlements.get("application-identifier", "")
    expiration = profile.get("ExpirationDate")

    if not uuid or not teams:
        raise ValueError(f"Profil {label} invalide : UUID ou TeamIdentifier manquant.")

    team_id = teams[0]
    expected_app_id = f"{team_id}.{expected_bundle_id}"
    if app_id != expected_app_id:
        raise ValueError(
            f"Profil {label} (« {name} ») ne correspond pas au Bundle ID attendu.\n"
            f"  Attendu : {expected_app_id}\n"
            f"  Trouvé  : {app_id}\n"
            "Vérifiez que les secrets *_PROVISION_PROFILE_BASE64 ne sont pas inversés "
            "(iPhone, montre, widget iPhone, widget montre)."
        )

    if isinstance(expiration, dt.datetime):
        exp_utc = (
            expiration.replace(tzinfo=dt.timezone.utc)
            if expiration.tzinfo is None
            else expiration.astimezone(dt.timezone.utc)
        )
        if exp_utc <= dt.datetime.now(dt.timezone.utc):
            raise ValueError(
                f"Profil {label} (« {name} ») expiré le {exp_utc.isoformat()}. "
                "Régénérez-le dans Apple Developer Portal et mettez à jour le secret GitHub."
            )

    groups = entitlements.get("com.apple.security.application-groups") or []
    if APP_GROUP not in groups:
        raise ValueError(
            f"Profil {label} (« {name} ») sans l'App Group {APP_GROUP}.\n"
            "Dans Apple Developer › Identifiers, cochez « App Groups » sur ce Bundle ID et choisissez le groupe, "
            "puis Profiles › ce profil › Edit › Save › Download, et mettez à jour le secret GitHub."
        )

    return uuid, name, team_id


def install_profile(src: Path, uuid: str) -> None:
    targets = [
        Path.home() / "Library" / "MobileDevice" / "Provisioning Profiles",
        Path.home() / "Library" / "Developer" / "Xcode" / "UserData" / "Provisioning Profiles",
    ]
    for directory in targets:
        directory.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, directory / f"{uuid}.mobileprovision")


def upsert_build_setting(settings_body: str, key: str, value: str) -> str:
    formatted = f'"{value}"' if any(ch in value for ch in (" ", "-", ".", "/")) else value
    pattern = re.compile(rf"^(\s*){re.escape(key)}\s*=\s*[^;]+;", re.MULTILINE)
    if pattern.search(settings_body):
        return pattern.sub(rf"\g<1>{key} = {formatted};", settings_body, count=1)

    indent_match = re.search(r"^([ \t]+)[A-Z_]+ =", settings_body, re.MULTILINE)
    indent = indent_match.group(1) if indent_match else "\t\t\t\t"
    return f"{settings_body.rstrip()}\n{indent}{key} = {formatted};\n"


def remove_build_setting(settings_body: str, key: str) -> str:
    pattern = re.compile(rf"^[ \t]*{re.escape(key)}\s*=\s*[^;]+;\n?", re.MULTILINE)
    return pattern.sub("", settings_body)


def patch_pbxproj(
    pbxproj_text: str,
    bundle_profiles: dict[str, str],
    team_id: str,
    build_number: str,
    marketing_version: str | None,
) -> tuple[str, str]:
    # Switch ProvisioningStyle from Automatic to Manual in TargetAttributes (CI checkout only)
    text = re.sub(
        r"ProvisioningStyle\s*=\s*Automatic;",
        "ProvisioningStyle = Manual;",
        pbxproj_text,
    )

    # Ensure every XCBuildConfiguration block with name = Release is updated cleanly
    block_pattern = re.compile(
        r"(\b[0-9A-F]{24}\s*/\*\s*Release\s*\*/\s*=\s*\{\s*"
        r"isa\s*=\s*XCBuildConfiguration;.*?"
        r"buildSettings\s*=\s*\{)(.*?)(\n\t\t\t\};\s*name\s*=\s*Release;\s*\};)",
        re.DOTALL,
    )

    patched_bundles: set[str] = set()
    resolved_marketing_version = marketing_version or ""

    def replace_block(match: re.Match[str]) -> str:
        nonlocal resolved_marketing_version
        prefix, body, suffix = match.group(1), match.group(2), match.group(3)

        bundle_match = re.search(
            r'PRODUCT_BUNDLE_IDENTIFIER\s*=\s*"?([^";]+)"?\s*;',
            body,
        )
        if not bundle_match:
            # Project-level Release configuration: remove legacy iPhone Developer identity
            body = remove_build_setting(body, "CODE_SIGN_IDENTITY")
            return f"{prefix}{body}{suffix}"

        bundle_id = bundle_match.group(1).strip()
        if bundle_id not in bundle_profiles:
            return match.group(0)

        profile_uuid = bundle_profiles[bundle_id]
        patched_bundles.add(bundle_id)

        if not resolved_marketing_version:
            mv_match = re.search(r'MARKETING_VERSION\s*=\s*"?([^";]+)"?\s*;', body)
            if mv_match:
                resolved_marketing_version = mv_match.group(1).strip()

        body = upsert_build_setting(body, "CODE_SIGN_STYLE", "Manual")
        body = upsert_build_setting(body, "CODE_SIGN_IDENTITY", "Apple Distribution")
        body = upsert_build_setting(body, "PROVISIONING_PROFILE_SPECIFIER", profile_uuid)
        body = upsert_build_setting(body, "DEVELOPMENT_TEAM", team_id)
        body = upsert_build_setting(body, "CURRENT_PROJECT_VERSION", build_number)
        if marketing_version:
            body = upsert_build_setting(body, "MARKETING_VERSION", marketing_version)

        return f"{prefix}{body}{suffix}"

    updated = block_pattern.sub(replace_block, text)

    missing = set(bundle_profiles.keys()) - patched_bundles
    if missing:
        raise RuntimeError(
            f"Configurations Release introuvables dans project.pbxproj pour : {sorted(missing)}"
        )

    return updated, resolved_marketing_version or "1.0"


def write_export_options(
    out_path: Path,
    team_id: str,
    bundle_profiles: dict[str, str],
) -> None:
    payload = {
        "method": "app-store-connect",
        "destination": "upload",
        "signingStyle": "manual",
        "signingCertificate": "Apple Distribution",
        "teamID": team_id,
        "uploadSymbols": True,
        "stripSwiftSymbols": True,
        "manageAppVersionAndBuildNumber": False,
        "provisioningProfiles": bundle_profiles,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("wb") as handle:
        plistlib.dump(payload, handle)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--pbxproj", type=Path, required=True)
    parser.add_argument("--ios-profile", type=Path, required=True)
    parser.add_argument("--watch-profile", type=Path, required=True)
    parser.add_argument("--widget-profile", type=Path, required=True)
    parser.add_argument("--watch-widget-profile", type=Path, required=True)
    parser.add_argument("--export-options", type=Path, required=True)
    parser.add_argument("--build-number", required=True)
    parser.add_argument("--marketing-version", default="")
    parser.add_argument("--ios-bundle-id", default="fr.boissonnet.hyroxcoach")
    parser.add_argument("--watch-bundle-id", default="fr.boissonnet.hyroxcoach.watchkitapp")
    parser.add_argument("--widget-bundle-id", default="fr.boissonnet.hyroxcoach.widget")
    parser.add_argument("--watch-widget-bundle-id", default="fr.boissonnet.hyroxcoach.watchkitapp.widget")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    build_number = args.build_number.strip()
    if not build_number.isdigit() or int(build_number) <= 0:
        raise ValueError(f"build_number invalide (entier positif attendu) : {build_number!r}")

    marketing_version = args.marketing_version.strip() or None
    if marketing_version and not re.fullmatch(r"\d+(\.\d+){0,2}", marketing_version):
        raise ValueError(
            f"marketing_version invalide (format attendu ex. 1.0 ou 1.2.3) : {marketing_version!r}"
        )

    targets = [
        ("iOS", args.ios_profile, args.ios_bundle_id),
        ("watchOS", args.watch_profile, args.watch_bundle_id),
        ("widget iPhone", args.widget_profile, args.widget_bundle_id),
        ("widget montre", args.watch_widget_profile, args.watch_widget_bundle_id),
    ]
    bundle_profiles: dict[str, str] = {}
    names: list[str] = []
    team_id = ""
    for label, path, bundle in targets:
        uuid, name, team = validate_profile(parse_mobileprovision(path), bundle, label)
        if team_id and team != team_id:
            raise ValueError(f"Team ID différent entre les profils ({team_id} / {team} pour {label}).")
        team_id = team
        bundle_profiles[bundle] = uuid
        names.append(f"Profil {label:<14}: {name} ({uuid})")
        if not args.dry_run:
            install_profile(path, uuid)

    original = args.pbxproj.read_text(encoding="utf-8")
    updated, resolved_mv = patch_pbxproj(
        original,
        bundle_profiles=bundle_profiles,
        team_id=team_id,
        build_number=build_number,
        marketing_version=marketing_version,
    )
    if not args.dry_run:
        args.pbxproj.write_text(updated, encoding="utf-8")

    write_export_options(args.export_options, team_id=team_id, bundle_profiles=bundle_profiles)

    print(f"Team ID          : {team_id}")
    print(f"Version          : {resolved_mv} (build {build_number})")
    for line in names:
        print(line)
    print(f"ExportOptions    : {args.export_options}")

    github_output = os.environ.get("GITHUB_OUTPUT")
    if github_output:
        with open(github_output, "a", encoding="utf-8") as out:
            out.write(f"marketing_version={resolved_mv}\n")
            out.write(f"build_number={build_number}\n")
            out.write(f"team_id={team_id}\n")

    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"::error::{exc}", file=sys.stderr)
        raise SystemExit(1)
