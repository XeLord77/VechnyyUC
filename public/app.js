
"use strict";

// ========================================
// VECHNYYUC PRO
// ========================================

const productsElement = document.getElementById("products");
const profileMessage = document.getElementById("profileMessage");
const myOrdersElement = document.getElementById("myOrders");

const PROFILE_KEY = "vechnyyuc_profile";
const ORDERS_KEY = "vechnyyuc_orders";
const REGISTRATION_KEY = "vechnyyuc_registration";

const packages = [
  [60, 85], [120, 165], [325, 435], [385, 507],
  [660, 840], [720, 920], [985, 1261], [1320, 1676],
  [1800, 2092], [3850, 4179], [9900, 10507],
  [11950, 12596], [16200, 16839], [24300, 25259],
  [32400, 33677], [40500, 42996], [81000, 84165]
];

const ranks = [
  { name: "Новичок", icon: "🌱" },
  { name: "Боец", icon: "⚔️" },
  { name: "Ветеран", icon: "🛡️" },
  { name: "Элита", icon: "💎" },
  { name: "Эксперт", icon: "🔥" },
  { name: "Мастер", icon: "🏅" },
  { name: "Легенда", icon: "🌟" },
  { name: "Грандмастер", icon: "🏆" },
  { name: "Мифический", icon: "🐉" },
  { name: "Вечный", icon: "♾️" }
];

// ========================================
// ХРАНЕНИЕ ДАННЫХ
// ========================================

function getSavedOrders() {
  try {
    const orders = JSON.parse(localStorage.getItem(ORDERS_KEY) || "[]");
    return Array.isArray(orders) ? orders : [];
  } catch {
    return [];
  }
}

function saveOrder(order) {
  const orders = getSavedOrders();

  if (!orders.some(item => item.order_id === order.order_id)) {
    orders.unshift(order);
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
  }
}

function getProfile() {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}");
  } catch {
    return {};
  }
}

function getRegistrationDate() {
  let date = localStorage.getItem(REGISTRATION_KEY);

  if (!date) {
    date = new Date().toISOString();
    localStorage.setItem(REGISTRATION_KEY, date);
  }

  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function formatDate(date) {
  return new Date(date).toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  });
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// ========================================
// УРОВНИ
// ========================================

function getPlayerLevel(orderCount) {
  const level = Math.min(100, Math.floor(orderCount / 5) + 1);
  const rank = ranks[Math.floor((level - 1) / 10)];

  const progress = level >= 100
    ? 100
    : ((orderCount % 5) / 5) * 100;

  const remaining = level >= 100 ? 0 : 5 - (orderCount % 5);

  return { level, rank, progress, remaining };
}

// ========================================
// СТИЛИ
// ========================================

