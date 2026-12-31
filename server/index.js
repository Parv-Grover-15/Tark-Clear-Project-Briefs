import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeRequest } from "./analyzer.js";
import { handleFollowUpChat } from "./chat.js";
import { createRateLimiter, getClientIp } from "./rateLimit.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const MAX_CHARS = 4000;
const MAX_BODY_BYTES = 64 * 1024;
const ALLOWED_STATIC_FILES = new Set(["/index.html", "/styles.css", "/app.js"]);

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

const HTML_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function getCorsHeaders(req) {
  const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim();
  const requestOrigin = req.headers.origin;
  if (allowedOrigin && requestOrigin === allowedOrigin) {
    return {
      "Access-Control-Allow-Origin": allowedOrigin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin",
    };
  }
  return {};
}

function sendJson(res, statusCode, payload, extraHeaders = {}, req = null) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    ...SECURITY_HEADERS,
    ...(req ? getCorsHeaders(req) : {}),
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];

    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });

    req.on("error", reject);
  });
}

function serveStatic(reqPath, res, isHead = false) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(reqPath);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS });
    res.end("Bad request");
    return;
  }

  const cleanPath = decodedPath === "/" ? "/index.html" : decodedPath;
  const resolved = path.resolve(ROOT_DIR, `.${cleanPath}`);

  // Block path traversal and any non-allowlisted files (.env*, .git/, server/, tests/, etc.)
  if (
    !resolved.startsWith(ROOT_DIR + path.sep) ||
    !ALLOWED_STATIC_FILES.has(cleanPath)
  ) {
    const isRestricted =
      cleanPath.startsWith("/server") ||
      cleanPath.startsWith("/.git") ||
      cleanPath.startsWith("/tests") ||
      path.basename(resolved).startsWith(".env");
    res.writeHead(isRestricted ? 403 : 404, {
      "Content-Type": "text/plain; charset=utf-8",
      ...SECURITY_HEADERS,
    });
    res.end(isRestricted ? "Forbidden" : "Not found");
    return;
  }

  fs.readFile(resolved, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS });
      res.end("Not found");
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const headers = {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      ...SECURITY_HEADERS,
      ...(ext === ".html" ? { "Content-Security-Policy": HTML_CSP } : {}),
    };
    res.writeHead(200, headers);
    res.end(isHead ? undefined : data);
  });
}

loadEnvFile();

const PORT = Number(process.env.PORT) || 3000;

