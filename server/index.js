import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeRequest } from "./analyzer.js";
import { handleFollowUpChat } from "./chat.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const MAX_CHARS = 4000;
const MAX_BODY_BYTES = 64 * 1024;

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

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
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

function serveStatic(reqPath, res) {
  const cleanPath = reqPath === "/" ? "/index.html" : reqPath;
  const resolved = path.resolve(ROOT_DIR, `.${cleanPath}`);

  // Prevent path traversal and block reading server/ or .env files
  if (
    !resolved.startsWith(ROOT_DIR) ||
    resolved.startsWith(path.join(ROOT_DIR, "server")) ||
    path.basename(resolved).startsWith(".env")
  ) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  fs.readFile(resolved, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    });
    res.end(data);
  });
}

loadEnvFile();

const PORT = Number(process.env.PORT) || 3000;

export function createAppServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      });
      res.end();
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/health") {
      const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
      const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
      sendJson(res, 200, {
        ok: true,
        service: "tark-backend",
        aiConfigured: hasGemini || hasGroq,
        primaryProvider: hasGemini ? "gemini" : hasGroq ? "groq" : "heuristic",
        fallbackProvider: hasGemini && hasGroq ? "groq" : "heuristic",
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/analyze") {
      try {
        const body = await readJsonBody(req);
        const text = typeof body?.text === "string" ? body.text : "";
        const trimmed = text.trim();

        if (!trimmed) {
          sendJson(res, 400, { error: "Request text cannot be empty." });
          return;
        }
        if (text.length > MAX_CHARS) {
          sendJson(res, 400, {
            error: `Request exceeds the ${MAX_CHARS.toLocaleString()}-character limit.`,
          });
          return;
        }

        const result = await analyzeRequest(text);
        sendJson(res, 200, result);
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
        sendJson(res, 500, { error: "Internal server error while analyzing request." });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/chat") {
      try {
        const body = await readJsonBody(req);
        const question = typeof body?.question === "string" ? body.question.trim() : "";
        if (!question) {
          sendJson(res, 400, { error: "Follow-up question cannot be empty." });
          return;
        }
        if (question.length > MAX_CHARS) {
          sendJson(res, 400, { error: `Question exceeds ${MAX_CHARS}-character limit.` });
          return;
        }
        const result = await handleFollowUpChat({
          question,
          sessionContext: body?.sessionContext || {},
          messages: Array.isArray(body?.messages) ? body.messages : [],
        });
        sendJson(res, 200, result);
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

    if (req.method === "GET") {
      serveStatic(url.pathname, res);
      return;
    }

    sendJson(res, 405, { error: "Method not allowed." });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const server = createAppServer();
  server.listen(PORT, () => {
    console.log(`TARK server running at http://localhost:${PORT}`);
  });
}
