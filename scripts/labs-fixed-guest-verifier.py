"""Private connected-socket verification client; no listener or network secret."""
import json
import re
import socket
import time

UUID=re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")

class BrokerVerifier:
    def __init__(self,connection,session,deadline):
        if not isinstance(connection,socket.socket) or connection.family!=socket.AF_UNIX or connection.type!=socket.SOCK_STREAM:
            raise ValueError("Private connected Unix stream required")
        connection.getpeername()
        if not isinstance(session,str) or not UUID.fullmatch(session) or not time.monotonic()<deadline<=time.monotonic()+45:
            raise ValueError("Invalid private verifier binding")
        self._socket=connection
        self._session=session
        self._deadline=deadline
        self._sequence=0
        self._closed=False

    def close(self):
        if not self._closed:
            self._closed=True
            self._socket.close()

    def __call__(self,session,grant,jwt):
        if self._closed or session!=self._session or self._sequence>=64 or time.monotonic()>=self._deadline:
            return False
        if not isinstance(grant,str) or not re.fullmatch(r"rx_[a-f0-9]{64}",grant) or not isinstance(jwt,str) or not 64<=len(jwt)<=8192 or not re.fullmatch(r"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+",jwt):
            return False
        self._sequence+=1
        sequence=self._sequence
        end=min(self._deadline,time.monotonic()+4)
        def remaining():
            value=end-time.monotonic()
            if value<=0:
                raise TimeoutError("Private verification deadline")
            return value
        try:
            frame=json.dumps([sequence,session,grant,jwt],separators=(",",":")).encode("ascii")+b"\n"
            if len(frame)>9000:
                raise ValueError("Private verification frame too large")
            self._socket.settimeout(remaining())
            self._socket.sendall(frame)
            data=bytearray()
            while b"\n" not in data:
                self._socket.settimeout(remaining())
                chunk=self._socket.recv(129-len(data))
                if not chunk:
                    raise ValueError("Private verifier disconnected")
                data.extend(chunk)
                if len(data)>128:
                    raise ValueError("Private verification response too large")
            if data.count(b"\n")!=1 or not data.endswith(b"\n"):
                raise ValueError("Unexpected private verification frame")
            result=json.loads(data)
            if (type(result) is not list or len(result)!=2 or type(result[0]) is not int
                or result[0]!=sequence or type(result[1]) is not bool):
                raise ValueError("Private verification response mismatch")
            remaining()
            return result[1]
        except (OSError,ValueError,UnicodeError,TimeoutError):
            self.close()
            return False