function addProStyles() {
  if (document.getElementById("vechnyyProStyles")) return;

  const style = document.createElement("style");
  style.id = "vechnyyProStyles";

  style.textContent = `
    .pro-dashboard {
      display: grid;
      gap: 15px;
      margin: 20px 0;
      min-width: 0;
    }

    .pro-card {
      padding: 22px;
      border-radius: 20px;
      border: 1px solid rgba(255,55,65,.5);
      background:
        radial-gradient(circle at 90% 10%,rgba(255,40,55,.23),transparent 40%),
        linear-gradient(140deg,#251014,#101010 75%);
      box-shadow: 0 10px 35px rgba(0,0,0,.3);
    }

    .pro-top {
      display: flex;
      align-items: center;
      gap: 15px;
    }

    .pro-avatar {
      width: 65px;
      height: 65px;
      flex-shrink: 0;
      display: grid;
      place-items: center;
      border-radius: 19px;
      background: linear-gradient(135deg,#ff4652,#8b101b);
      color: white;
      font-size: 27px;
      font-weight: 900;
    }

    .pro-name {
      font-size: 20px;
      font-weight: 900;
      overflow-wrap: anywhere;
    }

    .pro-label {
      display: inline-block;
      margin-top: 6px;
      padding: 5px 9px;
      border-radius: 7px;
      background: #ff303b22;
      border: 1px solid #ff303b66;
      color: #ff6972;
      font-size: 10px;
      font-weight: 900;
      letter-spacing: 1px;
    }

    .pro-id {
      margin-top: 13px;
      color: #aaa;
      font-size: 13px;
      overflow-wrap: anywhere;
    }

    .pro-id strong {
      color: white;
    }

    .pro-progress-heading {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
    }

    .pro-progress-track {
      height: 10px;
      margin-top: 9px;
      overflow: hidden;
      border-radius: 20px;
      background: #ffffff20;
    }

    .pro-progress-fill {
      height: 100%;
      border-radius: 20px;
      background: linear-gradient(90deg,#ff303b,#ff8790);
      transition: width .5s ease;
    }

    .pro-stats {
      display: grid;
      grid-template-columns: repeat(2,minmax(0,1fr));
      gap: 10px;
    }

    .pro-stat {
      padding: 17px;
      border-radius: 15px;
      background: #151515;
      border: 1px solid #303030;
    }

    .pro-stat-value {
      font-size: 25px;
      font-weight: 900;
      color: #ff4652;
    }

    .pro-stat-label {
      margin-top: 5px;
      color: #999;
      font-size: 12px;
    }

    .pro-achievements {
      padding: 18px;
      background: #151515;
      border: 1px solid #303030;
      border-radius: 16px;
      min-width: 0;
    }

    .pro-achievements h3 {
      margin: 0 0 15px;
    }

    .achievement-list {
      display: grid;
      grid-template-columns: repeat(2,minmax(0,1fr));
      gap: 10px;
    }

    .achievement {
      min-width: 0;
      padding: 13px 10px;
      background: #202020;
      border-radius: 12px;
      border: 1px solid #353535;
      font-size: 12px;
      overflow-wrap: anywhere;
    }

    .achievement.locked {
      opacity: .4;
      filter: grayscale(1);
    }

    .achievement-icon {
      display: block;
      font-size: 24px;
      margin-bottom: 7px;
    }

    .achievement div {
      margin-top: 5px;
      color: #aaa;
    }

    .pro-registration {
      color: #999;
      font-size: 12px;
      text-align: center;
    }

    .order-row {
      margin: 12px 0;
      padding: 15px;
      background: #171717;
      border: 1px solid #333;
      border-radius: 14px;
      overflow-wrap: anywhere;
    }

    .order-row .button {
      display: block;
      width: 100%;
      margin-top: 9px;
      text-align: center;
    }

    .levels-feed {
      display: none;
      margin-top: 15px;
      max-height: 430px;
      overflow-y: auto;
      padding: 5px;
      border-radius: 14px;
      background: #101010;
      overscroll-behavior: contain;
    }

    .levels-feed.open {
      display: block;
    }

    .level-feed-item {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 13px;
      margin-bottom: 8px;
      border-radius: 12px;
      background: #202020;
      border: 1px solid #383838;
    }

    .level-feed-icon {
      width: 42px;
      height: 42px;
      flex-shrink: 0;
      display: grid;
      place-items: center;
      border-radius: 12px;
      background: #333;
      font-size: 22px;
    }

    .level-feed-info {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .level-feed-info span {
      color: #ff6570;
      font-size: 12px;
    }

    .level-feed-info small {
      color: #999;
      font-size: 11px;
    }

    .level-feed-status {
      margin-left: auto;
      font-size: 11px;
      color: #aaa;
      text-align: right;
    }

    .level-locked {
      opacity: .45;
    }

    .level-current {
      border-color: #ff4652;
      background: #35171b;
    }

    .level-current .level-feed-icon {
      background: #a51f2b;
    }

    .levels-toggle {
      width: 100%;
      padding: 13px;
      margin-top: 12px;
      border: 1px solid #ff4652;
      border-radius: 12px;
      background: #251014;
      color: white;
      font-weight: 800;
      cursor: pointer;
    }

    .levels-toggle:active {
      transform: scale(.98);
    }

    @media(max-width:360px) {
      .pro-card { padding: 16px; }
      .pro-name { font-size: 17px; }
      .achievement-list { grid-template-columns: 1fr; }
    }
  `;

  document.head.append(style);
}

// ========================================
// PRO-КАРТОЧКА И ДОСТИЖЕНИЯ
// ========================================

