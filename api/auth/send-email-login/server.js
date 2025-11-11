const http = require("http");
const https = require("https");
const { URL } = require("url");
const sqlite3 = require("sqlite3").verbose();
const jwt = require("jsonwebtoken");
const rateLimiter = require("../middleware");

const PORT = process.env.PORT || 3004;
const JWT_SECRET = process.env.JWT_SECRET;
const SEND_EMAIL_API_URL = "https://textwork.co/api/send-email";
const FROM_EMAIL = "login@textwork.co";
const DB_PATH = process.env.DB_PATH;

if (!JWT_SECRET || !DB_PATH) {
  console.error("Missing critical environment variables: JWT_SECRET, DB_PATH");
  process.exit(1);
}

// Initialize SQLite database
const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error("Error opening database", err.message);
    process.exit(1);
  }
  console.log("Connected to the SQLite database.");
});

// Promisify db.get for easier async/await usage
function getDb(query, params) {
  return new Promise((resolve, reject) => {
    db.get(query, params, (err, row) => {
      if (err) {
        reject(err);
      } else {
        resolve(row);
      }
    });
  });
}

// Function to send email via send-email API
async function sendEmailViaAPI(emailData) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify(emailData);
    const apiUrl = new URL(SEND_EMAIL_API_URL);

    const options = {
      hostname: apiUrl.hostname,
      port: apiUrl.port || (apiUrl.protocol === "https:" ? 443 : 80),
      path: apiUrl.pathname,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(postData),
      },
    };

    const requestModule = apiUrl.protocol === "https:" ? https : http;
    const req = requestModule.request(options, (res) => {
      let data = "";

      res.on("data", (chunk) => {
        data += chunk;
      });

      res.on("end", () => {
        try {
          const response = JSON.parse(data);
          if (res.statusCode === 200) {
            resolve(response);
          } else {
            reject(new Error(`Send-email API error: ${response.error || response.message || "Unknown error"}`));
          }
        } catch (error) {
          reject(new Error(`Failed to parse send-email API response: ${error.message}`));
        }
      });
    });

    req.on("error", (error) => {
      reject(new Error(`Failed to connect to send-email API: ${error.message}`));
    });

    req.write(postData);
    req.end();
  });
}

function withRateLimiter(handler) {
  return (req, res) => {
    rateLimiter(req, res, () => {
      handler(req, res);
    });
  };
}

const server = http.createServer(
  withRateLimiter(async (req, res) => {
    if (req.method === "POST" && req.url === "/") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk.toString();
      });

      req.on("end", async () => {
        try {
          const { email } = JSON.parse(body);

          if (!email) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Email is required" }));
            return;
          }

          if (!/\S+@\S+\.\S+/.test(email)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Invalid email format" }));
            return;
          }

          try {
            // First, check if the email belongs to an admin user
            const user = await getDb("SELECT email, company_id, is_admin FROM users WHERE email = ?", [email]);

            if (user && user.is_admin) {
              // Admin user found, generate a token for them
              const token = jwt.sign({ email: user.email, is_admin: true, company_id: user.company_id }, JWT_SECRET, { expiresIn: "15m" });
              const magicLink = `https://textwork.co/api/auth/handle-magic-link/?key=${token}`;
              const emailHtml = getMagicLoginEmailHtmlJs(magicLink);
              const emailSubject = `Your Admin Magic Login Link`;

              try {
                const emailResult = await sendEmailViaAPI({
                  from: FROM_EMAIL,
                  to: user.email,
                  subject: emailSubject,
                  html: emailHtml,
                });

                console.log("Admin login email queued successfully to:", user.email, "Request ID:", emailResult.requestId);
                res.writeHead(200, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ message: "Admin login email sent. Please check your inbox." }));
                return; // End execution for admin
              } catch (emailError) {
                console.error("Send-email API error for admin:", emailError.message);
                res.writeHead(500, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ error: "Failed to send admin login email" }));
                return;
              }
            }

            // If not an admin, proceed with customer lookup
            const customer = await getDb("SELECT email, has_access FROM customers WHERE email = ?", [email]);

            if (!customer) {
              res.writeHead(404, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ error: "Email not found" }));
              return;
            }

            if (!customer.has_access) {
              res.writeHead(403, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ error: "Access denied for this email" }));
              return;
            }

            const token = jwt.sign({ email: customer.email }, JWT_SECRET, { expiresIn: "15m" });

            const magicLink = `https://textwork.co/api/auth/handle-magic-link/?key=${token}`;

            // Use the new function to generate email HTML and subject
            const emailHtml = getMagicLoginEmailHtmlJs(magicLink);
            const emailSubject = `Your Magic Login Link`; // Or extract from getMagicLoginEmailHtmlJs if preferred

            try {
              const emailResult = await sendEmailViaAPI({
                from: FROM_EMAIL,
                to: customer.email,
                subject: emailSubject,
                html: emailHtml,
              });

              console.log("Login email queued successfully to:", customer.email, "Request ID:", emailResult.requestId);
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ message: "Login email sent successfully. Please check your inbox." }));
            } catch (emailError) {
              console.error("Send-email API error:", emailError.message);
              res.writeHead(500, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ error: "Failed to send email" }));
              return;
            }
          } catch (dbError) {
            console.error("Database error:", dbError);
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Internal server error during database operation" }));
          }
          // No client.release() needed for sqlite3 as we manage the db connection directly
        } catch (parseError) {
          console.error("JSON parsing error:", parseError);
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid JSON payload" }));
        }
      });
    } else {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not Found" }));
    }
  })
);

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Send magic link endpoint: POST http://localhost:${PORT}/api/auth/send-email-login`);
});

