
const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Pool } = require("pg");

const PORT = process.env.PORT || 3000;
const publicDir = path.join(__dirname, "public");

const ADMIN_USER = process.env.ADMIN_USER || "";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("localhost")
    ? false
    : { rejectUnauthorized: false }
});

const packages = {
  60: 80,
  120: 160,
  325: 430,
  385: 502,
  660: 835,
  720: 915,
  985: 1256,
  1320: 1671,
  1800: 2087,
  3850: 4174,
  9900: 10502,
  11950: 12591,
  16200: 16834,
  24300: 25254,
  32400: 33672,
  40500: 42991,
  81000: 84160
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(data));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";

    req.on("data", chunk => {
      body += chunk;

      if (body.length > 10000) {
        reject(new Error("Request too large"));
        req.destroy();
      }
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });

    req.on("error", reject);
  });
}

function checkAdmin(req) {
  if (!ADMIN_USER || !ADMIN_PASSWORD) return false;

  const header = req.headers.authorization || "";
  if (!header.startsWith("Basic ")) return false;

  let decoded;

  try {
    decoded = Buffer.from(header.slice(6), "base64").toString();
  } catch {
    return false;
  }

  const separator = decoded.indexOf(":");
  if (separator < 0) return false;

  const user = decoded.slice(0, separator);
  const password = decoded.slice(separator + 1);

  const a = crypto.createHash("sha256").update(user).digest();
  const b = crypto.createHash("sha256").update(password).digest();
  const expectedUser = crypto.createHash("sha256").update(ADMIN_USER).digest();
  const expectedPassword = crypto.createHash("sha256").update(ADMIN_PASSWORD).digest();

  return crypto.timingSafeEqual(a, expectedUser) &&
    crypto.timingSafeEqual(b, expectedPassword);
}

function requireAdmin(req, res) {
  if (checkAdmin(req)) return true;

  res.writeHead(401, {
    "WWW-Authenticate": 'Basic realm="VechnyyUC Admin"',
    "Content-Type": "text/plain; charset=utf-8"
  });

  res.end("Требуется вход администратора");
  return false;
}

