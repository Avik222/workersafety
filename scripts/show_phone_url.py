import re
import subprocess
import sys

from backend.common.config import load_config


def _parse_windows_ipconfig(virtual_keywords: list[str]) -> list[dict[str, str]]:
    try:
        out = subprocess.check_output(
            ["ipconfig"], text=True, encoding="utf-8", errors="replace"
        )
    except (OSError, subprocess.SubprocessError):
        return []

    adapters: list[dict[str, str]] = []
    current_name = ""
    for raw_line in out.splitlines():
        line = raw_line.rstrip()
        if line and not line.startswith(" ") and line.endswith(":"):
            current_name = line[:-1].strip()
            continue
        if "IPv4 Address" in line or "IPv4-Adresse" in line:
            match = re.search(r"(\d+\.\d+\.\d+\.\d+)", line)
            if not match or not current_name:
                continue
            ip = match.group(1)
            if ip.startswith(("127.", "169.254.")):
                continue
            lower_name = current_name.lower()
            if any(kw.lower() in lower_name for kw in virtual_keywords):
                continue
            adapters.append({"name": current_name, "ip": ip})
    return adapters


def get_usable_lan_adapters(
    virtual_keywords: list[str] | None = None,
    port: int | None = None,
) -> list[dict[str, str]]:
    cfg = load_config()
    keywords = (
        virtual_keywords
        if virtual_keywords is not None
        else list(cfg.get("mobile", {}).get("virtual_adapter_keywords", []))
    )
    resolved_port = port if port is not None else int(cfg["api"]["port"])

    adapters = _parse_windows_ipconfig(keywords) if sys.platform == "win32" else []
    result: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in adapters:
        ip = item["ip"]
        if ip in seen:
            continue
        seen.add(ip)
        result.append(
            {
                "name": item["name"],
                "ip": ip,
                "url": f"http://{ip}:{resolved_port}/worker.html",
            }
        )
    return result


def get_lan_ipv4_addresses() -> list[str]:
    return [a["ip"] for a in get_usable_lan_adapters()]


def main() -> None:
    cfg = load_config()
    port = int(cfg["api"]["port"])
    adapters = get_usable_lan_adapters(port=port)
    print(f"Worker Phone App LAN URLs (port {port}):")
    if not adapters:
        print(f"  No usable LAN IPv4 adapter found. Try http://localhost:{port}/worker.html")
    else:
        for adapter in adapters:
            print(f"  [{adapter['name']}] {adapter['url']}")
    print("\nWindows Firewall (run in elevated PowerShell if phone cannot connect):")
    print(
        f'  netsh advfirewall firewall add rule name="WorkerSafety {port}" dir=in action=allow protocol=TCP localport={port} profile=any'
    )


if __name__ == "__main__":
    main()
