"use strict";

const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Pool } = require("pg");

const PORT = process.env.PORT || 3000;
const publicDir = path.join(__dirname, "public");
const SITE_URL = "https://vechnyyuc.onrender.com";

const ADMIN_USER = process.env.ADMIN_USER || "";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "";
const TELEGRAM_WEBHOOK_SECRET =
  process.env.TELEGRAM_WEBHOOK_SECRET || "";

const TELEGRAM_BOT_USERNAME =
  (process.env.TELEGRAM_BOT_USERNAME || "").replace(/^@/, "");

// Без ключей ЮKassa сайт работает в демо-режиме
const YK_SHOP_ID = process.env.YK_SHOP_ID || "";
const YK_SECRET = process.env.YK_SECRET || "";
const LIVE = Boolean(YK_SHOP_ID && YK_SECRET);
// Ручная оплата по СБП: деньги настоящие, проверяет администратор
const MANUAL_SBP = false;
const DEMO = !LIVE && !MANUAL_SBP;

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
  60: 85, 120: 165, 325: 435, 385: 507,
  660: 840, 720: 920, 985: 1261, 1320: 1676,
  1800: 2092, 3850: 4179, 9900: 10507,
  11950: 12596, 16200: 16839, 24300: 25259,
  32400: 33677, 40500: 42996, 81000: 84165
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

  const decoded = Buffer.from(header.slice(6), "base64").toString();
  const separator = decoded.indexOf(":");
  if (separator < 0) return false;

  const user = decoded.slice(0, separator);
  const password = decoded.slice(separator + 1);

  const hash = value =>
    crypto.createHash("sha256").update(value).digest();

  return crypto.timingSafeEqual(hash(user), hash(ADMIN_USER)) &&
    crypto.timingSafeEqual(hash(password), hash(ADMIN_PASSWORD));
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

