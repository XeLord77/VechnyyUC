const demoProducts = [
  { uc: 60, price: "Демо" },
  { uc: 325, price: "Демо" },
  { uc: 660, price: "Демо" },
  { uc: 1800, price: "Демо" },
  { uc: 3850, price: "Демо" },
  { uc: 8100, price: "Демо" }
];

const products = document.getElementById("products");
products.innerHTML = demoProducts.map((product) => `
  <article class="product">
    <div class="tag">PUBG MOBILE</div>
    <div class="uc">${product.uc.toLocaleString("ru-RU")} UC</div>
    <p>Демонстрационный пакет</p>
    <div class="price">${product.price}</div>
    <span class="muted">Скоро</span>
  </article>
`).join("");
