"""Stands in front of a PostgreSQL server and changes the version it reports.

The production database says "18.6.0", not "18.6", and PostgreSQL's own tools
then take it for a server far newer than themselves. No official server does
that, so the test of the weekly copy (UEP-98) gets one from here:

    python tests/pg_version_proxy.py LISTEN_PORT SERVER_PORT 18.6.0

Connections without TLS only; for tests.
"""
import socket
import struct
import sys
import threading

NO_ENCRYPTION = (80877103, 80877104)  # the two "may we encrypt?" requests


def _read(sock: socket.socket, size: int) -> bytes:
    data = b""
    while len(data) < size:
        piece = sock.recv(size - len(data))
        if not piece:
            raise EOFError
        data += piece
    return data


def _copy(source: socket.socket, target: socket.socket) -> None:
    try:
        while piece := source.recv(65536):
            target.sendall(piece)
    except OSError:
        pass
    finally:
        _close(source, target)


def _close(*sockets: socket.socket) -> None:
    for sock in sockets:
        try:
            sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass


def _serve(client: socket.socket, port: int, version: str) -> None:
    server = socket.create_connection(("127.0.0.1", port))
    try:
        while True:
            head = _read(client, 4)
            body = _read(client, struct.unpack("!I", head)[0] - 4)
            if len(body) == 4 and struct.unpack("!I", body)[0] in NO_ENCRYPTION:
                client.sendall(b"N")
                continue
            server.sendall(head + body)
            break
        threading.Thread(target=_copy, args=(client, server), daemon=True).start()
        # The server's messages, one by one, until it has said its version.
        while True:
            kind = _read(server, 1)
            head = _read(server, 4)
            body = _read(server, struct.unpack("!I", head)[0] - 4)
            if kind == b"S" and body.startswith(b"server_version\0"):
                body = b"server_version\0" + version.encode() + b"\0"
                client.sendall(kind + struct.pack("!I", len(body) + 4) + body)
                break
            client.sendall(kind + head + body)
        _copy(server, client)
    except (EOFError, OSError):
        _close(client, server)


def main() -> None:
    listen, port, version = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
    with socket.create_server(("127.0.0.1", listen)) as listener:
        while True:
            client, _ = listener.accept()
            threading.Thread(target=_serve, args=(client, port, version), daemon=True).start()


if __name__ == "__main__":
    main()
