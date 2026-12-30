"""HTTPS requests that don't wait long for a dead address, and that know the newer certificate authorities. Importing this makes
urllib's urlopen use it.

A site can have several addresses (IPv6 and IPv4). Python gives the first one the whole timeout before it tries the next. Some
networks make up an IPv6 address (64:ff9b::...) for sites that have none, and on the owner's it never answered (2026-12-25): the
live map stayed almost empty and the Molecool sign-in showed nothing for a minute.

Certificates are checked against this computer's own list of authorities plus certifi's (Mozilla's list). macOS's list for command-line
programs lacks some newer ones: when Molecool's camera server got a new certificate (Dec 2026), every camera went dark.
"""
import http.client
import socket
import ssl
import time
import urllib.request

import certifi

CONNECT_S = 2                                                          # seconds an address gets to answer before the next one is tried
last_good = {}                                                         # host -> its address that answered last
TRUST = ssl.create_default_context()
TRUST.load_verify_locations(certifi.where())


def connect(address, timeout=None, source_address=None, **_):
    """socket.create_connection, but each address gets CONNECT_S and the one that answered last goes first. Only if none answers
    do they all get longer (a slow connection)."""
    host, port = address
    found = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    found.sort(key=lambda a: a[4][0] != last_good.get(host))           # stable: the others keep their order
    limit = timeout if isinstance(timeout, (int, float)) else 60
    until = time.time() + limit                                        # all tries together stay within the request's own limit
    error = OSError("no address found")
    for wait in (CONNECT_S, 10):
        for family, kind, proto, _name, at in found:
            left = until - time.time()
            if left <= 0:
                raise error
            sock = None
            try:
                sock = socket.socket(family, kind, proto)
                sock.settimeout(min(wait, left))
                if source_address:
                    sock.bind(source_address)
                sock.connect(at)
                sock.settimeout(limit)
                last_good[host] = at[0]
                return sock
            except OSError as e:
                error = e
                if sock:
                    sock.close()
    raise error


class Connection(http.client.HTTPSConnection):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self._create_connection = connect


class Handler(urllib.request.HTTPSHandler):
    def https_open(self, req):
        return self.do_open(Connection, req, context=TRUST)


def opener(*handlers):
    """urllib.request.build_opener with the above."""
    return urllib.request.build_opener(Handler, *handlers)


urllib.request.install_opener(opener())