function renderProDashboard() {
  addProStyles();

  const accountSection = document.getElementById("account");
  if (!accountSection) return;

  const panel = accountSection.querySelector(".panel");
  if (!panel) return;

  let dashboard = document.getElementById("proDashboard");
  let extras = document.getElementById("proExtras");

  if (!dashboard) {
    dashboard = document.createElement("div");
    dashboard.id = "proDashboard";
    dashboard.className = "pro-dashboard";
  }

  if (!extras) {
    extras = document.createElement("div");
    extras.id = "proExtras";
    extras.className = "pro-dashboard";
  }

  const profile = getProfile();
  const orders = getSavedOrders();

  const name = profile.name || "Игрок VechnyyUC";
  const playerId = profile.playerId || "Не указан";

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0].toUpperCase())
    .join("") || "V";

  const orderCount = orders.length;
  const { level, rank, progress, remaining } = getPlayerLevel(orderCount);
  const registrationDate = getRegistrationDate();

  // Только PRO-карточка — без достижений и списка уровней
  dashboard.innerHTML = `
    <div class="pro-card">
      <div class="pro-top">
        <div class="pro-avatar">${escapeHTML(initials)}</div>
        <div>
          <div class="pro-name">${escapeHTML(name)}</div>
          <div class="pro-label">VECHNYYUC PRO</div>
        </div>
      </div>

      <div class="pro-id">
        PLAYER ID: <strong>${escapeHTML(playerId)}</strong>
      </div>

      <div class="pro-id">
        РАНГ: <strong>${rank.icon} ${rank.name}</strong>
      </div>

      <div class="pro-id">
        УРОВЕНЬ: <strong>${level} / 100</strong>
      </div>

      <div style="margin-top:20px">
        <div class="pro-progress-heading">
          <strong>Прогресс уровня</strong>
          <strong>${Math.floor(progress)}%</strong>
        </div>

        <div class="pro-progress-track">
          <div class="pro-progress-fill" style="width:${progress}%"></div>
        </div>

        <div style="margin-top:8px;font-size:12px;color:#aaa">
          ${
            level >= 100
              ? "🏆 Максимальный уровень достигнут!"
              : `До уровня ${level + 1} осталось ${remaining} тестовых заявок`
          }
        </div>
      </div>
    </div>
  `;

  // Достижения
  const achievements = [
    { icon: "👋", name: "Первый визит", unlocked: true },
    { icon: "📝", name: "Первая заявка", unlocked: orderCount >= 1 },
    { icon: "🔥", name: "Пять заявок", unlocked: orderCount >= 5 },
    { icon: "💎", name: "Двадцать заявок", unlocked: orderCount >= 20 },
    { icon: "👑", name: "Пятьдесят заявок", unlocked: orderCount >= 50 },
    { icon: "🏆", name: "Сто заявок", unlocked: orderCount >= 100 },
    { icon: "🐉", name: "Двести заявок", unlocked: orderCount >= 200 },
    { icon: "♾️", name: "Вечный", unlocked: level >= 100 }
  ];

  const achievementsHTML = achievements.map(item => `
    <div class="achievement ${item.unlocked ? "" : "locked"}">
      <span class="achievement-icon">${item.icon}</span>
      <strong>${item.name}</strong>
      <div>${item.unlocked ? "Открыто" : "Закрыто"}</div>
    </div>
  `).join("");

  // Все 100 уровней
  const levelsHTML = Array.from({ length: 100 }, (_, index) => {
    const number = index + 1;
    const itemRank = ranks[Math.floor(index / 10)];
    const unlocked = number <= level;
    const current = number === level;

    return `
      <div class="level-feed-item
        ${unlocked ? "level-unlocked" : "level-locked"}
        ${current ? "level-current" : ""}">

        <div class="level-feed-icon">${itemRank.icon}</div>

        <div class="level-feed-info">
          <strong>Уровень ${number}</strong>
          <span>${itemRank.name}</span>
          <small>${(number - 1) * 5} заявок</small>
        </div>

        <div class="level-feed-status">
          ${current ? "Текущий" : unlocked ? "Открыт" : "Закрыт"}
        </div>
      </div>
    `;
  }).join("");

  extras.innerHTML = `
    <div class="pro-achievements">
      <h3>🏆 Мои достижения</h3>

      <div class="achievement-list">
        ${achievementsHTML}
      </div>
    </div>

    <div class="pro-stats">
      <div class="pro-stat">
        <div class="pro-stat-value">${orderCount}</div>
        <div class="pro-stat-label">Тестовые заявки</div>
      </div>

      <div class="pro-stat">
        <div class="pro-stat-value">${level}/100</div>
        <div class="pro-stat-label">Текущий уровень</div>
      </div>
    </div>

    <div class="pro-achievements">
      <h3>⭐ Система уровней</h3>

      <p style="color:#aaa;font-size:13px">
        Твой уровень: ${level} из 100.
        Нажми кнопку, чтобы открыть все уровни.
      </p>

      <button
        type="button"
        class="levels-toggle"
        id="levelsToggle">
        Показать все 100 уровней ▼
      </button>

      <div class="levels-feed" id="levelsFeed">
        ${levelsHTML}
      </div>
    </div>

    <div class="pro-registration">
      Профиль создан ${formatDate(registrationDate)}
    </div>
  `;

  // PRO-карточка перед полями профиля
  panel.prepend(dashboard);

  // Достижения и уровни после полей профиля,
  // но перед заголовком и списком заявок
  const message = document.getElementById("profileMessage");

  if (message) {
    message.insertAdjacentElement("afterend", extras);
  } else {
    dashboard.insertAdjacentElement("afterend", extras);
  }

  const toggle = document.getElementById("levelsToggle");
  const feed = document.getElementById("levelsFeed");

  toggle.addEventListener("click", () => {
    const isOpen = feed.classList.toggle("open");

    toggle.textContent = isOpen
      ? "Скрыть уровни ▲"
      : "Показать все 100 уровней ▼";
  });
}

