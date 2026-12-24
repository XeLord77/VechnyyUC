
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

const products = document.getElementById("products");

products.innerHTML = productsList.map((product, index) => `
  <article class="product">
    <div class="tag">PUBG MOBILE</div>
    <div class="uc">${product.uc.toLocaleString("ru-RU")} UC</div>
    <p>Пакет UC</p>
    <div class="price">${product.price.toLocaleString("ru-RU")} ₽</div>
    <button class="buy-button" data-index="${index}">
      Тестировать
    </button>
    <div class="order-form" id="order-${index}" hidden>
      <label for="player-${index}">Твой Player ID</label>
      <input
        id="player-${index}"
        type="text"
        inputmode="numeric"
        maxlength="20"
        placeholder="Введи игровой ID"
      >
      <button class="confirm-button" type="button">
        Проверить ID
      </button>
      <p class="order-result" aria-live="polite"></p>
    </div>
  </article>
`).join("");

products.addEventListener("click", (event) => {
  const buyButton = event.target.closest(".buy-button");

  if (buyButton) {
    const form = document.getElementById(
      `order-${buyButton.dataset.index}`
    );

    form.hidden = !form.hidden;
    return;
  }

  const confirmButton = event.target.closest(".confirm-button");

  if (confirmButton) {
    const form = confirmButton.closest(".order-form");
    const input = form.querySelector("input");
    const result = form.querySelector(".order-result");
    const playerId = input.value.trim();

    if (!/^\d+$/.test(playerId)) {
      result.textContent = "Введи числовой Player ID.";
      return;
    }

    result.textContent =
      "Тест пройден! ID введён, но не отправлен на сервер. " +
      "Реальное пополнение UC пока не подключено.";
  }
});