function telegramRequest(method, data = {}) {
  return new Promise((resolve, reject) => {
    if (!TELEGRAM_BOT_TOKEN) {
      return reject(new Error("Telegram bot token is missing"));
    }

    const body = JSON.stringify(data);

    const request = https.request({
      hostname: "api.telegram.org",
      path: `/bot${TELEGRAM_BOT_TOKEN}/${method}`,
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
            return reject(
              new Error(parsed.description || "Telegram API error")
            );
          }

          resolve(parsed.result);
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

async function sendTelegramMessage(chatId, message) {
  if (!chatId) return;

  await telegramRequest("sendMessage", {
    chat_id: chatId,
    text: message
  });
}

// Уведомление администратору и покупателю
async function notifyBoth(order, message) {
  // Set убирает дубль, если админ и покупатель — один и тот же чат
  for (const chatId of new Set(
    [TELEGRAM_CHAT_ID, order.telegram_chat_id].filter(Boolean).map(String)
  )) {
    try {
      await sendTelegramMessage(chatId, message);
    } catch (error) {
      console.error("Telegram notification:", error.message);
    }
  }
}

function orderMessage(order, title, status) {
  return (
    `${title}\n\n` +
    `Номер: ${order.order_id}\n` +
    `Player ID: ${order.player_id}\n` +
    `Количество: ${order.uc} UC\n` +
    `Сумма: ${order.price} ₽\n` +
    `Статус: ${status}` +
    (!DEMO
      ? ""
      : "\n\nЭто демонстрационная заявка. Реальные деньги не списываются, UC не выдаются.")
  );
}

async function yookassa(apiPath, options = {}) {
  const key = Buffer.from(`${YK_SHOP_ID}:${YK_SECRET}`).toString("base64");

  const response = await fetch(
    "https://api.yookassa.ru/v3/payments" + apiPath,
    {
      ...options,
      headers: {
        Authorization: "Basic " + key,
        "Content-Type": "application/json",
        ...options.headers
      },
      signal: AbortSignal.timeout(20000)
    }
  );

  if (!response.ok) throw new Error("YooKassa " + response.status);

  return response.json();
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

  await pool.query(`
    ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT
  `);

  await pool.query(`
    ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS telegram_links (
      token TEXT PRIMARY KEY,
      chat_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      linked_at TIMESTAMPTZ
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
  try {
    const url = new URL(req.url, "http://localhost");
    let pathname;

    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return sendJson(res, 400, {
        success: false,
        error: "Неверный адрес"
      });
    }

    if (pathname === "/api/health" && req.method === "GET") {
      return sendJson(res, 200, { success: true });
    }

    if (pathname === "/api/packages" && req.method === "GET") {
      return sendJson(res, 200, { success: true, packages });
    }

    // Создание ссылки привязки Telegram
    if (pathname === "/api/telegram/link" && req.method === "POST") {
      if (!TELEGRAM_BOT_USERNAME) {
        return sendJson(res, 503, {
          success: false,
          error: "Не настроено имя Telegram-бота"
        });
      }

      const token = crypto.randomBytes(24).toString("hex");

      await pool.query(
        "INSERT INTO telegram_links (token) VALUES ($1)",
        [token]
      );

      return sendJson(res, 200, {
        success: true,
        token,
        link: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=${token}`
      });
    }

    // Проверка привязки Telegram
    if (
      pathname.startsWith("/api/telegram/link/") &&
      req.method === "GET"
    ) {
      const token = pathname.slice("/api/telegram/link/".length);

      if (!/^[a-f0-9]{48}$/.test(token)) {
        return sendJson(res, 400, {
          success: false,
          error: "Неверный код привязки"
        });
      }

      const result = await pool.query(
        "SELECT chat_id FROM telegram_links WHERE token = $1",
        [token]
      );

      if (!result.rows.length) {
        return sendJson(res, 404, {
          success: false,
          error: "Ссылка привязки не найдена"
        });
      }

      return sendJson(res, 200, {
        success: true,
        linked: Boolean(result.rows[0].chat_id)
      });
    }

    // Приём обновлений Telegram
    if (pathname === "/api/telegram/webhook" && req.method === "POST") {
      if (
        !TELEGRAM_WEBHOOK_SECRET ||
        req.headers["x-telegram-bot-api-secret-token"] !==
          TELEGRAM_WEBHOOK_SECRET
      ) {
        return sendJson(res, 403, { success: false });
      }

      const update = await readJson(req);
      const message = update.message;
      const text = message?.text || "";
      const chatId = message?.chat?.id;

      if (chatId && text.startsWith("/start ")) {
        const token = text.slice(7).trim();

        if (/^[a-f0-9]{48}$/.test(token)) {
          const result = await pool.query(
            `UPDATE telegram_links
             SET chat_id = $1, linked_at = NOW()
             WHERE token = $2
             RETURNING token`,
            [String(chatId), token]
          );

          await sendTelegramMessage(
            chatId,
            result.rows.length
              ? "✅ Telegram успешно подключён к VechnyyUC!\n\n" +
                "Теперь ты сможешь получать уведомления о своих заявках."
              : "Ссылка привязки не найдена. Создай новую ссылку на сайте."
          );
        }
      } else if (chatId && text.startsWith("/start")) {
        await sendTelegramMessage(
          chatId,
          "Привет! Чтобы подключить уведомления, открой личный кабинет VechnyyUC и нажми «Подключить Telegram»."
        );
      }

      return sendJson(res, 200, { success: true });
    }

    // Включение webhook
    if (
      pathname === "/api/admin/telegram-webhook" &&
      req.method === "POST"
    ) {
      if (!requireAdmin(req, res)) return;

      if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_WEBHOOK_SECRET) {
        return sendJson(res, 503, {
          success: false,
          error: "Не настроены Telegram bot token или webhook secret"
        });
      }

      const webhookUrl = SITE_URL + "/api/telegram/webhook";

      try {
        const result = await telegramRequest("setWebhook", {
          url: webhookUrl,
          secret_token: TELEGRAM_WEBHOOK_SECRET,
          allowed_updates: ["message"],
          drop_pending_updates: false
        });

        return sendJson(res, 200, {
          success: true,
          webhookConfigured: result === true,
          webhookUrl
        });
      } catch (error) {
        console.error("Webhook setup error:", error.message);

        return sendJson(res, 502, {
          success: false,
          error: "Telegram не принял настройку webhook"
        });
      }
    }

    // Проверка webhook
    if (
      pathname === "/api/admin/telegram-status" &&
      req.method === "GET"
    ) {
      if (!requireAdmin(req, res)) return;

      const info = await telegramRequest("getWebhookInfo");

      return sendJson(res, 200, {
        success: true,
        webhookConfigured: Boolean(info.url),
        webhookUrl: info.url || null,
        pendingUpdates: info.pending_update_count || 0,
        lastError: info.last_error_message || null
      });
    }

    // Создание заявки
    if (pathname === "/api/orders" && req.method === "POST") {
      const body = await readJson(req);

      const playerId = String(body.playerId || "").trim();
      const uc = Number(body.uc);
      const linkToken = String(body.telegramLinkToken || "");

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

      let telegramChatId = null;

      if (/^[a-f0-9]{48}$/.test(linkToken)) {
        const link = await pool.query(
          "SELECT chat_id FROM telegram_links WHERE token = $1",
          [linkToken]
        );

        telegramChatId = link.rows[0]?.chat_id || null;
      }

      const result = await pool.query(
        `INSERT INTO orders
          (order_id, player_id, uc, price, status, telegram_chat_id)
         VALUES ($1, $2, $3, $4, 'demo_pending', $5)
         RETURNING order_id, player_id, uc, price, status,
                   telegram_chat_id, created_at`,
        [crypto.randomUUID(), playerId, uc, packages[uc], telegramChatId]
      );

      const order = result.rows[0];

      await notifyBoth(order, orderMessage(
        order,
        !DEMO ? "🆕 Новая заявка VechnyyUC" : "🧪 Новая тестовая заявка VechnyyUC",
        "Создана"
      ));

      return sendJson(res, 201, {
        success: true,
        demo: DEMO,
        order,
        telegramLinked: Boolean(telegramChatId)
      });
    }

    // Клиент нажал «Я оплатил»
    if (
      req.method === "POST" &&
      pathname.startsWith("/api/orders/") &&
      pathname.endsWith("/claim")
    ) {
      const id = pathname.slice("/api/orders/".length, -"/claim".length);

      // Отметка ставится один раз, чтобы не было повторных уведомлений
      const claimed = await pool.query(
        `UPDATE orders SET claimed_at = NOW()
         WHERE order_id = $1 AND status = 'demo_pending'
           AND claimed_at IS NULL
         RETURNING *`,
        [id]
      );

      const order = claimed.rows[0];

      if (!order) {
        return sendJson(res, 409, {
          success: false,
          error: "Уведомление уже отправлено или заказ не найден"
        });
      }

      try {
        if (!TELEGRAM_CHAT_ID) throw new Error("TELEGRAM_CHAT_ID is missing");

        await sendTelegramMessage(TELEGRAM_CHAT_ID, orderMessage(
          order,
          "💸 Клиент нажал «Я оплатил»",
          "Проверь поступление в банке"
        ));
      } catch (error) {
        console.error("Claim notification:", error.message);
        await pool.query(
          "UPDATE orders SET claimed_at = NULL WHERE order_id = $1",
          [id]
        );

        return sendJson(res, 502, {
          success: false,
          error: "Не удалось отправить уведомление. Напишите в поддержку."
        });
      }

      return sendJson(res, 200, { success: true });
    }

    // Создание платежа ЮKassa
    if (
      req.method === "POST" &&
      pathname.startsWith("/api/orders/") &&
      pathname.endsWith("/pay")
    ) {
      if (!LIVE) {
        return sendJson(res, 503, {
          success: false,
          error: "Оплата не настроена"
        });
      }

      const id = pathname.slice("/api/orders/".length, -"/pay".length);

      const found = await pool.query(
        `SELECT price FROM orders
         WHERE order_id = $1 AND status = 'demo_pending'`,
        [id]
      );

      if (!found.rows.length) {
        return sendJson(res, 404, {
          success: false,
          error: "Заявка не найдена или уже оплачена"
        });
      }

      const payment = await yookassa("", {
        method: "POST",
        headers: { "Idempotence-Key": id },
        body: JSON.stringify({
          amount: {
            value: found.rows[0].price.toFixed(2),
            currency: "RUB"
          },
          capture: true,
          confirmation: {
            type: "redirect",
            return_url: SITE_URL + "/track.html?id=" + encodeURIComponent(id)
          },
          metadata: { order_id: id }
        })
      });

      return sendJson(res, 200, {
        success: true,
        url: payment.confirmation?.confirmation_url
      });
    }

    // Уведомление от ЮKassa
    if (pathname === "/api/yookassa/webhook" && req.method === "POST") {
      if (!LIVE) return sendJson(res, 503, { success: false });

      const body = await readJson(req);
      const paymentId = String(body.object?.id || "");

      if (!/^[a-f0-9-]{36}$/.test(paymentId)) {
        return sendJson(res, 400, { success: false });
      }

      // Перепроверяем платёж в самой ЮKassa
      const payment = await yookassa("/" + paymentId);

      if (payment.status === "succeeded") {
        const paid = await pool.query(
          `UPDATE orders SET status = 'paid'
           WHERE order_id = $1
             AND status = 'demo_pending'
             AND price = $2
           RETURNING *`,
          [payment.metadata?.order_id, Number(payment.amount.value)]
        );

        const order = paid.rows[0];

        if (order) {
          await notifyBoth(order, orderMessage(
            order, "💰 Заказ оплачен", "Оплачен, ожидает пополнения"
          ));
        }
      }

      return sendJson(res, 200, { success: true });
    }

    // Демо-оплата (отключается, когда заданы ключи ЮKassa)
    if (
      DEMO &&
      pathname.startsWith("/api/orders/") &&
      pathname.endsWith("/demo-pay") &&
      req.method === "POST"
    ) {
      const id = pathname
        .slice("/api/orders/".length, -"/demo-pay".length)
        .trim();

      const result = await pool.query(
        `UPDATE orders
         SET status = 'demo_paid'
         WHERE order_id = $1 AND status = 'demo_pending'
         RETURNING order_id, player_id, uc, price, status,
                   telegram_chat_id, created_at`,
        [id]
      );

      if (!result.rows.length) {
        return sendJson(res, 404, {
          success: false,
          error: "Заявка не найдена или уже обработана"
        });
      }

      const order = result.rows[0];

      try {
        await sendTelegramMessage(TELEGRAM_CHAT_ID, orderMessage(
          order, "🧪 Тестовая оплата VechnyyUC", "Тестовая оплата подтверждена"
        ));
      } catch (error) {
        console.error("Payment notification:", error.message);
      }

      return sendJson(res, 200, { success: true, demo: true, order });
    }

    // Завершение заявки администратором
    if (
      pathname.startsWith("/api/admin/orders/") &&
      pathname.endsWith("/complete") &&
      req.method === "POST"
    ) {
      if (!requireAdmin(req, res)) return;

      const id = pathname
        .slice("/api/admin/orders/".length, -"/complete".length)
        .trim();

      const allowed = LIVE ? ["paid"] : ["demo_pending", "demo_paid", "paid"];

      const result = await pool.query(
        `UPDATE orders
         SET status = $2
         WHERE order_id = $1 AND status = ANY($3)
           AND (status = 'paid' OR $4 OR claimed_at IS NOT NULL)
         RETURNING order_id, player_id, uc, price, status,
                   telegram_chat_id, created_at`,
        [id, !DEMO ? "completed" : "demo_completed", allowed, DEMO]
      );

      if (!result.rows.length) {
        return sendJson(res, 404, {
          success: false,
          error: "Заявка не найдена, не оплачена или уже завершена"
        });
      }

      const order = result.rows[0];

      await notifyBoth(order, orderMessage(
        order, "✅ Заявка завершена", "Завершена"
      ));

      return sendJson(res, 200, { success: true, demo: DEMO, order });
    }

    // Получение заявки
    if (pathname.startsWith("/api/orders/") && req.method === "GET") {
      const id = pathname.slice("/api/orders/".length).trim();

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
        demo: DEMO,
        order: result.rows[0]
      });
    }

    // Список заявок администратора
    if (pathname === "/api/admin/orders" && req.method === "GET") {
      if (!requireAdmin(req, res)) return;

      const result = await pool.query(
        `SELECT order_id, player_id, uc, price, status, created_at, claimed_at
         FROM orders
         ORDER BY created_at DESC
         LIMIT 500`
      );

      return sendJson(res, 200, {
        success: true,
        demo: DEMO,
        orders: result.rows
      });
    }

    // Админ-панель
    if (pathname === "/admin" || pathname === "/admin/") {
      if (!requireAdmin(req, res)) return;

      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8"
      });

      return fs.createReadStream(
        path.join(publicDir, "admin.html")
      ).pipe(res);
    }

    if (pathname === "/admin.html") {
      res.writeHead(302, { Location: "/admin" });
      return res.end();
    }

    // Статические файлы
    const relativePath = pathname === "/"
      ? "index.html"
      : pathname.slice(1);

    const file = safeFile(relativePath);

    if (
      !file ||
      !fs.existsSync(file) ||
      !fs.statSync(file).isFile()
    ) {
      res.writeHead(404, {
        "Content-Type": "text/plain; charset=utf-8"
      });

      return res.end("Страница не найдена");
    }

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
      "Content-Type":
        types[path.extname(file).toLowerCase()] ||
        "application/octet-stream"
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
