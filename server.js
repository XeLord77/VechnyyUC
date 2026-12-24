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

// Только демонстрационный режим.
// Реальные платежи и выдача UC отключены.
const LIVE = false;
const MANUAL_SBP = false;
const DEMO = true;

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

// Цены из исходного server.js
const packages = {
  60: 85,
  120: 165,
  325: 435,
  385: 507,
  660: 840,
  720: 920,
  985: 1261,
  1320: 1676,
  1800: 2092,
  3850: 4179,
  9900: 10507,
  11950: 12596,
  16200: 16839,
  24300: 25259,
  32400: 33677,
  40500: 42996,
  81000: 84165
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

  return (
    crypto.timingSafeEqual(hash(user), hash(ADMIN_USER)) &&
    crypto.timingSafeEqual(hash(password), hash(ADMIN_PASSWORD))
  );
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

async function sendTelegramMessage(chatId, message, replyMarkup) {
  if (!chatId) return;

  const data = {
    chat_id: chatId,
    text: message
  };

  if (replyMarkup) {
    data.reply_markup = replyMarkup;
  }

  return telegramRequest("sendMessage", data);
}
async function setupBotCommands() {
  return telegramRequest("setMyCommands", {
    commands: [
      {
        command: "start",
        description: "🚀 Открыть главное меню"
      }
    ]
  });
}
async function notifyBoth(order, message) {
  const chatIds = new Set(
    [TELEGRAM_CHAT_ID, order.telegram_chat_id]
      .filter(Boolean)
      .map(String)
  );

  for (const chatId of chatIds) {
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
    `Статус: ${status}\n\n` +
    "Это демонстрационная заявка. Реальные деньги не списываются, UC не выдаются."
  );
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
    ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS telegram_links (
      token TEXT PRIMARY KEY,
      chat_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      linked_at TIMESTAMPTZ
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS telegram_bot_sessions (
      chat_id TEXT PRIMARY KEY,
      state TEXT NOT NULL DEFAULT 'menu',
      cart JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  console.log("Database ready");
}

async function getBotSession(chatId) {
  const result = await pool.query(
    `INSERT INTO telegram_bot_sessions (chat_id)
     VALUES ($1)
     ON CONFLICT (chat_id) DO UPDATE
     SET updated_at = NOW()
     RETURNING *`,
    [String(chatId)]
  );

  return result.rows[0];
}

async function saveBotSession(chatId, state, cart) {
  await pool.query(
    `INSERT INTO telegram_bot_sessions (chat_id, state, cart)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (chat_id) DO UPDATE
     SET state = $2, cart = $3::jsonb, updated_at = NOW()`,
    [String(chatId), state, JSON.stringify(cart)]
  );
}

async function botMenu(chatId) {
  const session = await getBotSession(chatId);
  await saveBotSession(chatId, "menu", session.cart);

  return telegramRequest("sendMessage", {
    chat_id: chatId,
    text:
      "🎮 VechnyyUC\n\n" +
      "Добро пожаловать!\n" +
      "Выбери нужный раздел.\n\n" +
      "Все заказы демонстрационные.",
    reply_markup: {
      inline_keyboard: [
        [{ text: "📦 Каталог UC", callback_data: "catalog" }],
        [{ text: "🛒 Корзина", callback_data: "cart" }],
        [{ text: "📋 Мои заказы", callback_data: "orders" }],
        [{ text: "💬 Поддержка", url: "https://t.me/TERRORiST_MILF" }]
      ]
    }
  });
}

async function botCatalog(chatId) {
  const buttons = Object.entries(packages).map(([uc, price]) => [{
    text: `${uc} UC — ${price} ₽`,
    callback_data: `add:${uc}`
  }]);

  buttons.push([{ text: "🛒 Корзина", callback_data: "cart" }]);
  buttons.push([{ text: "⬅️ Главное меню", callback_data: "menu" }]);

  return telegramRequest("sendMessage", {
    chat_id: chatId,
    text: "📦 Каталог UC\n\nВыбери пакет:",
    reply_markup: { inline_keyboard: buttons }
  });
}

async function botCart(chatId) {
  const session = await getBotSession(chatId);
  const cart = Array.isArray(session.cart) ? session.cart : [];

  if (!cart.length) {
    return telegramRequest("sendMessage", {
      chat_id: chatId,
      text: "🛒 Корзина пока пустая.",
      reply_markup: {
        inline_keyboard: [
          [{ text: "📦 Открыть каталог", callback_data: "catalog" }],
          [{ text: "⬅️ Главное меню", callback_data: "menu" }]
        ]
      }
    });
  }

  let totalUC = 0;
  let totalPrice = 0;
  const lines = [];
  const buttons = [];

  for (const item of cart) {
    const uc = Number(item.uc);
    const quantity = Number(item.quantity);

    if (
      !Object.prototype.hasOwnProperty.call(packages, uc) ||
      !Number.isInteger(quantity) ||
      quantity < 1
    ) continue;

    totalUC += uc * quantity;
    totalPrice += packages[uc] * quantity;

    lines.push(`${uc} UC × ${quantity} — ${packages[uc] * quantity} ₽`);

    buttons.push([{
      text: `❌ Удалить ${uc} UC`,
      callback_data: `remove:${uc}`
    }]);
  }

  lines.push("");
  lines.push(`Всего: ${totalUC} UC`);
  lines.push(`Сумма: ${totalPrice} ₽`);

  buttons.push([{ text: "✅ Оформить тестовый заказ", callback_data: "checkout" }]);
  buttons.push([{ text: "📦 Добавить ещё", callback_data: "catalog" }]);
  buttons.push([{ text: "⬅️ Главное меню", callback_data: "menu" }]);

  return telegramRequest("sendMessage", {
    chat_id: chatId,
    text:
      "🛒 Твоя корзина:\n\n" +
      lines.join("\n") +
      "\n\nДемо-режим: оплата и выдача UC не выполняются.",
    reply_markup: { inline_keyboard: buttons }
  });
}
async function botOrders(chatId) {
  const result = await pool.query(
    `SELECT order_id, player_id, uc, price, status, created_at
     FROM orders
     WHERE telegram_chat_id = $1
     ORDER BY created_at DESC
     LIMIT 10`,
    [String(chatId)]
  );

  if (!result.rows.length) {
    return sendTelegramMessage(chatId, "📋 У тебя пока нет заказов.");
  }

  const lines = result.rows.map(order =>
    `Заказ: ${order.order_id}\n` +
    `Player ID: ${order.player_id}\n` +
    `${order.uc} UC — ${order.price} ₽\n` +
    `Статус: ${order.status}`
  );

  return sendTelegramMessage(
    chatId,
    "📋 Последние заказы:\n\n" + lines.join("\n\n")
  );
}

async function handleBotCallback(query) {
  const chatId = query.message?.chat?.id;
  const data = query.data || "";

  if (!chatId) return;

  await telegramRequest("answerCallbackQuery", {
    callback_query_id: query.id
  });

  if (data === "menu") return botMenu(chatId);
  if (data === "catalog") {
  console.log("CATALOG: opening", chatId);

  try {
    await botCatalog(chatId);
    console.log("CATALOG: opened successfully");
  } catch (error) {
    console.error("CATALOG ERROR:", error.stack || error.message);

    await sendTelegramMessage(
      chatId,
      "Ошибка открытия каталога. Посмотри журнал сервера."
    );
  }

  return;
}
  if (data === "cart") return botCart(chatId);
  if (data === "orders") return botOrders(chatId);

  if (data.startsWith("add:")) {
    const uc = Number(data.slice(4));

    if (!Object.prototype.hasOwnProperty.call(packages, uc)) return;

    const session = await getBotSession(chatId);
    const cart = Array.isArray(session.cart) ? session.cart : [];
    const item = cart.find(entry => Number(entry.uc) === uc);

    if (item) {
      item.quantity += 1;
    } else {
      cart.push({ uc, quantity: 1 });
    }

    await saveBotSession(chatId, "menu", cart);

    return sendTelegramMessage(
      chatId,
      `✅ Пакет ${uc} UC добавлен в корзину.`,
      {
        inline_keyboard: [
          [{ text: "🛒 Открыть корзину", callback_data: "cart" }],
          [{ text: "📦 Продолжить выбор", callback_data: "catalog" }]
        ]
      }
    );
  }

  if (data.startsWith("remove:")) {
    const uc = Number(data.slice(7));
    const session = await getBotSession(chatId);

    const cart = (Array.isArray(session.cart) ? session.cart : [])
      .filter(item => Number(item.uc) !== uc);

    await saveBotSession(chatId, "menu", cart);
    return botCart(chatId);
  }

  if (data === "checkout") {
    const session = await getBotSession(chatId);
    const cart = Array.isArray(session.cart) ? session.cart : [];

    if (!cart.length) {
      return sendTelegramMessage(
        chatId,
        "Корзина пуста. Сначала выбери пакет."
      );
    }

    await saveBotSession(chatId, "awaiting_player_id", cart);

    return sendTelegramMessage(
      chatId,
      "✏️ Введи свой Player ID.\n\n" +
      "Отправь только цифры — от 5 до 20 символов.\n" +
      "Это будет тестовая заявка. UC не выдаются."
    );
  }

  if (data.startsWith("demo:")) {
    const orderId = data.slice(5);

    const result = await pool.query(
      `UPDATE orders
       SET status = 'demo_paid'
       WHERE order_id = $1
         AND telegram_chat_id = $2
         AND status = 'demo_pending'
       RETURNING order_id, player_id, uc, price, status, telegram_chat_id`,
      [orderId, String(chatId)]
    );

    if (!result.rows.length) {
      return sendTelegramMessage(
        chatId,
        "Тестовая заявка не найдена или уже обработана."
      );
    }

    const order = result.rows[0];

    await sendTelegramMessage(
      chatId,
      `🧪 Тестовый сценарий завершён!\n\n` +
      `Заказ: ${order.order_id}\n` +
      `Статус: demo_paid\n\n` +
      `Реальная оплата не производилась. UC не выдавались.`
    );

    await notifyBoth(
      order,
      orderMessage(
        order,
        "🧪 Тестовая оплата в боте",
        "Тестовая оплата подтверждена"
      )
    );
  }
}

async function handleBotText(message) {
  const chatId = message.chat?.id;
  const text = String(message.text || "").trim();

  if (!chatId || text.startsWith("/")) return;

  const session = await getBotSession(chatId);

  if (session.state !== "awaiting_player_id") {
    return sendTelegramMessage(
      chatId,
      "Открой меню командой /start и выбери нужный раздел."
    );
  }

  if (!/^\d{5,20}$/.test(text)) {
    return sendTelegramMessage(
      chatId,
      "❌ Неверный формат. Player ID должен содержать от 5 до 20 цифр. Попробуй ещё раз."
    );
  }

  const cart = Array.isArray(session.cart) ? session.cart : [];

  let totalUC = 0;
  let totalPrice = 0;
  const validItems = [];

  for (const item of cart) {
    const uc = Number(item.uc);
    const quantity = Number(item.quantity);

    if (
      !Object.prototype.hasOwnProperty.call(packages, uc) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 50
    ) {
      continue;
    }

    totalUC += uc * quantity;
    totalPrice += packages[uc] * quantity;

    validItems.push({
      uc,
      quantity,
      price: packages[uc]
    });
  }

  if (!validItems.length) {
    await saveBotSession(chatId, "menu", []);

    return sendTelegramMessage(
      chatId,
      "Корзина пуста. Открой каталог и выбери пакет."
    );
  }

  const orderId = crypto.randomUUID();

  const result = await pool.query(
    `INSERT INTO orders
      (order_id, player_id, uc, price, status, telegram_chat_id, items)
     VALUES ($1, $2, $3, $4, 'demo_pending', $5, $6::jsonb)
     RETURNING order_id, player_id, uc, price, status, telegram_chat_id`,
    [
      orderId,
      text,
      totalUC,
      totalPrice,
      String(chatId),
      JSON.stringify(validItems)
    ]
  );

  const order = result.rows[0];

  await saveBotSession(chatId, "menu", []);

  await notifyBoth(
    order,
    orderMessage(
      order,
      "🧪 Новая тестовая заявка из Telegram",
      "Создана"
    )
  );

  return telegramRequest("sendMessage", {
    chat_id: chatId,
    text:
      `✅ Тестовая заявка создана!\n\n` +
      `Номер: ${order.order_id}\n` +
      `Player ID: ${order.player_id}\n` +
      `Количество: ${order.uc} UC\n` +
      `Сумма: ${order.price} ₽\n` +
      `Статус: demo_pending\n\n` +
      `Это демонстрация. Реальные деньги не списываются, UC не выдаются.`,
    reply_markup: {
      inline_keyboard: [
        [{
          text: "🧪 Проверить демо-оплату",
          callback_data: `demo:${order.order_id}`
        }],
        [{ text: "📋 Мои заказы", callback_data: "orders" }],
        [{ text: "🏠 Главное меню", callback_data: "menu" }]
      ]
    }
  });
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

    // Telegram Webhook
    if (pathname === "/api/telegram/webhook" && req.method === "POST") {
      if (
        !TELEGRAM_WEBHOOK_SECRET ||
        req.headers["x-telegram-bot-api-secret-token"] !==
          TELEGRAM_WEBHOOK_SECRET
      ) {
        return sendJson(res, 403, { success: false });
      }

      const update = await readJson(req);

      if (update.callback_query) {
        console.log("BOT BUTTON PRESSED:", update.callback_query.data);
        
        try {
          await handleBotCallback(update.callback_query);
        } catch (error) {
          console.error("Telegram callback error:", error.message);
        }

        return sendJson(res, 200, { success: true });
      }

      const message = update.message;
      const text = message?.text || "";
      const chatId = message?.chat?.id;

      if (chatId && text.startsWith("/start")) {
        const parts = text.split(/\s+/);
        const token = parts[1] || "";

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
              ? "✅ Telegram успешно подключён к VechnyyUC!"
              : "Ссылка привязки не найдена. Можно создать новую на сайте."
          );
        }

        await botMenu(chatId);

        return sendJson(res, 200, { success: true });
      }

      if (chatId && text === "/menu") {
        await botMenu(chatId);
        return sendJson(res, 200, { success: true });
      }

      if (chatId && text === "/cancel") {
        const session = await getBotSession(chatId);
        await saveBotSession(chatId, "menu", session.cart);
        await botMenu(chatId);

        return sendJson(res, 200, { success: true });
      }

      if (chatId && text) {
        await handleBotText(message);
      }

      return sendJson(res, 200, { success: true });
    }

    // Настройка Webhook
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
          allowed_updates: ["message", "callback_query"],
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

    // Проверка Webhook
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

    // Создание заявки с сайта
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
        [
          crypto.randomUUID(),
          playerId,
          uc,
          packages[uc],
          telegramChatId
        ]
      );

      const order = result.rows[0];

      await notifyBoth(
        order,
        orderMessage(order, "🧪 Новая тестовая заявка VechnyyUC", "Создана")
      );

      return sendJson(res, 201, {
        success: true,
        demo: true,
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
      const id = pathname.slice(
        "/api/orders/".length,
        -"/claim".length
      );

      const claimed = await pool.query(
        `UPDATE orders SET claimed_at = NOW()
         WHERE order_id = $1
           AND status = 'demo_pending'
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
        if (!TELEGRAM_CHAT_ID) {
          throw new Error("TELEGRAM_CHAT_ID is missing");
        }

        await sendTelegramMessage(
          TELEGRAM_CHAT_ID,
          orderMessage(order, "🧪 Тестовая заявка", "Клиент нажал «Я оплатил»")
        );
      } catch (error) {
        console.error("Claim notification:", error.message);

        await pool.query(
          "UPDATE orders SET claimed_at = NULL WHERE order_id = $1",
          [id]
        );

        return sendJson(res, 502, {
          success: false,
          error: "Не удалось отправить уведомление"
        });
      }

      return sendJson(res, 200, { success: true });
    }

    // Реальные платежи отключены
    if (
      req.method === "POST" &&
      pathname.startsWith("/api/orders/") &&
      pathname.endsWith("/pay")
    ) {
      return sendJson(res, 503, {
        success: false,
        error: "Реальные платежи отключены. Доступен только демо-режим."
      });
    }

    // Демо-оплата с сайта
    if (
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

      await notifyBoth(
        order,
        orderMessage(order, "🧪 Тестовая оплата VechnyyUC", "Тестовая оплата подтверждена")
      );

      return sendJson(res, 200, {
        success: true,
        demo: true,
        order
      });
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

      const result = await pool.query(
        `UPDATE orders
         SET status = 'demo_completed'
         WHERE order_id = $1
           AND status IN ('demo_pending', 'demo_paid')
         RETURNING order_id, player_id, uc, price, status,
                   telegram_chat_id, created_at`,
        [id]
      );

      if (!result.rows.length) {
        return sendJson(res, 404, {
          success: false,
          error: "Заявка не найдена или уже завершена"
        });
      }

      const order = result.rows[0];

      await notifyBoth(
        order,
        orderMessage(order, "✅ Тестовая заявка завершена", "Завершена")
      );

      return sendJson(res, 200, {
        success: true,
        demo: true,
        order
      });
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
        demo: true,
        order: result.rows[0]
      });
    }

    // Заявки администратора
    if (pathname === "/api/admin/orders" && req.method === "GET") {
      if (!requireAdmin(req, res)) return;

      const result = await pool.query(
        `SELECT order_id, player_id, uc, price, status,
                created_at, claimed_at
         FROM orders
         ORDER BY created_at DESC
         LIMIT 500`
      );

      return sendJson(res, 200, {
        success: true,
        demo: true,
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

      setupBotCommands()
        .then(() => {
          console.log("Telegram commands configured");
        })
        .catch(error => {
          console.error(
            "Telegram commands error:",
            error.message
          );
        });
    });
  })
  .catch(error => {
    console.error("Database initialization failed:", error);
    process.exit(1);
  });