// --- Function to generate Magic Link Email HTML ---
function getMagicLoginEmailHtmlJs(magicLink, organizationName = "Text Work Co.", organizationUrl = "https://textwork.co") {
  const subject = `Your Magic Login Link for ${organizationName}`;
  const content = `
        <h1>Login to ${organizationName}</h1>
        <p>Click the button below to log in to your account.</p>
        <p>This link will expire in 15 minutes.</p>
        <p>If you did not request this email, you can safely ignore it.</p>
    `;
  const buttonText = "Login to Account";

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${subject}</title>
    <style>
                body {
                    margin: 40px auto;
                    line-height: 1.6;
                    font-size: 18px;
                    color: #131316;
                    background-color: rgb(255, 255, 255);
                    font-family: Arial;
                    font-weight: 300; /* font thickness */
                }
                h1 {
                    color: #131316;
                    font-family: Helvetica;
                    margin-bottom: 15px;
                    font-weight: 600;
                    font-size: 2em;
                }
                h2 {
                    color: #131316;
                    font-family: Helvetica;
                    margin-bottom: 15px;
                    font-weight: 500;
                    font-size: 1.5em;
                }
                h3 {
                    font-family: Helvetica;
                    color: #26262C;
                    padding-bottom: 20px;
                    font-weight: 400;
                    font-size: 1.25em;
                }
                h4 {
                    font-family: Helvetica;
                    color: #26262C;
                    padding-bottom: 20px;
                    font-weight: 400;
                    font-size: 1em;
                    color: #888;
                }
                /* for markdown tables */
                table {
                    width: 70%;
                    font-size: 13px; /* Decrease the font size */
                    border-radius: 10px; /* Round the table corners */
                    overflow: hidden; /* Ensure the rounded corners are visible */
                    border: 2px solid #f1f1f1; /* Add a light border to the entire table */
                    border-collapse: collapse; /* Collapses the table borders */
                    margin-left: auto; /* Align the left margin */
                    margin-right: auto; /* Align the right margin */
                }
                th {
                    background-color: #f1f1f1;
                    color: #888; /* Change title text to grey */
                    font-weight: normal; /* Remove bold from title */
                    text-align: left;
                    padding: 8px;
                    border: 2px solid #f1f1f1; /* Add a light border to the entire table */
                }
                td {
                    font-family: 'Arial', sans-serif;
                    color: #888;
                    text-align: left;
                    padding: 6px;
                    border: 2px solid #f1f1f1; /* Add a light border to the entire table */
                }
                /* Main button style */
                .button-link {
                    margin: 30px;
                    padding: 20px 33px;
                    background-color: #131316;
                    color: white;
                    text-align: center;
                    text-decoration: none;
                    font-size: 16px;
                    cursor: pointer;
                    border: none;
                    border-radius: 0px;
                    max-width: 350px;
                    display: inline-block;
                }
                a[href^="mailto:"] {
                    color: #888 !important; /* Inherit or set to neutral color */
                    text-decoration: none !important;
                    background-color: transparent !important; /* Remove background */
                    padding: 0 !important; /* Reset padding */
                }
                a[href^="mailto:"]:hover {
                    text-decoration: underline; /* Underline on hover for mailto links */
                }
      </style>
      </head>
      <body style="font-family: Arial, sans-serif; color: #513301; margin: 0; text-align: center;">
        <div class="header" style="width: 100%; text-align: center; padding: 5px 0; color: #727283; ">
            <p style="font-size: 20px;">${organizationName}</p>
        </div>
        <div class="container" style="width: 90%; margin: 0 auto; background-color: white; color: #303136; padding: 15px; border-radius: 0px; text-align: center;">
        ${content}
        </div>
        <a href="${magicLink}" style="margin: 30px; padding: 20px 33px; background-color: #131316; color: white; text-align: center; text-decoration: none; font-size: 16px; cursor: pointer; border: none; border-radius: 0px; max-width: 350px; display: inline-block;">
          ${buttonText}
        </a>
        <hr style="margin-top: 60px;">
        <div class="footer" style="text-align: center; padding: 5px 0; color: #28a745">
            <p>${organizationName}</p>
        </div>
        <div style="padding: 5px 0; color: #A9A9B2">
            <m style="margin-bottom: 5px;"> ${organizationName} | ${organizationUrl} </m>
        </div>
    </body>
    </html>
    `;
}
// --- End Function to generate Magic Link Email HTML ---

process.on("SIGINT", () => {
  console.log("Shutting down server...");
  server.close(() => {
    console.log("Server shut down.");
    db.close((err) => {
      if (err) {
        console.error("Error closing database", err.message);
      } else {
        console.log("Database connection closed.");
      }
      process.exit(err ? 1 : 0);
    });
  });
});
