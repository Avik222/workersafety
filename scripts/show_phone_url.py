import socket


def get_lan_ipv4_addresses() -> list[str]:
    ips: list[str] = []
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            addr = str(info[4][0])
            if not addr.startswith("127.") and addr not in ips:
                ips.append(addr)
    except OSError:
        pass
    if not ips:
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
                s.connect(("8.8.8.8", 80))
                addr = s.getsockname()[0]
                if not addr.startswith("127."):
                    ips.append(addr)
        except OSError:
            pass
    return ips


def main() -> None:
    ips = get_lan_ipv4_addresses()
    print("Worker Phone App URLs (start API with `make api-demo` and UI with `cd frontend && npm run dev:phone`):")
    if not ips:
        print("  No non-loopback IPv4 address found. Try https://localhost:5173/worker.html")
    else:
        for ip in ips:
            print(f"  https://{ip}:5173/worker.html")
    print("\nWindows Firewall (run in elevated PowerShell if phone cannot connect):")
    print('  netsh advfirewall firewall add rule name="WorkerSafety Vite 5173" dir=in action=allow protocol=TCP localport=5173 profile=private')
    print("\nTip: If campus/corporate Wi-Fi has AP isolation, use a phone hotspot and connect your laptop to it.")


if __name__ == "__main__":
    main()
