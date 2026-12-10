/**
 * Troop medallions: a struck bronze coin with a raised, milled rim, an enamel field in the owner's
 * colour and an embossed number. Painted on a canvas once per (number, colour) and cached.
 */
import * as THREE from "three";

const cache = new Map<string, THREE.CanvasTexture>();

export function medallionTexture(n: number, color: string, deep: string): THREE.CanvasTexture {
  const key = `${n}|${color}|${deep}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 128,
    c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const m = S / 2;
  // soft contact shadow
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.beginPath();
  g.ellipse(m + 3, m + 6, 56, 54, 0, 0, Math.PI * 2);
  g.fill();
  // bronze rim, lit from the upper left
  let gr = g.createLinearGradient(10, 10, S - 10, S - 10);
  gr.addColorStop(0, "#fff0b8");
  gr.addColorStop(0.35, "#d9a740");
  gr.addColorStop(0.7, "#8a5a14");
  gr.addColorStop(1, "#4a2e08");
  g.fillStyle = gr;
  g.beginPath();
  g.arc(m, m, 56, 0, Math.PI * 2);
  g.fill();
  // milled edge
  g.strokeStyle = "rgba(60,36,6,0.55)";
  g.lineWidth = 1.2;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    g.beginPath();
    g.moveTo(m + Math.cos(a) * 52, m + Math.sin(a) * 52);
    g.lineTo(m + Math.cos(a) * 56, m + Math.sin(a) * 56);
    g.stroke();
  }
  // inner bevel
  gr = g.createLinearGradient(20, 20, S - 20, S - 20);
  gr.addColorStop(0, "#6b4510");
  gr.addColorStop(1, "#f3d27a");
  g.fillStyle = gr;
  g.beginPath();
  g.arc(m, m, 45, 0, Math.PI * 2);
  g.fill();
  // enamel field
  gr = g.createRadialGradient(m - 14, m - 16, 4, m, m, 44);
  gr.addColorStop(0, lighten(color, 0.35));
  gr.addColorStop(0.55, color);
  gr.addColorStop(1, deep);
  g.fillStyle = gr;
  g.beginPath();
  g.arc(m, m, 41, 0, Math.PI * 2);
  g.fill();
  // glaze highlight
  gr = g.createLinearGradient(0, m - 40, 0, m + 4);
  gr.addColorStop(0, "rgba(255,255,255,0.45)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.beginPath();
  g.ellipse(m, m - 16, 32, 22, 0, 0, Math.PI * 2);
  g.fill();
  // embossed number
  const txt = String(n);
  g.font = `800 ${txt.length > 1 ? 50 : 60}px "Cinzel", "Outfit Variable", Georgia, serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "rgba(0,0,0,0.55)";
  g.fillText(txt, m + 2, m + 5);
  g.fillStyle = "#fffaf0";
  g.fillText(txt, m, m + 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

function lighten(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color("#ffffff"), k);
  return `#${c.getHexString()}`;
}

const labels = new Map<string, THREE.CanvasTexture>();

/**
 * A short label on a coloured plate: Gate ribbons ("OPEN", "CLOSED", …) and order pins ("I", "II").
 * A pin is a rounded tag with a white rim; a ribbon is a wider enamel plate with a gold edge.
 */
export function labelTexture(text: string, fill: string, pin = false): THREE.CanvasTexture {
  const key = `${text}|${fill}|${pin}`;
  const hit = labels.get(key);
  if (hit) return hit;
  const H = 64,
    W = pin ? Math.max(64, 40 + text.length * 22) : 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const r = pin ? H / 2 - 2 : 14;
  const rr = (x: number, y: number, w: number, h: number, rad: number) => {
    g.beginPath();
    g.roundRect(x, y, w, h, rad);
  };
  rr(2, 2, W - 4, H - 4, r);
  g.fillStyle = pin ? "#ffffff" : "#e8c46a";
  g.fill();
  rr(6, 6, W - 12, H - 12, r - 4);
  g.fillStyle = fill;
  g.fill();
  g.font = `800 ${pin ? 34 : 30}px "Cinzel", "Outfit Variable", Georgia, serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#ffffff";
  g.fillText(text, W / 2, H / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  labels.set(key, t);
  return t;
}
