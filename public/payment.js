const orderIdElement = document.getElementById("orderId");
const orderUCElement = document.getElementById("orderUC");
const orderPriceElement = document.getElementById("orderPrice");
const payButton = document.getElementById("payButton");
const paymentMessage = document.getElementById("paymentMessage");

const params = new URLSearchParams(window.location.search);
const orderId = params.get("order");

let currentOrder = null;

const statusMessages = {
  demo_paid: "Тестовая оплата уже подтверждена.",
  paid: "Оплата получена! Заказ ожидает пополнения.",
  completed: "Заказ выполнен."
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

    if (currentOrder.status !== "demo_pending") {
      payButton.disabled = true;
      paymentMessage.textContent =
        statusMessages[currentOrder.status] || "Этот заказ нельзя оплатить.";
      return;
    }

    payButton.disabled = false;
  } catch (error) {
    paymentMessage.textContent = error.message;
  }
}

payButton.addEventListener("click", async () => {
  if (!currentOrder) return;
  payButton.disabled = true;
  paymentMessage.textContent = "Отправляем...";

  try {
    const response = await fetch(
      `/api/orders/${encodeURIComponent(orderId)}/claim`,
      { method: "POST" }
    );
    const data = await response.json();

    if (!response.ok) {
      // 409: уведомление уже было отправлено раньше
      if (response.status !== 409) payButton.disabled = false;
      throw new Error(data.error);
    }

    paymentMessage.textContent =
      "Спасибо! Мы проверим поступление. Отправьте чек в поддержку.";
  } catch (error) {
    payButton.disabled = false;
    if (/уже отправлено/.test(error.message)) payButton.disabled = true;
    paymentMessage.textContent = error.message;
  }
});

const copyButton = document.getElementById("copyPhone");

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText("89009659911");
    copyButton.textContent = "Номер скопирован";
  } catch {
    copyButton.textContent = "Номер: 89009659911";
  }
});

loadOrder();
