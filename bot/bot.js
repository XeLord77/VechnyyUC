
const https = require("https");

const TOKEN = process.env.BOT_TOKEN;
const SHOP_URL = "https://vechnyyuc.onrender.com/";

if (!TOKEN) {
  throw new Error("Не задан BOT_TOKEN");
}

function sendMessage(chatId, text) {
  const data = JSON.stringify({
    chat_id: chatId,
    text,
    reply_markup: {
      inline_keyboard: [[
        {
          text: "🛒 ОТКРЫТЬ МАГАЗИН",
          web_app: { url: SHOP_URL }
        }
      ]]
    }
  });

  const req = https.request({
    hostname: "api.telegram.org",
    path: `/bot${TOKEN}/sendMessage`,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(data)
    }
  });

  req.on("error", console.error);
  req.write(data);
  req.end();
}

function getUpdates(offset) {
  const req = https.get(
    `https://api.telegram.org/bot${TOKEN}/getUpdates?timeout=30&offset=${offset}`,
    (res) => {
      let body = "";
      res.on("data", chunk => body += chunk);
      res.on("end", () => {
        try {
          const result = JSON.parse(body);
          if (!result.ok) {
            console.error(result);
            return setTimeout(() => getUpdates(offset), 3000);
          }

          let nextOffset = offset;

          for (const update of result.result) {
            nextOffset = Math.max(nextOffset, update.update_id + 1);

            const message = update.message;
            if (message?.text === "/start") {
              sendMessage(
                message.chat.id,
                "🔥 Добро пожаловать в VechnyyUC!\n\nТвои UC. Твои правила.\n\nНажми кнопку ниже, чтобы открыть магазин."
              );
            }
          }

          getUpdates(nextOffset);
        } catch (error) {
          console.error(error);
          setTimeout(() => getUpdates(offset), 3000);
        }
      });
    }
  );

  req.on("error", (error) => {
    console.error(error);
    setTimeout(() => getUpdates(offset), 3000);
  });
}

getUpdates(0);
