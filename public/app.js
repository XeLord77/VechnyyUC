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

products.innerHTML = productsList.map((product) => `
  <article class="product">
    <div class="tag">PUBG MOBILE</div>
    <div class="uc">${product.uc.toLocaleString("ru-RU")} UC</div>
    <p>Пакет UC</p>
    <div class="price">${product.price.toLocaleString("ru-RU")} ₽</div>
    <button class="buy-button" disabled>Скоро</button>
  </article>
`).join("");