export function createAppServer(options = {}) {
  const windowMs =
    Number(options.rateLimitWindowMs ?? process.env.RATE_LIMIT_WINDOW_MS) ||
    60 * 60 * 1000;
  const maxAnalyze =
    Number(options.maxAnalyzePerWindow ?? process.env.RATE_LIMIT_MAX_ANALYZE) || 15;
  const maxChat =
    Number(options.maxChatPerWindow ?? process.env.RATE_LIMIT_MAX_CHAT) || 30;

  const trustProxy =
    options.trustProxy ?? process.env.TRUST_PROXY === "true";

  const analyzeLimiter = createRateLimiter({ windowMs, maxRequests: maxAnalyze });
  const chatLimiter = createRateLimiter({ windowMs, maxRequests: maxChat });

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url || "/", "http://localhost");
    } catch {
      sendJson(res, 400, { error: "Invalid request URL." }, {}, req);
      return;
    }

    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        ...SECURITY_HEADERS,
        ...getCorsHeaders(req),
      });
      res.end();
      return;
    }

    if ((req.method === "GET" || req.method === "HEAD") && url.pathname === "/api/health") {
      const hasGemini = Boolean(
        process.env.GEMINI_API_KEY?.trim() || process.env.GEMINI_API_KEY_2?.trim()
      );
      const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
      if (req.method === "HEAD") {
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          ...SECURITY_HEADERS,
          ...getCorsHeaders(req),
        });
        res.end();
        return;
      }
      sendJson(
        res,
        200,
        {
          ok: true,
          service: "tark-backend",
          aiConfigured: hasGemini || hasGroq,
          primaryProvider: hasGemini ? "gemini" : hasGroq ? "groq" : "heuristic",
          fallbackProvider: hasGemini && hasGroq ? "groq" : "heuristic",
        },
        {},
        req
      );
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/analyze") {
      const clientIp = getClientIp(req, { trustProxy });
      const rl = analyzeLimiter(clientIp);
      const rlHeaders = {
        "X-RateLimit-Limit": String(rl.limit),
        "X-RateLimit-Remaining": String(rl.remaining),
        "X-RateLimit-Reset": String(Math.ceil(rl.resetAt / 1000)),
      };
      if (!rl.allowed) {
        const mins = Math.max(1, Math.ceil(rl.retryAfterSeconds / 60));
        sendJson(
          res,
          429,
          {
            error: `Rate limit reached (${rl.limit} analyses per window). Please try again in ~${mins} min.`,
            retryAfterSeconds: rl.retryAfterSeconds,
          },
          { ...rlHeaders, "Retry-After": String(rl.retryAfterSeconds) }
        );
        return;
      }

      try {
        const body = await readJsonBody(req);
        const text = typeof body?.text === "string" ? body.text : "";
        const trimmed = text.trim();

        if (!trimmed) {
          sendJson(res, 400, { error: "Request text cannot be empty." }, rlHeaders);
          return;
        }
        if (text.length > MAX_CHARS) {
          sendJson(
            res,
            400,
            {
              error: `Request exceeds the ${MAX_CHARS.toLocaleString()}-character limit.`,
            },
            rlHeaders
          );
          return;
        }

        const result = await analyzeRequest(text);
        sendJson(res, 200, result, rlHeaders);
      } catch (err) {
        if (err.message === "PAYLOAD_TOO_LARGE") {
          sendJson(res, 413, { error: "Request payload too large." });
          return;
        }
        if (err.message === "INVALID_JSON") {
          sendJson(res, 400, { error: "Invalid JSON body." });
          return;
        }
        console.error("[TARK /api/analyze error]", err);
        const status = err.isProviderError ? 502 : 500;
        const message =
          err.publicMessage || "Internal server error while analyzing request.";
        sendJson(res, status, { error: message }, {}, req);
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/chat") {
      const clientIp = getClientIp(req, { trustProxy });
      const rl = chatLimiter(clientIp);
      const rlHeaders = {
        "X-RateLimit-Limit": String(rl.limit),
        "X-RateLimit-Remaining": String(rl.remaining),
        "X-RateLimit-Reset": String(Math.ceil(rl.resetAt / 1000)),
      };
      if (!rl.allowed) {
        const mins = Math.max(1, Math.ceil(rl.retryAfterSeconds / 60));
        sendJson(
          res,
          429,
          {
            error: `Chat rate limit reached (${rl.limit} messages per window). Please try again in ~${mins} min.`,
            retryAfterSeconds: rl.retryAfterSeconds,
          },
          { ...rlHeaders, "Retry-After": String(rl.retryAfterSeconds) }
        );
        return;
      }

      try {
        const body = await readJsonBody(req);
        const question = typeof body?.question === "string" ? body.question.trim() : "";
        if (!question) {
          sendJson(res, 400, { error: "Follow-up question cannot be empty." }, rlHeaders);
          return;
        }
        if (question.length > MAX_CHARS) {
          sendJson(res, 400, { error: `Question exceeds ${MAX_CHARS}-character limit.` }, rlHeaders);
          return;
        }
        const result = await handleFollowUpChat({
          question,
          sessionContext: body?.sessionContext || {},
          messages: Array.isArray(body?.messages) ? body.messages : [],
        });
        sendJson(res, 200, result, rlHeaders);
      } catch (err) {
        if (err.message === "PAYLOAD_TOO_LARGE") {
          sendJson(res, 413, { error: "Request payload too large." });
          return;
        }
        if (err.message === "INVALID_JSON") {
          sendJson(res, 400, { error: "Invalid JSON body." });
          return;
        }
        console.error("[TARK /api/chat error]", err);
        sendJson(res, 500, { error: "Internal server error while answering follow-up." });
      }
      return;
    }

    if (req.method === "GET" || req.method === "HEAD") {
      serveStatic(url.pathname, res, req.method === "HEAD");
      return;
    }

    sendJson(res, 405, { error: "Method not allowed." }, {}, req);
  });

  server.requestTimeout = 120_000;
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const server = createAppServer();
  server.listen(PORT, () => {
    console.log(`TARK server running at http://localhost:${PORT}`);
  });
}
