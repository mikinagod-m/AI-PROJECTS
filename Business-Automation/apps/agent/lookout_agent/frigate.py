from __future__ import annotations

from pathlib import Path

import httpx


def _yaml_quoted(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def render_frigate_cameras(cameras: list[dict]) -> str:
    lines = ["cameras:"]
    for camera in cameras:
        name = camera["frigateName"]
        rtsp = camera["rtspUrl"]
        lines.extend(
            [
                f"  {name}:",
                "    ffmpeg:",
                "      inputs:",
                f"        - path: {_yaml_quoted(rtsp)}",
                "          roles:",
                "            - detect",
                "            - record",
            ]
        )
    return "\n".join(lines) + "\n"


def _is_top_level_cameras(line: str) -> bool:
    stripped = line.split("#", 1)[0].rstrip()
    return stripped == "cameras:" or stripped.startswith("cameras:")


def _is_nested_or_blank(line: str) -> bool:
    if line.strip() == "":
        return True
    return line[:1] in " \t"


def merge_cameras_into_config(existing: str, cameras: list[dict]) -> str:
    cameras_block = render_frigate_cameras(cameras).rstrip("\n")
    if not existing.strip():
        return cameras_block + "\n"
    lines = existing.splitlines()
    out: list[str] = []
    replaced = False
    i = 0
    while i < len(lines):
        if not replaced and _is_top_level_cameras(lines[i]):
            out.append(cameras_block)
            replaced = True
            i += 1
            while i < len(lines) and _is_nested_or_blank(lines[i]):
                nxt = i + 1
                while nxt < len(lines) and lines[nxt].strip() == "":
                    nxt += 1
                if lines[i].strip() == "" and (
                    nxt >= len(lines) or not _is_nested_or_blank(lines[nxt])
                ):
                    break
                i += 1
            continue
        out.append(lines[i])
        i += 1
    if not replaced:
        if out and out[-1].strip():
            out.append("")
        out.append(cameras_block)
    return "\n".join(out) + "\n"


def apply_frigate_config(
    path: str,
    cameras: list[dict],
    frigate_base_url: str = "http://127.0.0.1:5000",
) -> None:
    config_path = Path(path)
    existing = config_path.read_text(encoding="utf-8") if config_path.exists() else ""
    config_path.write_text(merge_cameras_into_config(existing, cameras), encoding="utf-8")
    reload_url = f"{frigate_base_url.rstrip('/')}/api/reload"
    try:
        httpx.post(reload_url, timeout=2.0)
    except httpx.HTTPError:
        return
