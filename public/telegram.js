
(() => {
  "use strict";

  const TOKEN_KEY = "vechnyyuc_telegram_link";

  function addTelegramPanel() {
    const account = document.getElementById("account");
    const panel = account?.querySelector(".panel");

    if (!panel || document.getElementById("telegramConnect")) return;

    const section = document.createElement("section");
    section.id = "telegramConnect";
    section.style.cssText =
      "margin:18px 0;padding:18px;border:1px solid #444;border-radius:15px;background:#171717";

    section.innerHTML = `
      <h3>✈️ Уведомления Telegram</h3>
      <p id="telegramStatus" style="color:#aaa">
        Telegram пока не подключён.
      </p>
      <button type="button" class="button" id="telegramConnectButton">
        Подключить Telegram
      </button>
      <p id="telegramLinkArea"></p>
    `;

    panel.append(section);

    const status = section.querySelector("#telegramStatus");
    const button = section.querySelector("#telegramConnectButton");
    const linkArea = section.querySelector("#telegramLinkArea");

    let checking = false;
    let timer = null;

    async function checkLink(token) {
      if (checking) return false;
      checking = true;

      try {
        const response = await fetch(
          `/api/telegram/link/${encodeURIComponent(token)}`,
          { cache: "no-store" }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.error || "Ошибка проверки подключения.");
        }

        if (data.linked) {
          status.textContent =
            "✅ Telegram успешно подключён! Уведомления будут приходить в бот.";

          button.textContent = "Telegram подключён";
          button.disabled = true;

          linkArea.replaceChildren();

          if (timer) clearInterval(timer);

          return true;
        }

        status.textContent =
          "Открой Telegram по ссылке и нажми Start.";

        return false;
      } catch (error) {
        status.textContent = error.message;
        return false;
      } finally {
        checking = false;
      }
    }

    const savedToken = localStorage.getItem(TOKEN_KEY);

    if (savedToken) {
      button.disabled = true;
      button.textContent = "Проверяем подключение...";

      checkLink(savedToken).then(linked => {
        if (!linked) {
          button.disabled = false;
          button.textContent = "Проверить подключение";
          timer = setInterval(() => checkLink(savedToken), 3000);
        }
      });
    }

    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = "Создаём ссылку...";
      status.textContent = "Подготовка подключения...";

      try {
        const response = await fetch("/api/telegram/link", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}"
        });

        const data = await response.json();

        if (!response.ok || !data.success || !data.token || !data.link) {
          throw new Error(data.error || "Не удалось создать ссылку.");
        }

        localStorage.setItem(TOKEN_KEY, data.token);

        const link = document.createElement("a");
        link.href = data.link;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className = "button";
        link.textContent = "Открыть Telegram и нажать Start";

        linkArea.replaceChildren(link);

        status.textContent =
          "После нажатия Start вернись на сайт. Подключение проверится автоматически.";

        button.textContent = "Ожидаем подключения";

        timer = setInterval(() => checkLink(data.token), 3000);

      } catch (error) {
        status.textContent = error.message;
        button.disabled = false;
        button.textContent = "Повторить";
      }
    });
  }

  // Добавляем токен Telegram к запросу создания заявки.
  const originalFetch = window.fetch.bind(window);

  window.fetch = (input, init = {}) => {
    const url = typeof input === "string"
      ? input
      : input?.url || "";

    if (
      url === "/api/orders" &&
      init.method === "POST" &&
      typeof init.body === "string"
    ) {
      try {
        const body = JSON.parse(init.body);

        body.telegramLinkToken =
          localStorage.getItem(TOKEN_KEY) || "";

        init = {
          ...init,
          body: JSON.stringify(body)
        };
      } catch (_) {
        // Оставляем исходный запрос без изменений.
      }
    }

    return originalFetch(input, init);
  };

  function start() {
    addTelegramPanel();

    if (!document.getElementById("telegramConnect")) {
      const observer = new MutationObserver(() => {
        addTelegramPanel();

        if (document.getElementById("telegramConnect")) {
          observer.disconnect();
        }
      });

      observer.observe(document.body, {
        childList: true,
        subtree: true
      });

      setTimeout(() => observer.disconnect(), 15000);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
