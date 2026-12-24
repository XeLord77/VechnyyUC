
document.addEventListener("DOMContentLoaded", function () {

  const productsList = [
    { uc: 60, price: 80 },
    { uc: 120, price: 160 },
    { uc: 325, price: 430 },
    { uc: 385, price: 502 },
    { uc: 660, price: 835 },
    { uc: 720, price: 915 },
    { uc: 985, price: 1256 },
    { uc: 1320, price: 1671 },
    { uc: 1800, price: 2087 },
    { uc: 3850, price: 4174 },
    { uc: 9900, price: 10502 },
    { uc: 11950, price: 12591 },
    { uc: 16200, price: 16834 },
    { uc: 24300, price: 25254 },
    { uc: 32400, price: 33672 },
    { uc: 40500, price: 42991 },
    { uc: 81000, price: 84160 }
  ];

  const $ = id => document.getElementById(id);

  const products = $("products");
  const playerNameInput = $("playerName");
  const playerIdInput = $("accountPlayerId");
  const checkButton = $("checkPlayerId");
  const playerIdStatus = $("playerIdStatus");
  const saveButton = $("saveAccount");
  const accountMessage = $("accountMessage");
  const profileHeading = $("profileHeading");

  // Проверка наличия элементов
  if (
    !products || !playerNameInput || !playerIdInput ||
    !checkButton || !playerIdStatus || !saveButton
  ) {
    console.error("VechnyyUC: не найдены элементы страницы.");
    return;
  }

  function readOrders() {
    try {
      const orders = JSON.parse(
        localStorage.getItem("vechnyyuc_demo_orders") || "[]"
      );
      return Array.isArray(orders) ? orders : [];
    } catch {
      return [];
    }
  }

  function isValidPlayerId(id) {
    return /^\d{5,20}$/.test(id);
  }

  // КАТАЛОГ
  products.innerHTML = productsList.map((product, index) => `
    <article class="product">
      <div class="tag">PUBG MOBILE</div>
      <div class="uc">${product.uc.toLocaleString("ru-RU")} UC</div>
      <p>Демонстрационный пакет UC</p>
      <div class="price">${product.price.toLocaleString("ru-RU")} ₽</div>
      <button class="buy-button" type="button" data-index="${index}">
        Тестовая заявка
      </button>
    </article>
  `).join("");

  // ПРОФИЛЬ
  function updateProfileHeading() {
    profileHeading.textContent =
      playerNameInput.value.trim() || "Мой профиль";
  }

  function loadAccount() {
    playerNameInput.value =
      localStorage.getItem("vechnyyuc_name") || "";

    playerIdInput.value =
      localStorage.getItem("vechnyyuc_player_id") || "";

    updateProfileHeading();
    renderAccountHistory();
  }

  // ПРОВЕРКА ID
  checkButton.addEventListener("click", function (event) {
    event.preventDefault();

    const playerId = playerIdInput.value.trim();

    if (!playerId) {
      playerIdStatus.textContent =
        "❌ Сначала введи игровой ID.";
      return;
    }

    if (!isValidPlayerId(playerId)) {
      playerIdStatus.textContent =
        "❌ ID должен содержать от 5 до 20 цифр.";
      return;
    }

    playerIdStatus.textContent =
      "✅ Формат ID корректный. Существование аккаунта PUBG пока не подтверждено.";
  });

  playerIdInput.addEventListener("input", function () {
    playerIdStatus.textContent = "";
  });

  // СОХРАНЕНИЕ ПРОФИЛЯ
  saveButton.addEventListener("click", function (event) {
    event.preventDefault();

    const name = playerNameInput.value.trim();
    const playerId = playerIdInput.value.trim();

    if (!name) {
      accountMessage.textContent = "Введи имя игрока.";
      return;
    }

    if (!isValidPlayerId(playerId)) {
      accountMessage.textContent =
        "Player ID должен содержать от 5 до 20 цифр.";
      return;
    }

    localStorage.setItem("vechnyyuc_name", name);
    localStorage.setItem("vechnyyuc_player_id", playerId);

    updateProfileHeading();

    accountMessage.textContent =
      "Профиль сохранён в этом браузере!";
  });

  // ИСТОРИЯ ЗАЯВОК
  function renderAccountHistory() {
    const history = $("accountHistory");
    const orders = readOrders();

    $("accountOrders").textContent = orders.length;
    history.replaceChildren();

    if (orders.length === 0) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "Пока тестовых заявок нет.";
      history.appendChild(empty);
      return;
    }

    orders.slice().reverse().forEach(order => {
      const item = document.createElement("div");
      item.className = "account-history-item";

      const title = document.createElement("strong");
      title.textContent =
        Number(order.uc).toLocaleString("ru-RU") + " UC";

      const status = document.createElement("p");
      status.textContent = "Статус: тестовая заявка";

      const id = document.createElement("p");
      id.textContent = "Player ID: " + order.playerId;

      const date = document.createElement("p");
      date.textContent = "Дата: " + order.date;

      item.append(title, status, id, date);
      history.appendChild(item);
    });
  }

  // ТЕСТОВЫЕ ЗАЯВКИ
  products.addEventListener("click", function (event) {
    const button = event.target.closest(".buy-button");

    if (!button) return;

    const product = productsList[Number(button.dataset.index)];

    if (!product) return;

    const playerId =
      localStorage.getItem("vechnyyuc_player_id") || "";

    if (!isValidPlayerId(playerId)) {
      accountMessage.textContent =
        "Сначала добавь корректный Player ID.";

      $("account").scrollIntoView({
        behavior: "smooth",
        block: "start"
      });

      playerIdInput.focus({ preventScroll: true });
      return;
    }

    const orders = readOrders();

    orders.push({
      uc: product.uc,
      playerId,
      date: new Date().toLocaleString("ru-RU")
    });

    localStorage.setItem(
      "vechnyyuc_demo_orders",
      JSON.stringify(orders.slice(-30))
    );

    renderAccountHistory();

    button.textContent = "Заявка создана";

    accountMessage.textContent =
      "Тестовая заявка создана. Реальное пополнение не выполняется.";

    $("account").scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  });

  // ЗАГРУЗКА
  loadAccount();

  console.log("VechnyyUC: приложение загружено.");
});
