
"use strict";

(() => {
  const TOKEN_KEY = "vechnyyuc_telegram_link";
  const PANEL_ID = "vechnyyuc-telegram-panel";

  function findTopPosition() {
    return (
      document.querySelector("header") ||
      document.querySelector(".header") ||
      document.querySelector("nav") ||
      document.body
    );
  }

  function createPanel() {
    if (document.getElementById(PANEL_ID)) return;

    const panel = document.createElement("section");
    panel.id = PANEL_ID;

    panel.style.cssText = `
      width: min(100% - 32px, 1100px);
      margin: 18px auto;
      padding: 20px;
      box-sizing: border-box;
      border-radius: 18px;
      border: 1px solid rgba(75,160,255,.55);
      background: linear-gradient(120deg,#142c4d,#172033);
      color: #fff;
      box-shadow: 0 8px 30px rgba(0,0,0,.2);
      position: relative;
      z-index: 5;
    `;

    panel.innerHTML = `
      <div style="display:flex;align-items:center;gap:12px">
        <div style="
          width:44px;height:44px;flex-shrink:0;
          display:grid;place-items:center;
          background:#2488e8;border-radius:13px;
          font-size:23px">
          🔔
        </div>

        <div style="flex:1">
          <div style="font-size:19px;font-weight:800">
            Telegram-уведомления
          </div>
          <div style="font-size:13px;color:#c6d9f1;margin-top:4px">
            Будь в курсе создания и завершения своих тестовых заказов.
          </div>
        </div>
      </div>

      <button id="vechnyyuc-connect-telegram" style="
        width:100%;
        margin-top:16px;
        padding:14px;
        border:0;
        border-radius:11px;
        background:#2488e8;
        color:white;
        font-size:15px;
        font-weight:800;
        cursor:pointer">
        Подключить Telegram
      </button>

      <div id="vechnyyuc-telegram-message"
        style="margin-top:10px;font-size:13px;color:#c6d9f1">
      </div>
    `;

    const header = findTopPosition();

    if (header === document.body) {
      document.body.prepend(panel);
    } else {
      header.insertAdjacentElement("afterend", panel);
    }

    document
      .getElementById("vechnyyuc-connect-telegram")
      .addEventListener("click", connectTelegram);
  }

  function showMessage(message, color = "#c6d9f1") {
    const element = document.getElementById(
      "vechnyyuc-telegram-message"
    );

    if (element) {
      element.textContent = message;
      element.style.color = color;
    }
  }

  async function checkConnection() {
    const token = localStorage.getItem(TOKEN_KEY);

    if (!token) {
      createPanel();
      return;
    }

    try {
      const response = await fetch(
        "/api/telegram/link/" + encodeURIComponent(token),
        { cache: "no-store" }
      );

      const data = await response.json();

      if (data.success && data.linked) {
        localStorage.removeItem(TOKEN_KEY);
        document.getElementById(PANEL_ID)?.remove();
        return;
      }

      createPanel();

    } catch (error) {
      console.error("Telegram connection check:", error);
      createPanel();
    }
  }

  async function connectTelegram() {
    const button = document.getElementById(
      "vechnyyuc-connect-telegram"
    );

    if (button) button.disabled = true;

    showMessage("Создаём ссылку подключения...");

    try {
      const response = await fetch("/api/telegram/link", {
        method: "POST"
      });

      const data = await response.json();

      if (!data.success || !data.token || !data.link) {
        throw new Error(data.error || "Не удалось создать ссылку");
      }

      localStorage.setItem(TOKEN_KEY, data.token);

      showMessage("Открываем Telegram. Нажми Start.");

      window.location.href = data.link;

    } catch (error) {
      showMessage(error.message, "#ff9999");

      if (button) button.disabled = false;
    }
  }

  // Добавляем токен привязки к созданию заказа.
  const originalFetch = window.fetch.bind(window);

  window.fetch = function(input, init = {}) {
    const url = typeof input === "string" ? input : input.url;

    const method = (
      init.method ||
      (typeof input !== "string" ? input.method : "GET")
    ).toUpperCase();

    if (url === "/api/orders" && method === "POST") {
      try {
        const bodySource = init.body;

        if (typeof bodySource === "string") {
          const body = JSON.parse(bodySource);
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
        console.error("Order Telegram link:", error);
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
