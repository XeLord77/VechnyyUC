
"use strict";

(() => {
  const TOKEN_KEY = "vechnyyuc_telegram_link";
  const PANEL_ID = "vechnyyuc-telegram-panel";

  let checking = false;
  let connected = false;

  function findAccountHeading() {
    const account = document.getElementById("account") || document;

    const headings = [
      ...account.querySelectorAll("h1, h2, h3, h4, .section-title, .section-heading")
    ];

    return headings.find(element =>
      element.textContent.trim().includes("Личный кабинет")
    );
  }

  function createPanel() {
    if (document.getElementById(PANEL_ID) || connected) return;

    const panel = document.createElement("section");
    panel.id = PANEL_ID;

    panel.style.cssText = `
      width:100%;
      box-sizing:border-box;
      margin:14px 0 20px;
      padding:18px;
      border-radius:16px;
      border:1px solid rgba(75,160,255,.55);
      background:linear-gradient(120deg,#142c4d,#172033);
      color:#fff;
      box-shadow:0 8px 25px rgba(0,0,0,.2);
      position:relative;
      z-index:2;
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
          <div style="font-size:18px;font-weight:800">
            Telegram-уведомления
          </div>
          <div style="font-size:13px;color:#c6d9f1;margin-top:4px">
            Подключи Telegram, чтобы получать уведомления о заказах.
          </div>
        </div>
      </div>

      <button id="vechnyyuc-connect-telegram" style="
        width:100%;
        margin-top:15px;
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

    const heading = findAccountHeading();

    if (heading) {
      heading.insertAdjacentElement("afterend", panel);
    } else {
      const account = document.getElementById("account");
      (account || document.body).prepend(panel);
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

  function showSuccess() {
    connected = true;

    const panel = document.getElementById(PANEL_ID);

    if (!panel) return;

    panel.innerHTML = `
      <div style="
        display:flex;
        align-items:center;
        gap:12px;
        padding:5px;
      ">
        <div style="
          width:44px;
          height:44px;
          flex-shrink:0;
          border-radius:50%;
          background:#168b52;
          display:grid;
          place-items:center;
          color:white;
          font-size:25px;
        ">✓</div>

        <div>
          <div style="font-size:18px;font-weight:800">
            Подключение завершено!
          </div>
          <div style="font-size:13px;color:#c6d9f1;margin-top:4px">
            Telegram успешно привязан к аккаунту.
          </div>
        </div>
      </div>
    `;

    setTimeout(() => {
      panel.remove();
    }, 3000);
  }

  async function checkConnection() {
    if (checking || connected) return;

    const token = localStorage.getItem(TOKEN_KEY);

    if (!token) {
      createPanel();
      return;
    }

    checking = true;

    try {
      const response = await fetch(
        "/api/telegram/link/" + encodeURIComponent(token),
        { cache: "no-store" }
      );

      const data = await response.json();

      if (data.success && data.linked) {
        showSuccess();
      } else {
        createPanel();
      }

    } catch (error) {
      console.error("Telegram connection check:", error);
      createPanel();

    } finally {
      checking = false;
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

  // Добавляем токен привязки при создании заказа.
  const originalFetch = window.fetch.bind(window);

  window.fetch = function(input, init = {}) {
    const url = typeof input === "string" ? input : input.url;

    const method = (
      init.method ||
      (typeof input !== "string" ? input.method : "GET")
    ).toUpperCase();

    if (url === "/api/orders" && method === "POST") {
      try {
        if (typeof init.body === "string") {
          const body = JSON.parse(init.body);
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
        console.error("Telegram order link:", error);
      }
    }

    return originalFetch(input, init);
  };

  // Проверяем подключение после возвращения из Telegram.
  function start() {
    checkConnection();

    // Проверяем статус подключения каждые 3 секунды.
    setInterval(checkConnection, 3000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
