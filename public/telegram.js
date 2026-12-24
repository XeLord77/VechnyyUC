
"use strict";

(() => {
  const TOKEN_KEY = "vechnyyuc_telegram_link";
  const panelId = "vechnyyuc-telegram-panel";

  function createPanel() {
    if (document.getElementById(panelId)) return;

    const account = document.getElementById("account");
    const parent = account?.querySelector(".panel");

    if (!parent) return;

    const panel = document.createElement("section");
    panel.id = panelId;

    panel.style.cssText = `
      margin: 18px 0;
      padding: 18px;
      border-radius: 16px;
      background: linear-gradient(135deg,#172b48,#172033);
      border: 1px solid #2999e9;
      color: white;
    `;

    panel.innerHTML = `
      <div style="font-size:19px;font-weight:700;margin-bottom:10px">
        🔔 Telegram-уведомления
      </div>

      <p style="line-height:1.5;color:#d4e5f7">
        Подключи Telegram, чтобы получать уведомления о создании
        и завершении своих тестовых заказов.
      </p>

      <button id="vechnyyuc-connect-telegram"
        style="
          width:100%;
          padding:14px;
          border:0;
          border-radius:10px;
          background:#2488e8;
          color:white;
          font-weight:700;
          font-size:15px;
          cursor:pointer;
        ">
        Подключить уведомления
      </button>

      <div id="vechnyyuc-telegram-message"
        style="margin-top:12px;font-size:14px;line-height:1.5">
      </div>
    `;

    parent.appendChild(panel);

    document
      .getElementById("vechnyyuc-connect-telegram")
      .addEventListener("click", connectTelegram);
  }

  function showMessage(message, color) {
    const element = document.getElementById(
      "vechnyyuc-telegram-message"
    );

    if (!element) return;

    element.textContent = message;
    element.style.color = color || "#ffffff";
  }

  async function checkConnection() {
    const token = localStorage.getItem(TOKEN_KEY);

    if (!token) {
      createPanel();
      return false;
    }

    try {
      const response = await fetch(
        "/api/telegram/link/" + encodeURIComponent(token),
        { cache: "no-store" }
      );

      const data = await response.json();

      if (data.success && data.linked) {
        localStorage.removeItem(TOKEN_KEY);

        document.getElementById(panelId)?.remove();

        return true;
      }

      createPanel();
      return false;

    } catch (error) {
      console.error("Telegram status error:", error);
      createPanel();
      return false;
    }
  }

  async function connectTelegram() {
    const button = document.getElementById(
      "vechnyyuc-connect-telegram"
    );

    if (button) button.disabled = true;

    showMessage("Создаём ссылку для подключения...", "#b9d9ff");

    try {
      const response = await fetch("/api/telegram/link", {
        method: "POST"
      });

      const data = await response.json();

      if (!data.success || !data.link || !data.token) {
        throw new Error(data.error || "Не удалось создать ссылку");
      }

      localStorage.setItem(TOKEN_KEY, data.token);

      showMessage(
        "Ссылка создана. Сейчас откроется Telegram. Нажми Start.",
        "#b9d9ff"
      );

      window.location.href = data.link;

    } catch (error) {
      showMessage(error.message, "#ff9999");

      if (button) button.disabled = false;
    }
  }

  // Добавляем токен привязки в запрос создания заказа.
  const originalFetch = window.fetch.bind(window);

  window.fetch = function(input, init = {}) {
    const url = typeof input === "string" ? input : input.url;
    const method = (
      init.method ||
      (typeof input !== "string" && input.method) ||
      "GET"
    ).toUpperCase();

    if (url === "/api/orders" && method === "POST") {
      try {
        const originalBody = init.body ||
          (typeof input !== "string" ? null : null);

        if (typeof originalBody === "string") {
          const body = JSON.parse(originalBody);
          const token = localStorage.getItem(TOKEN_KEY);

          if (token) {
            body.telegramLinkToken = token;
            init = {
              ...init,
              body: JSON.stringify(body)
            };
          }
        }
      } catch (error) {
        console.error("Telegram order link error:", error);
      }
    }

    return originalFetch(input, init);
  };

  function start() {
    checkConnection();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
