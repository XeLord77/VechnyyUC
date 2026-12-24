
const orderIdElement = document.getElementById("orderId");
const orderUCElement = document.getElementById("orderUC");
const orderPriceElement = document.getElementById("orderPrice");
const payButton = document.getElementById("payButton");
const paymentMessage = document.getElementById("paymentMessage");

const orderId = new URLSearchParams(window.location.search).get("order");

function showMessage(message, isError = false) {
  paymentMessage.textContent = message;
  paymentMessage.style.color = isError ? "#ff5555" : "#7ee787";
}

async function loadOrder() {
  if (!orderId) {
    showMessage("Не указан номер заказа.", true);
    return;
  }

  try {
    const response = await fetch(
      `/api/orders/${encodeURIComponent(orderId)}`
    );

    const data = await response.json();

    if (!response.ok || !data.success || !data.order) {
      throw new Error(data.message || "Заказ не найден.");
    }

    const order = data.order;

    orderIdElement.textContent = order.order_id;
    orderUCElement.textContent = order.uc;
    orderPriceElement.textContent = order.price;

    if (order.status === "demo_paid") {
      showMessage("Тестовая оплата этого заказа уже подтверждена.");
      payButton.disabled = true;
      return;
    }

    if (order.status !== "demo_pending") {
      showMessage("Этот заказ сейчас нельзя оплатить в демо-режиме.", true);
      payButton.disabled = true;
      return;
    }

    payButton.disabled = false;
    showMessage("Заказ загружен. Можно провести тестовую оплату.");
  } catch (error) {
    showMessage(error.message || "Не удалось загрузить заказ.", true);
    payButton.disabled = true;
  }
}

payButton.addEventListener("click", async () => {
  if (!orderId) return;

  payButton.disabled = true;
  showMessage("Обрабатываем тестовую оплату...");

  try {
    const response = await fetch(
      `/api/orders/${encodeURIComponent(orderId)}/demo-pay`,
      { method: "POST" }
    );

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || "Не удалось подтвердить тестовую оплату.");
    }

    showMessage(
      "Тестовая оплата подтверждена! Реальные деньги не списаны, UC не выданы."
    );

    payButton.textContent = "Тестовая оплата подтверждена";
  } catch (error) {
    showMessage(error.message || "Произошла ошибка.", true);
    payButton.disabled = false;
  }
});

loadOrder();
