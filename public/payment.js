
const orderIdElement = document.getElementById("orderId");
const orderUCElement = document.getElementById("orderUC");
const orderPriceElement = document.getElementById("orderPrice");
const payButton = document.getElementById("payButton");
const paymentMessage = document.getElementById("paymentMessage");

const params = new URLSearchParams(window.location.search);
const orderId = params.get("order");

let currentOrder = null;
let paymentInProgress = false;

const methods = {
  card: "Банковская карта (демо)",
  sbp: "СБП (демо)",
  other: "Другой способ (демо)"
};

async function loadOrder() {
  if (!orderId) {
    orderIdElement.textContent = "Номер заказа отсутствует";
    paymentMessage.textContent = "Откройте страницу оплаты из заказа.";
    return;
  }

  try {
    const response = await fetch(
      `/api/orders/${encodeURIComponent(orderId)}`
    );

    const data = await response.json();

    if (!response.ok || !data.order) {
      throw new Error("Заказ не найден");
    }

    currentOrder = data.order;

    orderIdElement.textContent = currentOrder.order_id;
    orderUCElement.textContent = `${currentOrder.uc} UC`;
    orderPriceElement.textContent = `${currentOrder.price} ₽`;

    if (currentOrder.status === "demo_paid") {
      paymentMessage.textContent = "Тестовая оплата уже подтверждена.";
      return;
    }

    if (currentOrder.status !== "demo_pending") {
      paymentMessage.textContent = "Этот заказ нельзя оплатить.";
      return;
    }

    payButton.disabled = false;
  } catch (error) {
    paymentMessage.textContent = error.message;
  }
}

payButton.addEventListener("click", async () => {
  if (!currentOrder || paymentInProgress) return;

  const selectedMethod = document.querySelector(
    'input[name="paymentMethod"]:checked'
  );

  if (!selectedMethod) {
    paymentMessage.textContent = "Выберите способ оплаты.";
    return;
  }

  paymentInProgress = true;
  payButton.disabled = true;
  payButton.textContent = "Обработка тестового платежа...";

  try {
    const response = await fetch(
      `/api/orders/${encodeURIComponent(orderId)}/demo-pay`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          method: methods[selectedMethod.value]
        })
      }
    );

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || "Не удалось обработать платёж");
    }

    paymentMessage.textContent =
      "Тестовая оплата подтверждена! Реальные деньги не списаны, UC не выданы.";

    payButton.textContent = "Тестовая оплата завершена";
  } catch (error) {
    paymentMessage.textContent = error.message;
    payButton.disabled = false;
    payButton.textContent = "Повторить тестовую оплату";
  } finally {
    paymentInProgress = false;
  }
});

loadOrder();