function sendTelegramMessage(message) {
  return new Promise((resolve, reject) => {
    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
      return resolve();
    }

    const body = JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text: message
    });

    const request = https.request({
      hostname: "api.telegram.org",
      path: `/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body)
      }
    }, response => {
      let result = "";

      response.on("data", chunk => result += chunk);

      response.on("end", () => {
        try {
          const parsed = JSON.parse(result);

          if (!parsed.ok) {
            return reject(new Error(parsed.description || "Telegram error"));
          }

          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });

    request.on("error", reject);
    request.write(body);
    request.end();
  });
}

async function notifyNewOrder(order) {
  const message =
    "🧪 Новая тестовая заявка VechnyyUC\n\n" +
    `Номер: ${order.order_id}\n` +
    `Player ID: ${order.player_id}\n` +
    `Пакет: ${order.uc} UC\n` +
    `Демо-цена: ${order.price}\n` +
    "Статус: Ожидает тестовой оплаты";

  try {
    await sendTelegramMessage(message);
  } catch (error) {
    console.error("Telegram notification failed:", error.message);
  }
}

async function notifyDemoPayment(order) {
  const message =
    "🧪 Тестовая оплата VechnyyUC\n\n" +
    `Номер: ${order.order_id}\n` +
    `Пакет: ${order.uc} UC\n` +
    `Демо-цена: ${order.price}\n` +
    "Статус: Оплачено (DEMO)\n" +
    "Реальные деньги не списывались. UC не выдавались.";

  try {
    await sendTelegramMessage(message);
  } catch (error) {
    console.error("Telegram notification failed:", error.message);
  }
}

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      order_id TEXT PRIMARY KEY,
      player_id TEXT NOT NULL,
      uc INTEGER NOT NULL,
      price INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'demo_pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  console.log("Database ready");
}

function safeFile(filePath) {
  const resolved = path.resolve(publicDir, filePath);

  return resolved.startsWith(publicDir + path.sep)
    ? resolved
    : null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(url.pathname);

  try {
    if (pathname === "/api/health" && req.method === "GET") {
      return sendJson(res, 200, { success: true });
    }

    if (pathname === "/api/packages" && req.method === "GET") {
      return sendJson(res, 200, {
        success: true,
        packages
      });
    }

    // Создание тестовой заявки
    if (pathname === "/api/orders" && req.method === "POST") {
      const body = await readJson(req);

      const playerId = String(body.playerId || "").trim();
      const uc = Number(body.uc);

      if (!/^\d{5,20}$/.test(playerId)) {
        return sendJson(res, 400, {
          success: false,
          error: "Player ID должен содержать от 5 до 20 цифр"
        });
      }

      if (!Object.prototype.hasOwnProperty.call(packages, uc)) {
        return sendJson(res, 400, {
          success: false,
          error: "Такого пакета нет в каталоге"
        });
      }

      const order = {
        order_id: crypto.randomUUID(),
        player_id: playerId,
        uc,
        price: packages[uc],
        status: "demo_pending"
      };

      const result = await pool.query(
        `INSERT INTO orders
          (order_id, player_id, uc, price, status)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING order_id, player_id, uc, price, status, created_at`,
        [
          order.order_id,
          order.player_id,
          order.uc,
          order.price,
          order.status
        ]
      );

      notifyNewOrder(result.rows[0]);

      return sendJson(res, 201, {
        success: true,
        demo: true,
        order: result.rows[0]
      });
    }

    // Подтверждение тестовой оплаты
    if (
      pathname.startsWith("/api/orders/") &&
      pathname.endsWith("/demo-pay") &&
      req.method === "POST"
    ) {
      const id = pathname
        .slice("/api/orders/".length, -"/demo-pay".length)
        .trim();

      if (!id || id.length > 100) {
        return sendJson(res, 400, {
          success: false,
          error: "Неверный номер заявки"
        });
      }

      const result = await pool.query(
        `UPDATE orders
         SET status = 'demo_paid'
         WHERE order_id = $1
           AND status = 'demo_pending'
         RETURNING order_id, player_id, uc, price, status, created_at`,
        [id]
      );

      if (!result.rows.length) {
        const existing = await pool.query(
          `SELECT order_id, status
           FROM orders
           WHERE order_id = $1`,
          [id]
        );

        if (!existing.rows.length) {
          return sendJson(res, 404, {
            success: false,
            error: "Заявка не найдена"
          });
        }

        return sendJson(res, 409, {
          success: false,
          error: "Заявка уже обработана или не ожидает оплаты"
        });
      }

      const order = result.rows[0];

      notifyDemoPayment(order);

      return sendJson(res, 200, {
        success: true,
        demo: true,
        message: "Тестовая оплата подтверждена",
        order
      });
    }

    // Получение заявки
    if (
      pathname.startsWith("/api/orders/") &&
      req.method === "GET"
    ) {
      const id = pathname.slice("/api/orders/".length).trim();

      if (!id || id.length > 100 || id.endsWith("/demo-pay")) {
        return sendJson(res, 400, {
          success: false,
          error: "Неверный номер заявки"
        });
      }

      const result = await pool.query(
        `SELECT order_id, player_id, uc, price, status, created_at
         FROM orders
         WHERE order_id = $1`,
        [id]
      );

      if (!result.rows.length) {
        return sendJson(res, 404, {
          success: false,
          error: "Заявка не найдена"
        });
      }

      return sendJson(res, 200, {
        success: true,
        order: result.rows[0]
      });
    }

    // Администратор: список заявок
    if (pathname === "/api/admin/orders" && req.method === "GET") {
      if (!requireAdmin(req, res)) return;

      const result = await pool.query(
        `SELECT order_id, player_id, uc, price, status, created_at
         FROM orders
         ORDER BY created_at DESC
         LIMIT 500`
      );

      return sendJson(res, 200, {
        success: true,
        orders: result.rows
      });
    }

    if (pathname === "/admin" || pathname === "/admin/") {
      if (!requireAdmin(req, res)) return;

      const file = path.join(publicDir, "admin.html");

      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8"
      });

      return fs.createReadStream(file).pipe(res);
    }

    if (pathname === "/admin.html") {
      res.writeHead(302, { Location: "/admin" });
      return res.end();
    }

    let relativePath = pathname === "/"
      ? "index.html"
      : pathname.slice(1);

    const file = safeFile(relativePath);

    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, {
        "Content-Type": "text/plain; charset=utf-8"
      });

      return res.end("Страница не найдена");
    }

    const ext = path.extname(file).toLowerCase();

    const types = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".svg": "image/svg+xml",
      ".ico": "image/x-icon"
    };

    res.writeHead(200, {
      "Content-Type": types[ext] || "application/octet-stream"
    });

    fs.createReadStream(file).pipe(res);

  } catch (error) {
    console.error("Server error:", error);

    if (!res.headersSent) {
      sendJson(res, 500, {
        success: false,
        error: "Внутренняя ошибка сервера"
      });
    }
  }
});

initializeDatabase()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`VechnyyUC server started on port ${PORT}`);
    });
  })
  .catch(error => {
    console.error("Database initialization failed:", error);
    process.exit(1);
  });
