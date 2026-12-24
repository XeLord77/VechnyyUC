
const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const publicDir = path.join(__dirname, "public");
const port = Number(process.env.PORT) || 3000;

const ADMIN_USER = process.env.ADMIN_USER;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml"
};

const packages = {
  60: 80, 120: 160, 325: 430, 385: 502,
  660: 835, 720: 915, 985: 1256, 1320: 1671,
  1800: 2087, 3850: 4174, 9900: 10502,
  11950: 12591, 16200: 16834, 24300: 25254,
  32400: 33672, 40500: 42991, 81000: 84160
};

const orders = new Map();

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });

  res.end(JSON.stringify(data));
}

function checkAdmin(req) {
  if (!ADMIN_USER || !ADMIN_PASSWORD) return false;

  const header = req.headers.authorization || "";

  if (!header.startsWith("Basic ")) return false;

  let decoded;

  try {
    decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  } catch {
    return false;
  }

  const separator = decoded.indexOf(":");

  if (separator < 0) return false;

  const user = decoded.slice(0, separator);
  const password = decoded.slice(separator + 1);

  const hash = value =>
    crypto.createHash("sha256").update(value).digest();

  return (
    crypto.timingSafeEqual(hash(user), hash(ADMIN_USER)) &&
    crypto.timingSafeEqual(hash(password), hash(ADMIN_PASSWORD))
  );
}

function requireAdmin(req, res) {
  if (checkAdmin(req)) return true;

  res.writeHead(401, {
    "WWW-Authenticate": 'Basic realm="VechnyyUC Admin", charset="UTF-8"',
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store"
  });

  res.end("Admin login required");
  return false;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    let finished = false;

    req.on("data", chunk => {
      if (finished) return;

      body += chunk;

      if (body.length > 10000) {
        finished = true;
        reject(new Error("Request too large"));
        req.destroy();
      }
    });

    req.on("end", () => {
      if (finished) return;

      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });

    req.on("error", reject);
  });
}

// TELEGRAM NOTIFICATIONS

function sendTelegramMessage(message) {
  return new Promise((resolve, reject) => {
    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
      console.error("Telegram settings are missing");
      return reject(new Error("Telegram settings are missing"));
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
      let data = "";

      response.on("data", chunk => {
        data += chunk;
      });

      response.on("end", () => {
        let result;

        try {
          result = JSON.parse(data);
        } catch {
          return reject(new Error(
            "Invalid Telegram response: HTTP " +
            response.statusCode
          ));
        }

        if (response.statusCode !== 200 || !result.ok) {
          const description =
            result.description || "Unknown Telegram error";

          console.error(
            "Telegram API error:",
            response.statusCode,
            description
          );

          return reject(new Error(
            "Telegram HTTP " + response.statusCode +
            ": " + description
          ));
        }

        console.log("Telegram notification sent successfully");
        resolve(true);
      });
    });

    request.on("error", error => {
      console.error("Telegram connection error:", error.message);
      reject(error);
    });

    request.setTimeout(10000, () => {
      request.destroy(new Error("Telegram timeout"));
    });

    request.end(body);
  });
}

function notifyNewOrder(order) {
  const date = new Date(order.createdAt)
    .toLocaleString("ru-RU", {
      timeZone: "Europe/Moscow"
    });

  const message =
    "🔥 VECHNYYUC — НОВЫЙ ЗАКАЗ\n\n" +
    "📦 Пакет: " + order.uc + " UC\n" +
    "💰 Сумма: " + order.price + " ₽\n" +
    "🆔 Заказ: " + order.orderId + "\n" +
    "📌 Статус: " + order.status + "\n" +
    "🕒 Дата: " + date + "\n\n" +
    "⚠️ Тестовый заказ. Оплата и выдача UC не выполняются.";

  return sendTelegramMessage(message);
}

// SERVER

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const pathname = url.pathname;

  // ADMIN PAGE
  if (pathname === "/admin" || pathname === "/admin/") {
    if (!requireAdmin(req, res)) return;

    return fs.readFile(
      path.join(publicDir, "admin.html"),
      (error, data) => {
        if (error) {
          res.writeHead(404);
          return res.end("Admin page not found");
        }

        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY"
        });

        res.end(data);
      }
    );
  }

  // ADMIN ORDERS
  if (pathname === "/api/admin/orders" && req.method === "GET") {
    if (!requireAdmin(req, res)) return;

    return sendJson(res, 200, {
      success: true,
      orders: Array.from(orders.values()).reverse()
    });
  }

  // CREATE DEMO ORDER
  if (pathname === "/api/orders" && req.method === "POST") {
    try {
      const body = await readJson(req);

      const playerId = String(body.playerId || "").trim();
      const uc = Number(body.uc);

      if (!/^\d{5,20}$/.test(playerId)) {
        return sendJson(res, 400, {
          error: "Некорректный формат Player ID"
        });
      }

      if (!Object.prototype.hasOwnProperty.call(packages, uc)) {
        return sendJson(res, 400, {
          error: "Неизвестный пакет UC"
        });
      }

      const orderId = crypto.randomUUID();

      const order = {
        orderId,
        uc,
        price: packages[uc],
        status: "demo_pending",
        createdAt: new Date().toISOString()
      };

      orders.set(orderId, order);

      // Send Telegram notification without blocking order creation
      notifyNewOrder(order).catch(error => {
        console.error(
          "Telegram notification failed:",
          error.message
        );
      });

      return sendJson(res, 201, {
        success: true,
        demo: true,
        order
      });

    } catch (error) {
      console.error("Order creation failed:", error.message);

      return sendJson(res, 400, {
        error: "Не удалось обработать заказ"
      });
    }
  }

  // ORDER STATUS
  if (pathname.startsWith("/api/orders/") && req.method === "GET") {
    const orderId = pathname.slice("/api/orders/".length);
    const order = orders.get(orderId);

    if (!order) {
      return sendJson(res, 404, {
        error: "Заказ не найден"
      });
    }

    return sendJson(res, 200, {
      success: true,
      order
    });
  }

  // STATIC FILES
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405);
    return res.end("Method Not Allowed");
  }

  let requested;

  try {
    requested = decodeURIComponent(
      pathname === "/"
        ? "index.html"
        : pathname.replace(/^\/+/, "")
    );
  } catch {
    res.writeHead(400);
    return res.end("Bad Request");
  }

  // Protect admin.html from direct access
  if (requested === "admin.html") {
    res.writeHead(404);
    return res.end("Not found");
  }

  const filePath = path.resolve(publicDir, requested);

  if (
    !filePath.startsWith(publicDir + path.sep) &&
    filePath !== path.join(publicDir, "index.html")
  ) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404);
      return res.end("Not found");
    }

    res.writeHead(200, {
      "Content-Type":
        contentTypes[path.extname(filePath)] ||
        "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Cache-Control":
        path.extname(filePath) === ".html"
          ? "no-cache"
          : "public, max-age=3600"
    });

    res.end(data);
  });
});

server.listen(port, "0.0.0.0", () => {
  console.log("VechnyyUC server started on port " + port);
});
