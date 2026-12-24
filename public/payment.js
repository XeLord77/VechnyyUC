const orderIdElement = document.getElementById("orderId");
const orderUCElement = document.getElementById("orderUC");
const orderPriceElement = document.getElementById("orderPrice");
const payButton = document.getElementById("payButton");
const paymentMessage = document.getElementById("paymentMessage");

const params = new URLSearchParams(window.location.search);
const orderId = params.get("order");

let currentOrder = null;
let paymentInProgress = false;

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

function post(action) {
  return fetch(
    `/api/orders/${encodeURIComponent(orderId)}/${action}`,
    { method: "POST" }
  );
}

payButton.addEventListener("click", async () => {
  if (!currentOrder || paymentInProgress) return;

  if (!document.querySelector('input[name="paymentMethod"]:checked')) {
    paymentMessage.textContent = "Выберите способ оплаты.";
    return;
  }

  paymentInProgress = true;
  payButton.disabled = true;
  const buttonText = payButton.textContent;
  payButton.textContent = "Обработка...";

  try {
    let response = await post("pay");
    const demo = response.status === 503; // ЮKassa не настроена
    if (demo) response = await post("demo-pay");

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || "Не удалось обработать платёж");
    }

    if (demo) {
      paymentMessage.textContent =
        "Тестовая оплата подтверждена! Реальные деньги не списаны, UC не выданы.";
      payButton.textContent = "Тестовая оплата завершена";
    } else if (data.url) {
      window.location.href = data.url; // страница оплаты ЮKassa
    } else {
      paymentMessage.textContent =
        "Платёж обрабатывается или отменён. Обновите страницу позже. " +
        "Если деньги не списаны, создайте новый заказ.";
      payButton.textContent = buttonText;
    }
  } catch (error) {
    paymentMessage.textContent = error.message;
    payButton.disabled = false;
    payButton.textContent = buttonText;
  } finally {
    paymentInProgress = false;
  }
});

loadOrder();
