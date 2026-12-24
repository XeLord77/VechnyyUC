
(() => {
  function createBackground() {
    if (document.getElementById("animated-background")) return;

    const layer = document.createElement("div");
    layer.id = "animated-background";

    layer.innerHTML = `
      <div class="red-glow glow-one"></div>
      <div class="red-glow glow-two"></div>
      <div class="red-glow glow-three"></div>
    `;

    document.body.prepend(layer);

    const style = document.createElement("style");

    style.textContent = `
      #animated-background {
        position: fixed;
        inset: 0;
        overflow: hidden;
        pointer-events: none;
        z-index: 0;
        background: #090909;
      }

      #animated-background .red-glow {
        position: absolute;
        width: 65vw;
        height: 65vw;
        max-width: 650px;
        max-height: 650px;
        border-radius: 50%;
        filter: blur(100px);
        opacity: .24;
        will-change: transform;
      }

      #animated-background .glow-one {
        background: #d00028;
        top: -25%;
        left: -20%;
        animation: glowMoveOne 13s ease-in-out infinite alternate;
      }

      #animated-background .glow-two {
        background: #850019;
        right: -25%;
        bottom: -30%;
        animation: glowMoveTwo 17s ease-in-out infinite alternate;
      }

      #animated-background .glow-three {
        background: #ff173b;
        width: 35vw;
        height: 35vw;
        top: 35%;
        left: 35%;
        opacity: .12;
        animation: glowMoveThree 11s ease-in-out infinite alternate;
      }

      @keyframes glowMoveOne {
        to { transform: translate(35vw, 25vh) scale(1.2); }
      }

      @keyframes glowMoveTwo {
        to { transform: translate(-30vw, -25vh) scale(1.3); }
      }

      @keyframes glowMoveThree {
        to { transform: translate(20vw, -20vh) scale(1.4); }
      }

      body > *:not(#animated-background) {
        position: relative;
        z-index: 1;
      }

      @media (prefers-reduced-motion: reduce) {
        #animated-background .red-glow {
          animation: none !important;
        }
      }
    `;

    document.head.appendChild(style);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createBackground);
  } else {
    createBackground();
  }
})();
