const http = require("http");
const jwt = require("jsonwebtoken");
const url = require("url"); // Required to parse URL query parameters

// Environment variables should be loaded from a .env file or similar in a real setup
const PORT = process.env.PORT || 3005; // New port for this service
const JWT_SECRET = process.env.JWT_SECRET;
const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME || "bjl_jwt";

if (!JWT_SECRET) {
  console.error("Missing critical environment variable: JWT_SECRET");
  // For a direct link, we need to send a response to the browser
  // process.exit(1); // Avoid exiting if we want to send an error page
}

// Simple HTML error page function
function sendErrorPage(res, title, message) {
  res.writeHead(400, { "Content-Type": "text/html" });
  res.end(`
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>Login Error</title>
            <style>
                body { font-family: sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; margin: 0; background-color: #f0f2f5; color: #333; text-align: center; padding: 20px; }
                .container { background-color: #fff; padding: 30px; border-radius: 8px; box-shadow: 0 4px 8px rgba(0,0,0,0.1); }
                h1 { color: #d32f2f; }
                a { color: #1976d2; text-decoration: none; }
                a:hover { text-decoration: underline; }
            </style>
        </head>
        <body>
            <div class="container">
                <h1>${title}</h1>
                <p>${message}</p>
                <p><a href="/login/">Try logging in again</a></p>
            </div>
        </body>
        </html>
    `);
}

const server = http.createServer(async (req, res) => {
  if (!JWT_SECRET) {
    sendErrorPage(res, "Server Configuration Error", "The login service is temporarily unavailable. Please try again later.");
    return;
  }

  // This endpoint will now handle GET requests from the magic link
  // Caddy will strip the prefix, so req.url will be /?key=TOKEN
  if (req.method === "GET") {
    const parsedUrl = url.parse(req.url, true);
    const magicLinkToken = parsedUrl.query.key;

    console.log("[MagicLinkHandler] Received magic link token:", magicLinkToken);

    if (!magicLinkToken) {
      sendErrorPage(res, "Invalid Link", "The login link is missing the required key.");
      return;
    }

    let decodedMagicToken;
    try {
      decodedMagicToken = jwt.verify(magicLinkToken, JWT_SECRET);
      console.log("[MagicLinkHandler] Decoded magic link token:", decodedMagicToken);
    } catch (err) {
      console.error("[MagicLinkHandler] Magic link token verification failed:", err.message);
      sendErrorPage(res, "Invalid or Expired Link", "This login link is either invalid or has expired. Please request a new one.");
      return;
    }

    const userEmail = decodedMagicToken.email;
    console.log("[MagicLinkHandler] Extracted email:", userEmail);

    if (!userEmail) {
      console.error("[MagicLinkHandler] Email not found in magic link token payload");
      sendErrorPage(res, "Invalid Link Data", "The login link does not contain the necessary information.");
      return;
    }

    // Create a new session token with a 7-day expiration
    // Copy all claims from the magic link token to maintain stateless authentication
    const sessionPayload = {
      email: decodedMagicToken.email,
      is_admin: decodedMagicToken.is_admin || false,
      company_id: decodedMagicToken.company_id || null,
    };
    const sessionToken = jwt.sign(sessionPayload, JWT_SECRET, { expiresIn: "7d" });
    console.log("[MagicLinkHandler] Generated session token with payload:", sessionPayload);

    const maxAge = 7 * 24 * 60 * 60;

    let cookieString = `${SESSION_COOKIE_NAME}=${sessionToken}; HttpOnly; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
    // Add Secure attribute if the request came via HTTPS (Caddy sets X-Forwarded-Proto)
    if (req.headers["x-forwarded-proto"] === "https") {
      cookieString += "; Secure";
    }

    console.log("[MagicLinkHandler] Attempting to set cookie:", cookieString);

    res.writeHead(302, {
      "Set-Cookie": cookieString,
      Location: "/dashboard/",
    });
    res.end();
  } else {
    // Method not allowed or path not found for this specific service
    res.writeHead(405, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: `Method ${req.method} Not Allowed on this endpoint. Only GET is supported.` }));
  }
});

server.listen(PORT, () => {
  console.log(`Magic Link Handling server (GET) listening on port ${PORT}`);
  if (!JWT_SECRET) {
    console.error("CRITICAL: JWT_SECRET is MISSING! The service will show an error page.");
  }
  console.log(`Expecting GET requests to /?key=TOKEN (proxied from /api/auth/handle-magic-link)`);
});

process.on("SIGINT", () => {
  console.log("Shutting down Magic Link Handling server...");
  server.close(() => {
    console.log("Server shut down.");
    process.exit(0);
  });
});
