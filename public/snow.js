
(() => {
  function createSnow() {
    if (document.getElementById("snow-layer")) return;

    const layer = document.createElement("div");
    layer.id = "snow-layer";

    Object.assign(layer.style, {
      position: "fixed",
      inset: "0",
      width: "100%",
      height: "100%",
      overflow: "hidden",
      pointerEvents: "none",
      zIndex: "10"
    });

    document.body.appendChild(layer);

    for (let i = 0; i < 65; i++) {
      const flake = document.createElement("span");
      const size = 2 + Math.random() * 4;

      Object.assign(flake.style, {
        position: "absolute",
        top: "-15px",
        left: Math.random() * 100 + "%",
        width: size + "px",
        height: size + "px",
        borderRadius: "50%",
        background: "#fff",
        opacity: String(0.35 + Math.random() * 0.6),
        boxShadow: "0 0 7px rgba(255,255,255,.7)",
        animation: `snowfall ${7 + Math.random() * 12}s linear ${-Math.random() * 15}s infinite`
      });

      layer.appendChild(flake);
    }

    const style = document.createElement("style");
    style.textContent = `
      @keyframes snowfall {
        0% {
          transform: translate3d(0, -20px, 0);
        }
        100% {
          transform: translate3d(45px, 105vh, 0);
        }
      }
    `;

    document.head.appendChild(style);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createSnow);
  } else {
    createSnow();
  }
})();