// ========================================
// ИСТОРИЯ ЗАЯВОК
// ========================================

function renderOrders() {
  if (!myOrdersElement) return;

  const orders = getSavedOrders();
  myOrdersElement.replaceChildren();

  if (!orders.length) {
    myOrdersElement.textContent = "Пока заявок нет.";
    renderProDashboard();
    return;
  }

  orders.forEach(order => {
    const row = document.createElement("div");
    row.className = "order-row";

    const title = document.createElement("strong");
    title.textContent = `${order.uc} UC — тестовая заявка`;

    const id = document.createElement("p");
    id.textContent = `Номер: ${order.order_id}`;

    const paymentLink = document.createElement("a");
    paymentLink.className = "button";
    paymentLink.href =
      `/payment.html?order=${encodeURIComponent(order.order_id)}`;
    paymentLink.textContent = "Тестовая оплата";

    const trackLink = document.createElement("a");
    trackLink.className = "button";
    trackLink.href =
      `/track.html?id=${encodeURIComponent(order.order_id)}`;
    trackLink.textContent = "Отследить заявку";

    row.append(title, id, paymentLink, trackLink);
    myOrdersElement.append(row);
  });

  renderProDashboard();
}

// ========================================
// КАТАЛОГ
// ========================================

function renderPackages() {
  if (!productsElement) return;

  productsElement.replaceChildren();

  packages.forEach(([uc, price]) => {
    const card = document.createElement("article");
    card.className = "product";

    const title = document.createElement("h3");
    title.textContent = `${uc.toLocaleString("ru-RU")} UC`;

    const priceText = document.createElement("p");
    priceText.className = "price";
    priceText.textContent = `${price.toLocaleString("ru-RU")} ₽`;

    const note = document.createElement("p");
    note.textContent = "Демонстрационный пакет";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "button";
    button.textContent = "Создать тестовую заявку";

    button.addEventListener("click", async () => {
      const playerIdElement = document.getElementById("playerId");

      if (!playerIdElement) {
        alert("Поле Player ID не найдено.");
        return;
      }

      const playerId = playerIdElement.value.trim();

      if (!/^\d{5,20}$/.test(playerId)) {
        alert("Введи Player ID: от 5 до 20 цифр.");
        playerIdElement.focus();
        return;
      }

      button.disabled = true;
      button.textContent = "Создание...";

      try {
        const response = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId, uc })
        });

        const data = await response.json();

        if (!response.ok || !data.success || !data.order) {
          throw new Error(
            data.error || data.message || "Не удалось создать заявку"
          );
        }

        saveOrder(data.order);
        renderOrders();

        location.href =
          `/payment.html?order=${encodeURIComponent(data.order.order_id)}`;

      } catch (error) {
        alert(error.message);
        button.disabled = false;
        button.textContent = "Создать тестовую заявку";
      }
    });

    card.append(title, priceText, note, button);
    productsElement.append(card);
  });
}

// ========================================
// СОХРАНЕНИЕ ПРОФИЛЯ
// ========================================

const saveProfileButton = document.getElementById("saveProfile");

if (saveProfileButton) {
  saveProfileButton.addEventListener("click", () => {
    const nameInput = document.getElementById("playerName");
    const idInput = document.getElementById("playerId");

    const name = nameInput ? nameInput.value.trim() : "";
    const playerId = idInput ? idInput.value.trim() : "";

    if (playerId && !/^\d{5,20}$/.test(playerId)) {
      if (profileMessage) {
        profileMessage.textContent =
          "Player ID должен содержать от 5 до 20 цифр.";
      }
      return;
    }

    if (name.length > 30) {
      if (profileMessage) {
        profileMessage.textContent =
          "Имя не должно быть длиннее 30 символов.";
      }
      return;
    }

    localStorage.setItem(
      PROFILE_KEY,
      JSON.stringify({ name, playerId })
    );

    getRegistrationDate();

    if (profileMessage) {
      profileMessage.textContent =
        "Профиль сохранён на этом устройстве.";
    }

    renderProDashboard();
  });
}

// ========================================
// ЗАГРУЗКА ПРОФИЛЯ
// ========================================

const savedProfile = getProfile();

const nameInput = document.getElementById("playerName");
const idInput = document.getElementById("playerId");

if (nameInput) nameInput.value = savedProfile.name || "";
if (idInput) idInput.value = savedProfile.playerId || "";

// ========================================
// ЗАПУСК
// ========================================

getRegistrationDate();
renderPackages();
renderOrders();
renderProDashboard();
