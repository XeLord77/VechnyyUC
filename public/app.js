
const productsElement = document.getElementById("products");
const profileMessage = document.getElementById("profileMessage");
const myOrdersElement = document.getElementById("myOrders");

const packages = [
  [60, 80],
  [120, 160],
  [325, 430],
  [385, 502],
  [660, 835],
  [720, 915],
  [985, 1256],
  [1320, 1671],
  [1800, 2087],
  [3850, 4174],
  [9900, 10502],
  [11950, 12591],
  [16200, 16834],
  [24300, 25254],
  [32400, 33672],
  [40500, 42991],
  [81000, 84160]
];

function getSavedOrders() {
  try {
    return JSON.parse(localStorage.getItem("vechnyyuc_orders") || "[]");
  } catch {
    return [];
  }
}

function saveOrder(order) {
  const orders = getSavedOrders();
  orders.unshift(order);
  localStorage.setItem("vechnyyuc_orders", JSON.stringify(orders));
}

function renderOrders() {
  const orders = getSavedOrders();

  myOrdersElement.replaceChildren();

  if (!orders.length) {
    myOrdersElement.textContent = "Пока заявок нет.";
    return;
  }

  orders.forEach(order => {
    const row = document.createElement("div");
    row.className = "order-row";

    const title = document.createElement("strong");
    title.textContent = `${order.uc} UC — тестовая заявка`;

    const id = document.createElement("p");
    id.textContent = `Номер: ${order.order_id}`;

    const link = document.createElement("a");
    link.className = "button";
    link.href = `/track.html?id=${encodeURIComponent(order.order_id)}`;
    link.textContent = "Отследить заявку";

    const paymentLink = document.createElement("a");
    paymentLink.className = "button";
    paymentLink.href = `/payment.html?order=${encodeURIComponent(order.order_id)}`;
    paymentLink.textContent = "Тестовая оплата";

    row.append(title, id, paymentLink, link);
    myOrdersElement.append(row);
  });
}

function renderPackages() {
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
      const playerId = document.getElementById("playerId").value.trim();

      if (!/^\d{5,20}$/.test(playerId)) {
        alert("Сначала введи Player ID: от 5 до 20 цифр.");
        document.getElementById("playerId").focus();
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
          throw new Error(data.error || data.message || "Не удалось создать заявку");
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

document.getElementById("saveProfile").addEventListener("click", () => {
  const name = document.getElementById("playerName").value.trim();
  const playerId = document.getElementById("playerId").value.trim();

  if (playerId && !/^\d{5,20}$/.test(playerId)) {
    profileMessage.textContent =
      "Player ID должен содержать от 5 до 20 цифр.";
    return;
  }

  localStorage.setItem(
    "vechnyyuc_profile",
    JSON.stringify({ name, playerId })
  );

  profileMessage.textContent = "Профиль сохранён на этом устройстве.";
});

try {
  const profile = JSON.parse(
    localStorage.getItem("vechnyyuc_profile") || "{}"
  );

  document.getElementById("playerName").value = profile.name || "";
  document.getElementById("playerId").value = profile.playerId || "";
} catch {}

renderPackages();
renderOrders();
