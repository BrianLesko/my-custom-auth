#!/usr/bin/env python3

# Brian Lesko
# 1/20/2025
# Python API that decodes a JWT token from a cookie.
# If the JWT is valid, it grants access.
# The JWT is decoded using a secret key and HS256 algorithm. Keys also have an expiration time.

import http.server
import socketserver
from http import cookies
import jwt
import os

# --- Debug: Write JWT_SECRET to a temp file ---
try:
    with open("/tmp/verify_py_secret.txt", "w") as f:
        secret_val = os.environ.get('JWT_SECRET')
        f.write(f"JWT_SECRET_IN_VERIFY_PY: {secret_val}\n")
except Exception as e:
    with open("/tmp/verify_py_secret_error.txt", "w") as f:
        f.write(f"Error writing secret debug file: {str(e)}\n")
# --- End Debug ---

COOKIE_NAME = "bjl_jwt"
SECRET = os.environ.get('JWT_SECRET')
print(f"SECRET: {SECRET}")

class MyHandler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if not SECRET:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(b"Internal Server Error - JWT_SECRET not set.\n")
            return

        raw_cookie = self.headers.get("Cookie", "")
        print(f"Raw Cookie: {raw_cookie}")
        if not raw_cookie or COOKIE_NAME not in raw_cookie:
            self.send_response(401)
            self.end_headers()
            self.wfile.write(b"Unauthorized - Missing authentication token.\n")
            return

        parsed_cookies = cookies.SimpleCookie()
        parsed_cookies.load(raw_cookie)
        token = parsed_cookies.get(COOKIE_NAME).value

        try:
            print(f"Secret: {SECRET}")
            decoded = jwt.decode(token, SECRET, algorithms=["HS256"])
        except jwt.ExpiredSignatureError:
            self.send_response(401)
            self.end_headers()
            self.wfile.write(b"Unauthorized - Token expired.\n")
            return
        except jwt.InvalidTokenError:
            self.send_response(401)
            self.end_headers()
            self.wfile.write(b"Unauthorized - Invalid token.\n")
            return
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(f"Internal Server Error - {str(e)}.\n".encode('utf-8'))
            return

        if isinstance(decoded, dict):
            email = decoded.get("email")
            print(f"Email from token: {email}")
            
            # If token is valid, grant access
            self.send_response(200)
            if email:
                self.send_header("X-User-Email", email)
                self.send_header("Access-Control-Expose-Headers", "X-User-Email")
            self.end_headers()
            self.wfile.write(b"OK - Authenticated\n")
            return
        else:
            # Should not happen if decode was successful and returned a dict
            self.send_response(500)
            self.end_headers()
            self.wfile.write(b"Internal Server Error - Token decoding issue.\n")
            return

def run_server(port=3024):
    print(f"Attempting to start authentication verification server on port {port}...")
    with socketserver.TCPServer(("", port), MyHandler) as httpd:
        print(f"Authentication verification server listening on port {port}...")
        print("Grants access if a valid JWT is present, no path checking.")
        httpd.serve_forever()

if __name__ == "__main__":
    import os
    port = int(os.environ.get('PORT', 3024))
    run_server(port)