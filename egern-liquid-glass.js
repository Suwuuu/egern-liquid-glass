/**
 * Aura Glass v5 — 彩色桌面模式专用 iOS 26 / iOS 27 晶体液态玻璃小组件 (Egern 模块)
 *
 * 设计理念：
 * - 整块小组件即是一整片带有 3D 物理厚度与双对角菲涅尔高光的液态晶体玻璃（Liquid Glass）；
 * - 彻底摒弃发灰生硬的内嵌圆角卡片与胶囊框，内部采用以文字为主的排版 + 0.5pt 蚀刻玻璃细线分区；
 * - 内置免服务器本地 Safari 液态玻璃工作台 (http://httpforever.com/aura-glass)：
 *   照片 100% 留在手机本地处理；集成 22pt 连续曲率超椭圆 (p=4 Squircle) 曲面透镜强折射、
 *   玻璃内壁暗折射厚度环、双对角 1.1pt 锐利高光边、高饱和丝滑柔焦与整片晶体表面光泽。
 */

const STUDIO_URL = "http://httpforever.com/aura-glass";
const TELEMETRY_KEY = "aura_liquid_glass_telemetry_v3";
const BG_META_KEY = "aura_glass_bg_meta_v3";
const BG_SLOT_PREFIX = "aura_glass_slot_v3_";
const MAX_POINTS = 10;

const REGION_ZH = {
  CN: "中国大陆",
  HK: "中国香港",
  MO: "中国澳门",
  TW: "中国台湾",
  JP: "日本",
  SG: "新加坡",
  KR: "韩国",
  US: "美国",
  GB: "英国",
  DE: "德国",
  NL: "荷兰",
  FR: "法国",
  CA: "加拿大",
  AU: "澳大利亚",
  IN: "印度",
  MY: "马来西亚",
  TH: "泰国"
};

export default async function (ctx) {
  // 1. 当作为 http_request 脚本触发时，提供本地 Safari 液态玻璃壁纸工作台
  if (ctx && ctx.request) {
    return await handleStudioHttpRequest(ctx);
  }

  // 2. 当作为 generic 小组件脚本触发时，渲染液态玻璃小组件
  try {
    return await buildAuraGlassWidget(ctx || {});
  } catch (err) {
    return renderEmergencyFallback(ctx || {}, err);
  }
}

/* ============================================================================
 * PART A: 本地 Safari 液态玻璃光学工作台 (http://example.com/aura-glass)
 * ========================================================================== */

async function handleStudioHttpRequest(ctx) {
  const reqUrl = String(ctx.request.url || "");
  const method = String(ctx.request.method || "GET").toUpperCase();

  if (method === "OPTIONS") {
    return ctx.respond({
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
      }
    });
  }

  if (method === "POST" && reqUrl.includes("/aura-glass/save")) {
    try {
      const body = await ctx.request.json();
      const slots = (body && body.slots) || {};
      const savedNames = [];

      for (const key of Object.keys(slots)) {
        const uri = slots[key];
        if (typeof uri === "string" && uri.startsWith("data:image/")) {
          ctx.storage.set(BG_SLOT_PREFIX + key, uri);
          savedNames.push(key);
        }
      }

      const meta = {
        updatedAt: Date.now(),
        deviceLabel: cleanStr(body && body.deviceLabel) || "iPhone",
        preset: cleanStr(body && body.preset) || "droplet",
        defaults: (body && body.defaults) || {
          small: "small_top_left",
          medium: "medium_top",
          large: "large_top"
        },
        luma: (body && body.luma) || {}
      };
      ctx.storage.setJSON(BG_META_KEY, meta);

      if (typeof ctx.notify === "function") {
        ctx.notify({
          title: "💧 液态玻璃壁纸已同步",
          body: `已生成 ${savedNames.length} 个桌面坐标切片，打开 Egern 小组件画廊点一下组件即可立即刷新。`
        });
      }

      return ctx.respond({
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store"
        },
        body: JSON.stringify({ ok: true, count: savedNames.length })
      });
    } catch (err) {
      return ctx.respond({
        status: 400,
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ ok: false, error: String((err && err.message) || err) })
      });
    }
  }

  if (method === "POST" && reqUrl.includes("/aura-glass/clear")) {
    const allSlots = [
      "small_top_left",
      "small_top_right",
      "small_middle_left",
      "small_middle_right",
      "small_bottom_left",
      "small_bottom_right",
      "medium_top",
      "medium_middle",
      "medium_bottom",
      "large_top",
      "large_bottom"
    ];
    for (const k of allSlots) {
      try {
        ctx.storage.delete(BG_SLOT_PREFIX + k);
      } catch (_) {}
    }
    try {
      ctx.storage.delete(BG_META_KEY);
    } catch (_) {}

    return ctx.respond({
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ ok: true })
    });
  }

  const currentMeta = storageGetJSON(ctx, BG_META_KEY);
  return ctx.respond({
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store"
    },
    body: buildStudioHtml(currentMeta)
  });
}

function buildStudioHtml(currentMeta) {
  const statusBadge = currentMeta
    ? `已绑定壁纸（${currentMeta.deviceLabel || "iPhone"} · ${new Date(currentMeta.updatedAt).toLocaleTimeString()}）`
    : "尚未绑定壁纸截图";

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>Aura Glass · 液态玻璃光学工作台</title>
<style>
  :root {
    color-scheme: dark;
    --glass: rgba(255, 255, 255, 0.08);
    --border: rgba(255, 255, 255, 0.18);
    --accent: #38bdf8;
    --good: #34d399;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  body {
    margin: 0;
    padding: 18px 16px 44px;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", sans-serif;
    background: radial-gradient(circle at 15% 10%, #162a4a 0%, #09111f 55%, #050811 100%);
    color: #f8fafc;
    min-height: 100vh;
  }
  .hero {
    padding: 16px;
    border-radius: 22px;
    background: linear-gradient(135deg, rgba(56,189,248,0.18), rgba(167,139,250,0.10));
    border: 1px solid var(--border);
    margin-bottom: 14px;
  }
  .hero h1 { margin: 0 0 6px; font-size: 20px; font-weight: 700; letter-spacing: -0.3px; }
  .hero p { margin: 0; font-size: 12.5px; color: rgba(248,250,252,0.75); line-height: 1.5; }
  .status-pill {
    display: inline-block;
    margin-top: 10px;
    padding: 4px 10px;
    border-radius: 99px;
    font-size: 11.5px;
    font-weight: 600;
    background: rgba(52,211,153,0.16);
    color: #6ee7b7;
    border: 1px solid rgba(52,211,153,0.32);
  }
  .card {
    background: var(--glass);
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 15px;
    margin-bottom: 14px;
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
  }
  .step-title {
    font-size: 14px;
    font-weight: 700;
    margin: 0 0 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .hint { font-size: 12px; color: rgba(248,250,252,0.64); line-height: 1.45; margin-bottom: 10px; }
  .upload-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    padding: 13px;
    border-radius: 14px;
    background: rgba(56,189,248,0.16);
    border: 1px dashed rgba(56,189,248,0.55);
    color: #7dd3fc;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  input[type="file"] { display: none; }
  .seg-row { display: flex; gap: 7px; flex-wrap: wrap; margin-bottom: 10px; }
  .seg-btn {
    flex: 1;
    min-width: 78px;
    padding: 8px 10px;
    border-radius: 11px;
    border: 1px solid rgba(255,255,255,0.14);
    background: rgba(255,255,255,0.05);
    color: rgba(255,255,255,0.82);
    font-size: 12.5px;
    font-weight: 600;
    text-align: center;
    cursor: pointer;
  }
  .seg-btn.active {
    background: rgba(56,189,248,0.24);
    border-color: #38bdf8;
    color: #ffffff;
  }
  .slider-row {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 8px 0;
    font-size: 12px;
    color: rgba(255,255,255,0.8);
  }
  .slider-row span.lbl { width: 76px; flex-shrink: 0; }
  .slider-row input[type="range"] { flex: 1; accent-color: #38bdf8; }
  .slider-row span.val { width: 38px; text-align: right; font-variant-numeric: tabular-nums; color: #7dd3fc; }
  .preview-wrap {
    margin-top: 10px;
    padding: 12px;
    border-radius: 16px;
    background: rgba(0,0,0,0.28);
    border: 1px solid rgba(255,255,255,0.08);
    text-align: center;
  }
  canvas#previewCanvas {
    max-width: 100%;
    height: auto;
    border-radius: 22px;
    box-shadow: 0 10px 28px rgba(0,0,0,0.45);
  }
  .primary-btn {
    width: 100%;
    padding: 15px;
    border: none;
    border-radius: 16px;
    background: linear-gradient(135deg, #38bdf8, #6366f1);
    color: #fff;
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(56,189,248,0.32);
  }
  .primary-btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .ghost-btn {
    width: 100%;
    margin-top: 10px;
    padding: 11px;
    border-radius: 13px;
    border: 1px solid rgba(255,255,255,0.16);
    background: transparent;
    color: rgba(255,255,255,0.68);
    font-size: 12.5px;
    cursor: pointer;
  }
  .toast {
    margin-top: 12px;
    padding: 11px 13px;
    border-radius: 13px;
    font-size: 12.5px;
    line-height: 1.45;
    display: none;
  }
  .toast.ok { display: block; background: rgba(52,211,153,0.18); border: 1px solid rgba(52,211,153,0.4); color: #a7f3d0; }
  .toast.err { display: block; background: rgba(251,113,133,0.18); border: 1px solid rgba(251,113,133,0.4); color: #fecdd3; }
</style>
</head>
<body>
  <div class="hero">
    <h1>💧 Aura Glass 液态玻璃工作台</h1>
    <p>保持 iOS <b>彩色桌面模式</b>，通过壁纸精准对齐 + 超椭圆曲面边缘折射着色器，生成原生级 iOS 26/27 液态玻璃背景（全程在手机本地处理，不上传任何外网）。</p>
    <div class="status-pill" id="statusPill">${statusBadge}</div>
  </div>

  <div class="card">
    <div class="step-title"><span>1. 选择空白桌面截图</span><span id="deviceInfo" style="font-size:11.5px;color:#7dd3fc;">待选择</span></div>
    <div class="hint">长按 iPhone 桌面空白处进入抖动编辑状态，滑到最右侧<b>没有任何图标的空白页</b>截屏，然后点击下方选择该截图（墙纸请关闭视角缩放）。</div>
    <label class="upload-btn">
      <input type="file" id="fileInput" accept="image/*">
      <span id="uploadLabel">📸 从相册选择空白桌面截图</span>
    </label>
    <div style="margin-top:10px;">
      <div class="hint" style="margin-bottom:6px;">桌面图标样式（决定组件纵向坐标）：</div>
      <div class="seg-row" id="iconModeRow">
        <div class="seg-btn active" data-mode="text">标准图标（带文字）</div>
        <div class="seg-btn" data-mode="notext">大图标（无文字）</div>
      </div>
    </div>
  </div>

  <div class="card">
    <div class="step-title"><span>2. 选择小组件在桌面的位置</span></div>
    <div class="hint">系统会一次性切好全部位置，下方所选将作为中号/大号/小号组件的默认显示位置：</div>
    <div class="seg-row" id="sizeTabRow">
      <div class="seg-btn active" data-size="medium">中号 (Medium)</div>
      <div class="seg-btn" data-size="large">大号 (Large)</div>
      <div class="seg-btn" data-size="small">小号 (Small)</div>
    </div>
    <div class="seg-row" id="slotRow"></div>
    <div class="slider-row">
      <span class="lbl">纵向微调 Y</span>
      <input type="range" id="offsetY" min="-40" max="40" value="0">
      <span class="val" id="offsetYVal">0px</span>
    </div>
  </div>

  <div class="card">
    <div class="step-title"><span>3. iOS 26/27 液态晶体玻璃光学材质</span></div>
    <div class="seg-row" id="presetRow">
      <div class="seg-btn active" data-preset="crystal">💎 液态晶体玻璃</div>
      <div class="seg-btn" data-preset="droplet">💧 清透水滴玻璃</div>
      <div class="seg-btn" data-preset="clear">✨ 极致通透薄边</div>
      <div class="seg-btn" data-preset="seamless">🪟 无缝隐形底</div>
    </div>
    <div class="slider-row">
      <span class="lbl">边缘透镜折射</span>
      <input type="range" id="refractInput" min="0" max="20" value="13">
      <span class="val" id="refractVal">13</span>
    </div>
    <div class="slider-row">
      <span class="lbl">丝滑景深柔焦</span>
      <input type="range" id="blurInput" min="0" max="18" value="9">
      <span class="val" id="blurVal">9px</span>
    </div>
    <div class="slider-row">
      <span class="lbl">玻璃厚度高光</span>
      <input type="range" id="rimInput" min="0" max="100" value="72">
      <span class="val" id="rimVal">72%</span>
    </div>
    <div class="preview-wrap">
      <div class="hint" style="margin-bottom:8px;">实时液态晶体玻璃预览（双对角锐利高光边 + 玻璃厚度暗折射环 + 高饱和景深柔焦）：</div>
      <canvas id="previewCanvas" width="680" height="318"></canvas>
    </div>
  </div>

  <button class="primary-btn" id="saveBtn" disabled>✨ 一键生成并同步到 Egern 小组件</button>
  <button class="ghost-btn" id="clearBtn">清除已绑定的壁纸背景</button>
  <div class="toast" id="toastBox"></div>

<script>
const PHONE_SPECS = {
  "2868": { name: "iPhone 16/17 Pro Max", text: { small: 510, medium: 1092, large: 1146, left: 114, right: 696, top: 276, middle: 912, bottom: 1548 }, notext: { small: 530, medium: 1138, large: 1136, left: 91, right: 699, top: 276, middle: 882, bottom: 1488 } },
  "2796": { name: "iPhone 14/15 Pro Max · 15/16 Plus", text: { small: 510, medium: 1092, large: 1146, left: 98, right: 681, top: 252, middle: 888, bottom: 1524 }, notext: { small: 530, medium: 1139, large: 1136, left: 75, right: 684, top: 252, middle: 858, bottom: 1464 } },
  "2736": { name: "iPhone 17 Air", text: { small: 498, medium: 1068, large: 1122, left: 96, right: 666, top: 264, middle: 888, bottom: 1512 }, notext: { small: 516, medium: 1104, large: 1104, left: 78, right: 666, top: 264, middle: 858, bottom: 1452 } },
  "2622": { name: "iPhone 16/17 Pro · 17", text: { small: 486, medium: 1032, large: 1098, left: 87, right: 633, top: 261, middle: 872, bottom: 1485 }, notext: { small: 495, medium: 1037, large: 1035, left: 84, right: 626, top: 270, middle: 810, bottom: 1350 } },
  "2556": { name: "iPhone 14 Pro · 15/15 Pro · 16", text: { small: 474, medium: 1017, large: 1062, left: 81, right: 624, top: 240, middle: 828, bottom: 1416 }, notext: { small: 495, medium: 1047, large: 1047, left: 66, right: 618, top: 243, middle: 795, bottom: 1347 } },
  "2778": { name: "iPhone 12/13 Pro Max · 14 Plus", text: { small: 510, medium: 1092, large: 1146, left: 96, right: 678, top: 246, middle: 882, bottom: 1518 } },
  "2532": { name: "iPhone 12/13/14 · 12/13 Pro", text: { small: 474, medium: 1014, large: 1062, left: 78, right: 618, top: 231, middle: 819, bottom: 1407 } },
  "2688": { name: "iPhone XS Max · 11 Pro Max", text: { small: 507, medium: 1080, large: 1137, left: 81, right: 654, top: 228, middle: 858, bottom: 1488 } },
  "2436": { name: "iPhone X/XS/11 Pro · 12/13 mini", text: { small: 465, medium: 987, large: 1035, left: 69, right: 591, top: 231, middle: 801, bottom: 1371 } },
  "1792": { name: "iPhone XR · 11", text: { small: 338, medium: 720, large: 758, left: 55, right: 437, top: 159, middle: 579, bottom: 999 } },
  "1334": { name: "iPhone SE 2/3 · 7/8", text: { small: 296, medium: 642, large: 648, left: 54, right: 400, top: 60, middle: 412, bottom: 764 } }
};

const SLOT_OPTIONS = {
  medium: [
    { id: "medium_top", label: "顶部 (第一行)" },
    { id: "medium_middle", label: "中部 (第二行)" },
    { id: "medium_bottom", label: "底部 (第三行)" }
  ],
  large: [
    { id: "large_top", label: "上半屏 (1-2行)" },
    { id: "large_bottom", label: "下半屏 (2-3行)" }
  ],
  small: [
    { id: "small_top_left", label: "左上" },
    { id: "small_top_right", label: "右上" },
    { id: "small_middle_left", label: "左中" },
    { id: "small_middle_right", label: "右中" },
    { id: "small_bottom_left", label: "左下" },
    { id: "small_bottom_right", label: "右下" }
  ]
};

let loadedImg = null;
let iconMode = "text";
let activeSize = "medium";
let chosenDefaults = {
  medium: "medium_top",
  large: "large_top",
  small: "small_top_left"
};
let preset = "crystal";

function getGridSpec(w, h) {
  const entry = PHONE_SPECS[String(h)];
  if (entry) {
    const grid = (iconMode === "notext" && entry.notext) ? entry.notext : entry.text;
    return { label: entry.name + " (" + w + "×" + h + ")", grid };
  }
  // 任意未知分辨率自适应比例推算
  const small = Math.round(w * 0.398);
  const left = Math.round(w * 0.072);
  const medium = w - left * 2;
  const right = left + small + (medium - small * 2);
  const top = Math.round(h * 0.095);
  const vGap = Math.round(h * 0.044);
  const middle = top + small + vGap;
  const bottom = middle + small + vGap;
  const large = small * 2 + vGap;
  return {
    label: "自适应屏幕 (" + w + "×" + h + ")",
    grid: { small, medium, large, left, right, top, middle, bottom }
  };
}

function getSlotRect(grid, slotId, yShift) {
  const dy = Number(yShift) || 0;
  const map = {
    small_top_left:      { x: grid.left,  y: grid.top + dy,    w: grid.small,  h: grid.small },
    small_top_right:     { x: grid.right, y: grid.top + dy,    w: grid.small,  h: grid.small },
    small_middle_left:   { x: grid.left,  y: grid.middle + dy, w: grid.small,  h: grid.small },
    small_middle_right:  { x: grid.right, y: grid.middle + dy, w: grid.small,  h: grid.small },
    small_bottom_left:   { x: grid.left,  y: grid.bottom + dy, w: grid.small,  h: grid.small },
    small_bottom_right:  { x: grid.right, y: grid.bottom + dy, w: grid.small,  h: grid.small },
    medium_top:          { x: grid.left,  y: grid.top + dy,    w: grid.medium, h: grid.small },
    medium_middle:       { x: grid.left,  y: grid.middle + dy, w: grid.medium, h: grid.small },
    medium_bottom:       { x: grid.left,  y: grid.bottom + dy, w: grid.medium, h: grid.small },
    large_top:           { x: grid.left,  y: grid.top + dy,    w: grid.medium, h: grid.large },
    large_bottom:        { x: grid.left,  y: grid.middle + dy, w: grid.medium, h: grid.large }
  };
  return map[slotId];
}

// 核心：自研 iOS 26 / 27 物理厚度液态晶体玻璃像素着色器（双对角高光 + 内壁暗折射环 + 高饱和丝滑柔焦）
function renderLiquidGlassSlice(img, rect, opts, targetCanvas) {
  const maxW = rect.w > rect.h ? 720 : (rect.h > rect.w * 1.1 ? 680 : 360);
  const scale = Math.min(1, maxW / rect.w);
  const outW = Math.round(rect.w * scale);
  const outH = Math.round(rect.h * scale);

  const canvas = targetCanvas || document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  // 采样外扩边距，供曲面边缘强折射向四周取色
  const pad = 32;
  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = outW + pad * 2;
  srcCanvas.height = outH + pad * 2;
  const sctx = srcCanvas.getContext("2d", { willReadFrequently: true });

  const sx = rect.x - pad / scale;
  const sy = rect.y - pad / scale;
  const sw = rect.w + (pad * 2) / scale;
  const sh = rect.h + (pad * 2) / scale;
  sctx.drawImage(img, sx, sy, sw, sh, 0, 0, srcCanvas.width, srcCanvas.height);

  // 丝滑多级景深柔焦（兼容全系 iOS Safari Canvas，不依赖 ctx.filter）
  // 中心使用完整柔焦层，边缘曲面折射使用轻柔焦层以呈现真实玻璃棱镜拉扯质感
  let interiorCanvas = srcCanvas;
  let rimCanvas = srcCanvas;
  if (opts.blurPx > 0) {
    interiorCanvas = smoothBlurCanvas(srcCanvas, opts.blurPx);
    rimCanvas = opts.blurPx > 2 ? smoothBlurCanvas(srcCanvas, Math.max(1.4, opts.blurPx * 0.24)) : srcCanvas;
  }

  const rimData = rimCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, srcCanvas.width, srcCanvas.height).data;
  const blurData = interiorCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, srcCanvas.width, srcCanvas.height).data;
  const outImg = ctx.createImageData(outW, outH);
  const dst = outImg.data;

  const swTotal = srcCanvas.width;
  const shTotal = srcCanvas.height;
  // 按真实 iOS 桌面组件物理点宽换算固定 22pt 连续超椭圆圆角与 14.5pt 立体弯曲液态玻璃边带
  const widgetWidthPt = (outW > outH * 1.4 || outH > outW * 1.02) ? 364 : 170;
  const pt = outW / widgetWidthPt;
  const radius = 22 * pt;
  const bevel = 14.5 * pt;
  const refractAmp = opts.refractPx * (pt / 2);
  const rimGain = opts.rimPct / 100;
  // Apple 风格高饱和通透度增益，防止背景柔焦后发灰浑浊
  const satBoost = (opts.blurPx > 0 || rimGain > 0)
    ? 1 + 0.16 * Math.min(1, rimGain * 0.85 + opts.blurPx / 16)
    : 1;
  const halfW = outW * 0.5;
  const halfH = outH * 0.5;
  const boxW = Math.max(1, halfW - radius);
  const boxH = Math.max(1, halfH - radius);

  if (targetCanvas) {
    targetCanvas.style.borderRadius = ((22 / widgetWidthPt) * 100).toFixed(2) + "% / " + ((radius / outH) * 100).toFixed(2) + "%";
  }

  let lumaSum = 0;
  let lumaCount = 0;

  // 双线性插值采样，消除边缘折射锯齿
  const sampleBilinear = (arr, fx, fy, ch) => {
    const cx = fx < 0 ? 0 : (fx > swTotal - 1.001 ? swTotal - 1.001 : fx);
    const cy = fy < 0 ? 0 : (fy > shTotal - 1.001 ? shTotal - 1.001 : fy);
    const x0 = cx | 0;
    const y0 = cy | 0;
    const tx = cx - x0;
    const ty = cy - y0;
    const i00 = (y0 * swTotal + x0) * 4 + ch;
    const i10 = i00 + 4;
    const i01 = i00 + swTotal * 4;
    const i11 = i01 + 4;
    const top = arr[i00] + (arr[i10] - arr[i00]) * tx;
    const bot = arr[i01] + (arr[i11] - arr[i01]) * tx;
    return top + (bot - top) * ty;
  };

  for (let y = 0; y < outH; y++) {
    const py = y + 0.5 - halfH;
    const ay = Math.abs(py) - boxH;
    for (let x = 0; x < outW; x++) {
      const px = x + 0.5 - halfW;
      const ax = Math.abs(px) - boxW;

      // Apple 连续曲率超椭圆 (p=4 Squircle) 有符号距离场，完美贴合 iOS 原生组件蒙版
      const qx = ax > 0 ? ax : 0;
      const qy = ay > 0 ? ay : 0;
      const qMax = qx > qy ? qx : qy;
      let outDist = 0;
      if (qMax > 0) {
        const ux = qx / qMax;
        const uy = qy / qMax;
        outDist = qMax * Math.pow(ux * ux * ux * ux + uy * uy * uy * uy, 0.25);
      }
      const inDist = Math.min(Math.max(ax, ay), 0);
      const sdf = outDist + inDist - radius;

      // 向边缘外侧连续钳制为 0（绝不回退到未折射分支），彻底杜绝四角分界断层线
      const distInward = sdf >= 0 ? 0 : -sdf;

      let r, g, b;
      const baseX = x + pad;
      const baseY = y + pad;
      const baseIdx = (baseY * swTotal + baseX) * 4;

      if ((refractAmp > 0 || rimGain > 0) && distInward < bevel) {
        const t = 1 - distInward / bevel;
        const curve = t * t * (3 - 2 * t);

        // p=4 超椭圆解析法线 (qx^3, qy^3)，直边与圆角 C² 平滑过渡
        let nx = 0, ny = 0;
        if (qx > 0 || qy > 0) {
          const gx = (qx / qMax) * (qx / qMax) * (qx / qMax);
          const gy = (qy / qMax) * (qy / qMax) * (qy / qMax);
          const glen = Math.hypot(gx, gy) || 1;
          nx = (px >= 0 ? gx : -gx) / glen;
          ny = (py >= 0 ? gy : -gy) / glen;
        } else if (ax > ay) {
          nx = px >= 0 ? 1 : -1;
        } else {
          ny = py >= 0 ? 1 : -1;
        }

        const br = blurData[baseIdx];
        const bg = blurData[baseIdx + 1];
        const bb = blurData[baseIdx + 2];

        if (refractAmp > 0) {
          const disp = Math.pow(t, 1.6) * refractAmp;
          const rr = sampleBilinear(rimData, baseX - nx * disp * 0.86, baseY - ny * disp * 0.86, 0);
          const rg = sampleBilinear(rimData, baseX - nx * disp * 1.00, baseY - ny * disp * 1.00, 1);
          const rb = sampleBilinear(rimData, baseX - nx * disp * 1.14, baseY - ny * disp * 1.14, 2);
          const rimMix = Math.pow(curve, 1.1);
          r = br + (rr - br) * rimMix;
          g = bg + (rg - bg) * rimMix;
          b = bb + (rb - bb) * rimMix;
        } else {
          r = br;
          g = bg;
          b = bb;
        }

        if (satBoost !== 1) {
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          r = Math.max(0, Math.min(255, lum + (r - lum) * satBoost));
          g = Math.max(0, Math.min(255, lum + (g - lum) * satBoost));
          b = Math.max(0, Math.min(255, lum + (b - lum) * satBoost));
        }

        if (rimGain > 0) {
          // 双对角菲涅尔高光模型：左上角与右下角呈现晶莹玻璃高光，右上/左下呈现立体玻璃内折厚度
          const diagAlign = (nx + ny) * 0.7071;
          const diagSpec = diagAlign * diagAlign;
          const topBias = ny < 0 ? -ny * 0.22 : 0;

          // 物理玻璃厚度暗折射环（位于高光内侧 ~4pt 处，赋予整块玻璃真实 3D 厚度感）
          const innerBand = Math.exp(-Math.pow((distInward - 4.0 * pt) / (3.3 * pt), 2));
          const darkDepth = innerBand * rimGain * (0.17 + 0.11 * (1 - diagSpec));
          r *= 1 - darkDepth;
          g *= 1 - darkDepth;
          b *= 1 - darkDepth * 0.96;

          // 最外沿 1.1pt 锐利晶体高光边 + 柔和内扩散光晕
          const rimRazor = Math.exp(-Math.pow(distInward / (1.12 * pt), 1.9));
          const rimSoft = Math.pow(t, 3.2);
          const spec = rimGain * (rimRazor * (38 + 112 * diagSpec + 24 * topBias) + rimSoft * (5 + 18 * diagSpec));
          r = Math.min(255, r + spec);
          g = Math.min(255, g + spec * 1.01);
          b = Math.min(255, b + spec * 1.04);
        }
      } else {
        r = blurData[baseIdx];
        g = blurData[baseIdx + 1];
        b = blurData[baseIdx + 2];
        if (satBoost !== 1) {
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          r = Math.max(0, Math.min(255, lum + (r - lum) * satBoost));
          g = Math.max(0, Math.min(255, lum + (g - lum) * satBoost));
          b = Math.max(0, Math.min(255, lum + (b - lum) * satBoost));
        }
      }

      // 整片液态晶体表面的轻盈斜向光学光泽与底部回光
      if (rimGain > 0) {
        const ux = x / outW;
        const uy = y / outH;
        const diag = Math.max(0, 1 - (ux * 0.65 + uy * 0.95));
        const sheen = Math.pow(diag, 2.2) * rimGain * 12;
        const botBounce = Math.pow(Math.max(0, (ux + uy - 1.18) * 0.95), 2.0) * rimGain * 8;
        r = Math.min(255, r + sheen + botBounce * 0.92);
        g = Math.min(255, g + sheen * 1.01 + botBounce);
        b = Math.min(255, b + sheen * 1.04 + botBounce * 1.12);
      }

      if ((x & 3) === 0 && (y & 3) === 0) {
        lumaSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
        lumaCount++;
      }

      const oIdx = (y * outW + x) * 4;
      dst[oIdx] = r;
      dst[oIdx + 1] = g;
      dst[oIdx + 2] = b;
      dst[oIdx + 3] = 255;
    }
  }

  ctx.putImageData(outImg, 0, 0);

  const avgLuma = lumaCount ? lumaSum / lumaCount : 90;
  return {
    dataUri: canvas.toDataURL("image/jpeg", 0.92),
    lumaState: avgLuma > 164 ? "bright" : "dark"
  };
}

// 兼容 iOS Safari 的硬件加速多级渐进高斯风格柔焦（奶油般顺滑、零锯齿块状感）
function smoothBlurCanvas(sourceCanvas, radiusPx) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const scaleCanvas = (src, tw, th) => {
    const c = document.createElement("canvas");
    c.width = Math.max(12, Math.round(tw));
    c.height = Math.max(12, Math.round(th));
    const cctx = c.getContext("2d");
    cctx.imageSmoothingEnabled = true;
    cctx.imageSmoothingQuality = "high";
    cctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, c.width, c.height);
    return c;
  };

  const totalFactor = Math.max(1.3, 1 + radiusPx * 0.62);
  let cur = sourceCanvas;
  if (totalFactor > 2.4) {
    const mid = Math.sqrt(totalFactor);
    cur = scaleCanvas(cur, w / mid, h / mid);
    cur = scaleCanvas(cur, w / totalFactor, h / totalFactor);
    // 轻微二次平滑迭代消除降采样振铃
    cur = scaleCanvas(cur, (w / totalFactor) * 1.25, (h / totalFactor) * 1.25);
    cur = scaleCanvas(cur, w / totalFactor, h / totalFactor);
    cur = scaleCanvas(cur, w / mid, h / mid);
    cur = scaleCanvas(cur, w, h);
  } else {
    cur = scaleCanvas(cur, w / totalFactor, h / totalFactor);
    cur = scaleCanvas(cur, w, h);
  }
  return cur;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function getShaderOpts() {
  return {
    refractPx: Number(document.getElementById("refractInput").value),
    blurPx: Number(document.getElementById("blurInput").value),
    rimPct: Number(document.getElementById("rimInput").value)
  };
}

function renderSlotButtons() {
  const container = document.getElementById("slotRow");
  container.innerHTML = "";
  for (const item of SLOT_OPTIONS[activeSize]) {
    const btn = document.createElement("div");
    btn.className = "seg-btn" + (chosenDefaults[activeSize] === item.id ? " active" : "");
    btn.textContent = item.label;
    btn.onclick = () => {
      chosenDefaults[activeSize] = item.id;
      renderSlotButtons();
      updatePreview();
    };
    container.appendChild(btn);
  }
}

function updatePreview() {
  const canvas = document.getElementById("previewCanvas");
  if (!loadedImg) return;
  const spec = getGridSpec(loadedImg.naturalWidth, loadedImg.naturalHeight);
  document.getElementById("deviceInfo").textContent = spec.label;
  const slotId = chosenDefaults[activeSize];
  const rect = getSlotRect(spec.grid, slotId, document.getElementById("offsetY").value);
  renderLiquidGlassSlice(loadedImg, rect, getShaderOpts(), canvas);
}

function showToast(msg, ok) {
  const el = document.getElementById("toastBox");
  el.className = "toast " + (ok ? "ok" : "err");
  el.textContent = msg;
}

document.getElementById("fileInput").addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      loadedImg = img;
      document.getElementById("uploadLabel").textContent = "✅ 已载入壁纸 (" + img.naturalWidth + "×" + img.naturalHeight + ") · 点击可重选";
      document.getElementById("saveBtn").disabled = false;
      updatePreview();
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
});

document.getElementById("iconModeRow").addEventListener("click", (e) => {
  const btn = e.target.closest(".seg-btn");
  if (!btn) return;
  iconMode = btn.dataset.mode;
  document.querySelectorAll("#iconModeRow .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
  updatePreview();
});

document.getElementById("sizeTabRow").addEventListener("click", (e) => {
  const btn = e.target.closest(".seg-btn");
  if (!btn) return;
  activeSize = btn.dataset.size;
  document.querySelectorAll("#sizeTabRow .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
  renderSlotButtons();
  updatePreview();
});

document.getElementById("presetRow").addEventListener("click", (e) => {
  const btn = e.target.closest(".seg-btn");
  if (!btn) return;
  preset = btn.dataset.preset;
  document.querySelectorAll("#presetRow .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
  if (preset === "crystal") {
    document.getElementById("refractInput").value = 13;
    document.getElementById("blurInput").value = 9;
    document.getElementById("rimInput").value = 72;
  } else if (preset === "droplet") {
    document.getElementById("refractInput").value = 10;
    document.getElementById("blurInput").value = 3;
    document.getElementById("rimInput").value = 58;
  } else if (preset === "clear") {
    document.getElementById("refractInput").value = 7;
    document.getElementById("blurInput").value = 0;
    document.getElementById("rimInput").value = 42;
  } else {
    document.getElementById("refractInput").value = 0;
    document.getElementById("blurInput").value = 0;
    document.getElementById("rimInput").value = 0;
  }
  syncSliderLabels();
  updatePreview();
});

function syncSliderLabels() {
  document.getElementById("offsetYVal").textContent = document.getElementById("offsetY").value + "px";
  document.getElementById("refractVal").textContent = document.getElementById("refractInput").value;
  document.getElementById("blurVal").textContent = document.getElementById("blurInput").value + "px";
  document.getElementById("rimVal").textContent = document.getElementById("rimInput").value + "%";
}

["offsetY", "refractInput", "blurInput", "rimInput"].forEach((id) => {
  document.getElementById(id).addEventListener("input", () => {
    syncSliderLabels();
    updatePreview();
  });
});

document.getElementById("saveBtn").addEventListener("click", async () => {
  if (!loadedImg) return;
  const btn = document.getElementById("saveBtn");
  btn.disabled = true;
  btn.textContent = "⏳ 正在生成全部位置液态玻璃切片...";
  try {
    await new Promise((r) => setTimeout(r, 30));
    const spec = getGridSpec(loadedImg.naturalWidth, loadedImg.naturalHeight);
    const yShift = document.getElementById("offsetY").value;
    const opts = getShaderOpts();
    const allSlotIds = [
      "small_top_left", "small_top_right",
      "small_middle_left", "small_middle_right",
      "small_bottom_left", "small_bottom_right",
      "medium_top", "medium_middle", "medium_bottom",
      "large_top", "large_bottom"
    ];
    const slots = {};
    const luma = {};
    for (const id of allSlotIds) {
      const rect = getSlotRect(spec.grid, id, yShift);
      const res = renderLiquidGlassSlice(loadedImg, rect, opts);
      slots[id] = res.dataUri;
      luma[id] = res.lumaState;
    }

    const resp = await fetch("/aura-glass/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceLabel: spec.label,
        preset,
        defaults: chosenDefaults,
        luma,
        slots
      })
    });
    const data = await resp.json();
    if (!data.ok) throw new Error(data.error || "保存失败");
    document.getElementById("statusPill").textContent = "✅ 已同步 (" + spec.label + ")";
    showToast("🎉 液态玻璃背景已同步到 Egern！现在打开 Egern「分析 → 小组件画廊」点一下该组件（或等待桌面自动刷新）即可看到彩色桌面液态玻璃透明效果！", true);
  } catch (err) {
    showToast("同步失败：" + err.message + "（请确认 Egern VPN 开关已开启）", false);
  } finally {
    btn.disabled = false;
    btn.textContent = "✨ 一键生成并同步到 Egern 小组件";
  }
});

document.getElementById("clearBtn").addEventListener("click", async () => {
  try {
    await fetch("/aura-glass/clear", { method: "POST" });
    document.getElementById("statusPill").textContent = "已清除绑定壁纸";
    showToast("已清除自定义壁纸切片。", true);
  } catch (err) {
    showToast("清除失败：" + err.message, false);
  }
});

renderSlotButtons();
</script>
</body>
</html>`;
}

/* ============================================================================
 * PART B: 小组件数据探测与彩色桌面液态玻璃渲染引擎
 * ========================================================================== */

async function buildAuraGlassWidget(ctx) {
  const env = ctx.env || {};
  const family = ctx.widgetFamily || "systemMedium";

  const title = cleanStr(env.WIDGET_TITLE) || "Aura Glass";
  const tint = normalizeTint(env.GLASS_TINT);
  const posOverride = cleanStr(env.WIDGET_POSITION) || "auto";
  const proxyPolicy = cleanStr(env.PROXY_POLICY);
  const hideIp = String(env.HIDE_IP || "false").trim().toLowerCase() === "true";
  const userTapUrl = cleanStr(env.TAP_URL);
  const refreshMinutes = clampNum(parseInt(env.REFRESH_MINUTES || "15", 10), 5, 180, 15);

  // 读取对应桌面坐标的液态玻璃折射壁纸切片
  const wallBg = resolveSlotBackground(ctx, family, posOverride);
  const G = createGlassPalette(tint, wallBg.luma);
  const local = readLocalNetwork(ctx.device);
  const cached = storageGetJSON(ctx, TELEMETRY_KEY) || {};

  // 1900ms 硬超时保护，杜绝首屏快照超时灰屏
  const probeBundle = await withDeadline(
    Promise.all([
      probeLatency(ctx, "http://connect.rom.miui.com/generate_204", {
        policy: "DIRECT",
        timeout: 1400
      }),
      probeExitInfo(ctx, proxyPolicy, 1700),
      probeDirectIp(ctx, 1500),
      probeLatency(ctx, "https://www.gstatic.com/generate_204", {
        policy: proxyPolicy || undefined,
        timeout: 1600,
        fallbackNoPolicy: true
      }),
      probeLatency(ctx, "https://i.ytimg.com/generate_204", {
        policy: proxyPolicy || undefined,
        timeout: 1600,
        fallbackNoPolicy: true
      })
    ]),
    1900,
    [
      { ok: false, ms: 0 },
      { ip: "", country: "", org: "", asn: "", colo: "", ms: 0 },
      { ip: "", ms: 0 },
      { ok: false, ms: 0 },
      { ok: false, ms: 0 }
    ]
  );

  const [directPing, proxyExit, directExit, globalPing, mediaPing] = probeBundle;

  const proxyIp = proxyExit.ip || cached.proxyIp || "";
  const geo = lookupIpSafe(ctx, proxyIp);
  const countryCode = (
    proxyExit.country ||
    (geo && geo.country) ||
    cached.countryCode ||
    ""
  ).toUpperCase();
  const asnText =
    proxyExit.asn ||
    (geo && geo.asn ? `AS${geo.asn}` : "") ||
    cached.asnText ||
    "";
  const orgText = shortenOrg(
    proxyExit.org || (geo && geo.organization) || cached.orgText || "Global Network"
  );
  const coloText = proxyExit.colo || cached.coloText || "";
  const proxyMs = proxyExit.ms || globalPing.ms || cached.proxyMs || 0;

  const directIp = directExit.ip || cached.directIp || local.ipv4;
  const directGeo = lookupIpSafe(ctx, directIp);
  const directCountry = ((directGeo && directGeo.country) || "CN").toUpperCase();
  const directMs = directPing.ok ? directPing.ms : directExit.ms || cached.directMs || 0;

  const histProxy = pushSample(cached.histProxy, proxyMs, MAX_POINTS);
  const histDirect = pushSample(cached.histDirect, directMs, MAX_POINTS);

  storageSetJSON(ctx, TELEMETRY_KEY, {
    proxyIp,
    countryCode,
    asnText,
    orgText,
    coloText,
    proxyMs,
    directIp,
    directMs,
    histProxy,
    histDirect,
    ts: Date.now()
  });

  const services = [
    { label: "直连", icon: "bolt.horizontal.fill", ms: directMs, ok: directMs > 0 },
    { label: "国际", icon: "globe.americas.fill", ms: globalPing.ms || proxyMs, ok: (globalPing.ms || proxyMs) > 0 },
    { label: "媒体", icon: "play.tv.fill", ms: mediaPing.ms, ok: mediaPing.ok },
    { label: "节点", icon: "network", ms: proxyMs, ok: proxyMs > 0 }
  ];

  const score = computeQualityScore(directMs, proxyMs, services);

  // 若尚未绑定桌面截图，点击小组件直接跳转到本地液态玻璃工作台；已绑定则打开 Egern（右上角设置胶囊仍可随时进工作台）
  const rootTapUrl = userTapUrl || (wallBg.hasCustomWallpaper ? "egern://" : STUDIO_URL);

  const model = {
    title,
    tapUrl: rootTapUrl,
    studioUrl: STUDIO_URL,
    hasWallpaper: wallBg.hasCustomWallpaper,
    bgImageUri: wallBg.dataUri,
    refreshAfter: new Date(Date.now() + refreshMinutes * 60000).toISOString(),
    timeText: formatClockNow(),
    policyLabel: proxyPolicy || "智能分流",
    local,
    direct: {
      ip: maskIpIfNeeded(directIp || local.ipv4, hideIp),
      flag: countryToFlag(directCountry),
      ms: directMs
    },
    proxy: {
      ip: maskIpIfNeeded(proxyIp || "检测中", hideIp),
      countryCode: countryCode || "--",
      regionName: REGION_ZH[countryCode] || countryCode || "全球出口",
      flag: countryToFlag(countryCode),
      asn: asnText,
      org: orgText,
      colo: coloText,
      ms: proxyMs
    },
    services,
    score,
    histProxy,
    histDirect
  };

  if (family === "accessoryInline") return renderInline(model);
  if (family === "accessoryCircular") return renderCircular(model);
  if (family === "accessoryRectangular") return renderRectangular(model);
  if (family === "systemSmall") return renderSmall(model, G);
  if (family === "systemLarge" || family === "systemExtraLarge") {
    return renderLarge(model, G, family === "systemExtraLarge");
  }
  return renderMedium(model, G);
}

function resolveSlotBackground(ctx, family, posOverride) {
  const meta = storageGetJSON(ctx, BG_META_KEY);
  const sizeGroup =
    family === "systemSmall"
      ? "small"
      : family === "systemLarge" || family === "systemExtraLarge"
      ? "large"
      : "medium";

  let slotKey = "";
  if (posOverride && posOverride !== "auto") {
    if (sizeGroup === "medium" && ["top", "middle", "bottom"].includes(posOverride)) {
      slotKey = `medium_${posOverride}`;
    } else if (sizeGroup === "large" && ["top", "bottom"].includes(posOverride)) {
      slotKey = `large_${posOverride}`;
    } else if (sizeGroup === "small") {
      const norm = posOverride.replace("-", "_");
      slotKey = norm.startsWith("small_") ? norm : `small_${norm}`;
    }
  }

  if (!slotKey) {
    slotKey =
      (meta && meta.defaults && meta.defaults[sizeGroup]) ||
      (sizeGroup === "small"
        ? "small_top_left"
        : sizeGroup === "large"
        ? "large_top"
        : "medium_top");
  }

  let savedUri = "";
  try {
    savedUri = (ctx.storage && ctx.storage.get(BG_SLOT_PREFIX + slotKey)) || "";
  } catch (_) {}

  if (savedUri && savedUri.startsWith("data:image/")) {
    const luma = (meta && meta.luma && meta.luma[slotKey]) || "dark";
    return {
      hasCustomWallpaper: true,
      dataUri: savedUri,
      luma
    };
  }

  // 尚未上传桌面截图时，提供高通透流光棱镜玻璃 SVG 背景（避免出现死黑底板）
  return {
    hasCustomWallpaper: false,
    dataUri: buildDefaultPrismGlassSvg(sizeGroup),
    luma: "dark"
  };
}

function buildDefaultPrismGlassSvg(sizeGroup) {
  const W = sizeGroup === "small" ? 170 : 360;
  const H = sizeGroup === "large" ? 376 : 170;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${H * 2}" viewBox="0 0 ${W} ${H}">` +
    `<defs>` +
    `<linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">` +
    `<stop offset="0%" stop-color="#1E3A5F"/>` +
    `<stop offset="52%" stop-color="#152238"/>` +
    `<stop offset="100%" stop-color="#231942"/>` +
    `</linearGradient>` +
    `<radialGradient id="orb1" cx="18%" cy="18%" r="65%">` +
    `<stop offset="0%" stop-color="#38BDF8" stop-opacity="0.45"/>` +
    `<stop offset="100%" stop-color="#38BDF8" stop-opacity="0"/>` +
    `</radialGradient>` +
    `<radialGradient id="orb2" cx="85%" cy="82%" r="60%">` +
    `<stop offset="0%" stop-color="#A78BFA" stop-opacity="0.40"/>` +
    `<stop offset="100%" stop-color="#A78BFA" stop-opacity="0"/>` +
    `</radialGradient>` +
    `</defs>` +
    `<rect width="${W}" height="${H}" fill="url(#bg)"/>` +
    `<rect width="${W}" height="${H}" fill="url(#orb1)"/>` +
    `<rect width="${W}" height="${H}" fill="url(#orb2)"/>` +
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="24" fill="none" stroke="rgba(255,255,255,0.32)" stroke-width="1.5"/>` +
    `</svg>`;
  return encodeSvgDataUri(svg);
}

/* ============================================================================
 * 1. 基于壁纸区域真实亮度的无卡片排版配色与蚀刻玻璃细线参数
 * ========================================================================== */

function createGlassPalette(tint, wallLuma) {
  const isBright = wallLuma === "bright";
  const showLines = tint !== "pure";
  const showVeil = tint === "tint";

  return {
    mode: tint,
    isBright,
    showLines,
    showVeil,
    // 仅在 tint 模式启用极轻通透漫反射底光（无任何局部卡片框）
    veilGradient: showVeil
      ? {
          type: "linear",
          colors: isBright ? ["#FFFFFF38", "#FFFFFF14"] : ["#09111F24", "#09111F42"],
          startPoint: { x: 0, y: 0 },
          endPoint: { x: 1, y: 1 }
        }
      : null,
    // 0.5pt 蚀刻玻璃极细分区线颜色与峰值不透明度
    lineHex: isBright ? "#0F172A" : "#FFFFFF",
    linePeak: isBright ? 0.24 : 0.38,
    ink: isBright ? "#0B1324" : "#FFFFFF",
    sub: isBright ? "#0F172AD9" : "#FFFFFFDC",
    muted: isBright ? "#0F172A90" : "#FFFFFF96",
    faint: isBright ? "#0F172A66" : "#FFFFFF66",
    cyan: isBright ? "#0284C7" : "#5CE1E6",
    blue: isBright ? "#2563EB" : "#7DD3FC",
    good: isBright ? "#047857" : "#34D399",
    warn: isBright ? "#B45309" : "#FBBF24",
    bad: isBright ? "#BE123C" : "#FB7185"
  };
}

/* ============================================================================
 * 2. 主屏幕小/中/大尺寸无卡片液态玻璃布局（以文字为主 + 极细玻璃线分区）
 * ========================================================================== */

function renderSmall(m, G) {
  const ringUri = buildRingSvgUri(m.score, G.isBright);
  const content = [
    row(
      [
        symbol(m.local.icon, 11, G.cyan),
        txt(
          m.hasWallpaper ? m.local.shortLabel : "点此设透明",
          11,
          m.hasWallpaper ? G.sub : G.cyan,
          "semibold",
          { minScale: 0.72 }
        ),
        spacer(),
        { type: "image", src: ringUri, width: 22, height: 22 }
      ],
      { gap: 5 }
    ),

    spacer(),
    hairlineH(G, 122),
    spacer(),

    col(
      [
        row([
          txt(`${m.proxy.flag} ${m.proxy.regionName}`, 16, G.ink, "bold", { minScale: 0.7 }),
          spacer(),
          m.proxy.colo ? txt(m.proxy.colo, 10, G.cyan, "bold") : null
        ]),
        row([
          txt(m.proxy.ip, 11.5, G.sub, "semibold", { minScale: m.proxy.ip.length > 20 ? 0.44 : 0.65 }),
          spacer()
        ]),
        row([
          txt([m.proxy.asn, m.proxy.org].filter(Boolean).join(" · ") || m.policyLabel, 10, G.muted, "medium", {
            minScale: 0.72
          }),
          spacer()
        ])
      ],
      { gap: 3 }
    ),

    spacer(),
    hairlineH(G, 122),
    spacer(),

    row(
      [
        row(
          [
            txt("直连", 10, G.muted, "medium"),
            spacer(),
            txt(fmtMs(m.direct.ms), 11, msColor(G, m.direct.ms), "bold", { minScale: 0.78 })
          ],
          { flex: 1, gap: 3 }
        ),
        hairlineV(G, 16),
        row(
          [
            txt("代理", 10, G.muted, "medium"),
            spacer(),
            txt(fmtMs(m.proxy.ms), 11, msColor(G, m.proxy.ms), "bold", { minScale: 0.78 })
          ],
          { flex: 1, gap: 3 }
        )
      ],
      { gap: 8 }
    )
  ];

  return wrapGlassWidget(m, G, content, { padding: [13, 14], gap: 4 });
}

function renderMedium(m, G) {
  const ringUri = buildRingSvgUri(m.score, G.isBright);
  const waveUri = buildWaveSvgUri(m.histProxy, m.histDirect, 132, 34, G.isBright);

  const content = [
    // 顶部极简状态文字行（无任何胶囊框）
    row(
      [
        symbol(m.local.icon, 11, G.cyan),
        txt(m.local.label, 11.5, G.ink, "semibold", { minScale: 0.78 }),
        !m.hasWallpaper
          ? row(
              [
                txt("·", 11, G.faint, "bold"),
                symbol("sparkles", 10, G.cyan),
                txt("点此绑定透明壁纸", 10.5, G.cyan, "semibold", { minScale: 0.78 })
              ],
              { gap: 4, url: m.studioUrl }
            )
          : m.local.hasIpv6
          ? row([txt("·", 11, G.faint, "bold"), txt("IPv6", 10.5, G.good, "semibold")], { gap: 4 })
          : null,
        spacer(),
        row(
          [
            symbol("slider.horizontal.3", 10, G.muted),
            txt(m.timeText, 10.5, G.muted, "medium")
          ],
          { gap: 4, url: m.studioUrl }
        )
      ],
      { gap: 5 }
    ),

    // 顶部与主体之间的 0.5pt 蚀刻玻璃极细横线
    spacer(),
    hairlineH(G, 294),
    spacer(),

    // 主体左右两栏文字排版，中间仅用一条极细竖线轻盈分隔
    row(
      [
        // 左栏：出口国家 / 评分 / IP / ASN & PoP
        col(
          [
            row([
              txt(`${m.proxy.flag} ${m.proxy.regionName}`, 16, G.ink, "bold", { minScale: 0.72 }),
              spacer(),
              { type: "image", src: ringUri, width: 24, height: 24 }
            ]),
            row([
              txt(m.proxy.ip, 12, G.sub, "semibold", { minScale: m.proxy.ip.length > 20 ? 0.48 : 0.68 }),
              spacer()
            ]),
            spacer(),
            row([
              txt([m.proxy.asn, m.proxy.org].filter(Boolean).join(" · "), 10.5, G.muted, "medium", {
                minScale: 0.72
              }),
              spacer(),
              m.proxy.colo ? txt(m.proxy.colo, 10.5, G.cyan, "bold") : null
            ])
          ],
          { flex: 1, height: 90, gap: 4 }
        ),

        // 0.5pt 极细渐隐竖向分区线
        hairlineV(G, 80),

        // 右栏：策略组 / 实时延迟 / 纤细曲线 / 直连与媒体延迟
        col(
          [
            row([
              txt(m.policyLabel, 11.5, G.sub, "semibold", { minScale: 0.75 }),
              spacer(),
              txt(fmtMs(m.proxy.ms), 13.5, msColor(G, m.proxy.ms), "bold")
            ]),
            row([
              spacer(),
              { type: "image", src: waveUri, width: 132, height: 34, resizeMode: "contain" },
              spacer()
            ]),
            spacer(),
            row([
              txt(`直连 ${fmtMs(m.direct.ms)}`, 10.5, msColor(G, m.direct.ms), "semibold", { minScale: 0.78 }),
              spacer(),
              txt(`媒体 ${fmtMs(m.services[2].ms)}`, 10.5, msColor(G, m.services[2].ms), "semibold", { minScale: 0.78 })
            ])
          ],
          { flex: 1, height: 90, gap: 4 }
        )
      ],
      { gap: 12, height: 90 }
    )
  ];

  return wrapGlassWidget(m, G, content, { padding: [13, 15], gap: 5 });
}

function renderLarge(m, G, isXL) {
  const lineW = isXL ? 500 : 294;
  const ringUri = buildRingSvgUri(m.score, G.isBright);
  const waveUri = buildWaveSvgUri(m.histProxy, m.histDirect, lineW, 56, G.isBright);

  const serviceColumns = [];
  m.services.forEach((svc, idx) => {
    if (idx > 0) serviceColumns.push(hairlineV(G, 36));
    serviceColumns.push(
      col(
        [
          row(
            [
              symbol(svc.icon, 11, msColor(G, svc.ms)),
              txt(svc.label, 11, G.muted, "medium")
            ],
            { gap: 4 }
          ),
          row([txt(fmtMs(svc.ms), 13.5, msColor(G, svc.ms), "bold", { minScale: 0.78 }), spacer()])
        ],
        { flex: 1, gap: 5 }
      )
    );
  });

  const content = [
    // 顶部标题与状态行
    row(
      [
        symbol("drop.halffull", 12, G.cyan),
        txt(m.title, 13, G.ink, "bold"),
        txt("·", 12, G.faint, "bold"),
        !m.hasWallpaper
          ? row(
              [
                symbol("sparkles", 11, G.cyan),
                txt("点此绑定透明壁纸", 11, G.cyan, "semibold", { minScale: 0.78 })
              ],
              { gap: 4, url: m.studioUrl }
            )
          : row(
              [
                symbol(m.local.icon, 11, G.good),
                txt(m.local.label, 11.5, G.sub, "medium", { minScale: 0.78 })
              ],
              { gap: 4 }
            ),
        spacer(),
        row(
          [
            symbol("slider.horizontal.3", 10, G.muted),
            txt(m.timeText, 11, G.muted, "medium")
          ],
          { gap: 4, url: m.studioUrl }
        )
      ],
      { gap: 5 }
    ),

    hairlineH(G, lineW),

    // 上半区：本地直连 vs 全球出口（极细竖线分区，无卡片）
    row(
      [
        col(
          [
            row([
              symbol("network", 12, G.blue),
              spacer(4),
              txt("本地直连", 12, G.sub, "semibold"),
              spacer(),
              txt(fmtMs(m.direct.ms), 12, msColor(G, m.direct.ms), "bold")
            ]),
            row([txt(`${m.direct.flag} ${m.direct.ip}`, 13.5, G.ink, "bold", { minScale: 0.65 }), spacer()]),
            spacer(),
            kvLine(G, "内网 IP", m.local.ipv4),
            kvLine(G, "协议栈", `${m.local.hasIpv6 ? "IPv4/v6" : "IPv4"} · ${m.local.primaryDns}`)
          ],
          { flex: 1, height: 94, gap: 4 }
        ),

        hairlineV(G, 84),

        col(
          [
            row([
              txt(`${m.proxy.flag} ${m.proxy.regionName}`, 14.5, G.ink, "bold", { minScale: 0.72 }),
              spacer(),
              { type: "image", src: ringUri, width: 24, height: 24 }
            ]),
            row([
              txt(m.proxy.ip, 12.5, G.sub, "semibold", { minScale: m.proxy.ip.length > 20 ? 0.48 : 0.68 }),
              spacer()
            ]),
            spacer(),
            kvLine(G, "运营商", [m.proxy.asn, m.proxy.org].filter(Boolean).join(" ") || "--"),
            kvLine(G, "边缘点", [m.proxy.colo || "Auto", fmtMs(m.proxy.ms)].join(" · "))
          ],
          { flex: 1, height: 94, gap: 4 }
        )
      ],
      { gap: 12, height: 94 }
    ),

    spacer(),
    hairlineH(G, lineW),
    spacer(),

    // 中区：链路脉搏文字标题 + 纤细延迟曲线
    col(
      [
        row(
          [
            symbol("waveform.path.ecg", 12, G.cyan),
            txt(`链路脉搏 · ${m.policyLabel}`, 12, G.ink, "semibold"),
            spacer(),
            txt("● 代理", 10, G.cyan, "semibold"),
            spacer(8),
            txt("● 直连", 10, G.good, "semibold")
          ],
          { gap: 5 }
        ),
        row([
          spacer(),
          { type: "image", src: waveUri, width: lineW, height: 56, resizeMode: "contain" },
          spacer()
        ])
      ],
      { gap: 6 }
    ),

    spacer(),
    hairlineH(G, lineW),
    spacer(),

    // 底部 4 列探测数据（仅以极细竖线分隔）
    row(serviceColumns, { gap: 10, height: 40 })
  ];

  return wrapGlassWidget(m, G, content, { padding: [14, 15], gap: 6 });
}

function wrapGlassWidget(m, G, children, opts = {}) {
  const widget = {
    type: "widget",
    backgroundImage: m.bgImageUri,
    padding: opts.padding || 14,
    gap: opts.gap !== undefined ? opts.gap : 8,
    url: m.tapUrl,
    refreshAfter: m.refreshAfter,
    children: children.filter(Boolean)
  };
  if (G.showVeil && G.veilGradient) {
    return {
      type: "widget",
      backgroundImage: m.bgImageUri,
      padding: 0,
      url: m.tapUrl,
      refreshAfter: m.refreshAfter,
      children: [
        {
          type: "stack",
          direction: "column",
          flex: 1,
          padding: opts.padding || 14,
          gap: opts.gap !== undefined ? opts.gap : 8,
          backgroundGradient: G.veilGradient,
          children: children.filter(Boolean)
        }
      ]
    };
  }
  return widget;
}

/* ============================================================================
 * 3. 锁屏组件与异常兜底
 * ========================================================================== */

function renderInline(m) {
  return {
    type: "widget",
    url: m.tapUrl,
    refreshAfter: m.refreshAfter,
    children: [
      txt(`${m.proxy.flag} ${m.proxy.regionName} ${fmtMs(m.proxy.ms)} · 直连 ${fmtMs(m.direct.ms)}`, 12, null)
    ]
  };
}

function renderCircular(m) {
  return {
    type: "widget",
    padding: 4,
    url: m.tapUrl,
    refreshAfter: m.refreshAfter,
    children: [
      spacer(),
      row([spacer(), txt(m.proxy.countryCode || "NET", 13, null, "bold"), spacer()]),
      row([spacer(), txt(fmtMs(m.proxy.ms), 10, null, "medium"), spacer()]),
      spacer()
    ]
  };
}

function renderRectangular(m) {
  return {
    type: "widget",
    gap: 2,
    url: m.tapUrl,
    refreshAfter: m.refreshAfter,
    children: [
      row([txt(`${m.proxy.flag} ${m.proxy.regionName}`, 13, null, "bold"), spacer(), txt(`${m.score}分`, 12, null, "semibold")]),
      txt(m.proxy.ip, 11, null, "medium"),
      txt(`代理 ${fmtMs(m.proxy.ms)} · 直连 ${fmtMs(m.direct.ms)}`, 11, null, "regular")
    ]
  };
}

function renderEmergencyFallback(ctx, err) {
  const G = createGlassPalette("hairline", "dark");
  const msg = shortenOrg(String((err && err.message) || err || "正在初始化"));
  return {
    type: "widget",
    backgroundImage: buildDefaultPrismGlassSvg("medium"),
    padding: 15,
    gap: 8,
    url: STUDIO_URL,
    refreshAfter: new Date(Date.now() + 5 * 60000).toISOString(),
    children: [
      row([symbol("drop.halffull", 13, G.cyan), spacer(5), txt("Aura Glass", 14, G.ink, "bold"), spacer()]),
      hairlineH(G, 300),
      spacer(),
      row([txt("点此打开液态玻璃壁纸设置", 13, G.ink, "semibold"), spacer()]),
      row([txt(`状态：${msg}`, 11, G.sub, "regular", { maxLines: 2 }), spacer()]),
      spacer()
    ]
  };
}

/* ============================================================================
 * 4. DSL 原语与 0.5pt 蚀刻玻璃线条 / 矢量图形生成器
 * ========================================================================== */

function txt(text, size, color, weight = "regular", extra = {}) {
  const node = {
    type: "text",
    text: String(text == null ? "" : text),
    font: { size, weight },
    maxLines: extra.maxLines || 1
  };
  if (color) node.textColor = color;
  if (extra.minScale) node.minScale = extra.minScale;
  return node;
}

function symbol(name, size, color) {
  const node = {
    type: "image",
    src: `sf-symbol:${name}`,
    width: size,
    height: size
  };
  if (color) node.color = color;
  return node;
}

function row(children, extra = {}) {
  return {
    type: "stack",
    direction: "row",
    alignItems: "center",
    children: children.filter(Boolean),
    ...extra
  };
}

function col(children, extra = {}) {
  return {
    type: "stack",
    direction: "column",
    alignItems: "start",
    children: children.filter(Boolean),
    ...extra
  };
}

function spacer(length) {
  return typeof length === "number" ? { type: "spacer", length } : { type: "spacer" };
}

// 0.47pt (3x 屏 1.4px) 蚀刻玻璃极细横线，两端丝滑渐隐，整数 pt 容器确保全版本 Egern 零解码异常
function hairlineH(G, widthPt) {
  if (!G.showLines) return null;
  const w = Math.max(40, Math.round(widthPt));
  const uri = buildHairlineSvgUri("h", w, G.lineHex, G.linePeak);
  return row([spacer(), { type: "image", src: uri, width: w, height: 1, resizeMode: "contain" }, spacer()], {
    height: 1
  });
}

// 0.47pt (3x 屏 1.4px) 蚀刻玻璃极细竖线，上下两端丝滑渐隐
function hairlineV(G, heightPt) {
  if (!G.showLines) return null;
  const h = Math.max(12, Math.round(heightPt));
  const uri = buildHairlineSvgUri("v", h, G.lineHex, G.linePeak);
  return { type: "image", src: uri, width: 1, height: h, resizeMode: "contain" };
}

function buildHairlineSvgUri(axis, lenPt, colorHex, peakAlpha) {
  const mid = Number(peakAlpha || 0.34).toFixed(2);
  const edge = (Number(peakAlpha || 0.34) * 0.62).toFixed(2);
  if (axis === "h") {
    const pw = lenPt * 3;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="3" viewBox="0 0 ${pw} 3">` +
      `<defs><linearGradient id="hl" x1="0%" y1="0%" x2="100%" y2="0%">` +
      `<stop offset="0%" stop-color="${colorHex}" stop-opacity="0"/>` +
      `<stop offset="10%" stop-color="${colorHex}" stop-opacity="${edge}"/>` +
      `<stop offset="50%" stop-color="${colorHex}" stop-opacity="${mid}"/>` +
      `<stop offset="90%" stop-color="${colorHex}" stop-opacity="${edge}"/>` +
      `<stop offset="100%" stop-color="${colorHex}" stop-opacity="0"/>` +
      `</linearGradient></defs>` +
      `<rect x="0" y="0.8" width="${pw}" height="1.4" fill="url(#hl)"/>` +
      `</svg>`;
    return encodeSvgDataUri(svg);
  }
  const ph = lenPt * 3;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="3" height="${ph}" viewBox="0 0 3 ${ph}">` +
    `<defs><linearGradient id="vl" x1="0%" y1="0%" x2="0%" y2="100%">` +
    `<stop offset="0%" stop-color="${colorHex}" stop-opacity="0"/>` +
    `<stop offset="14%" stop-color="${colorHex}" stop-opacity="${edge}"/>` +
    `<stop offset="50%" stop-color="${colorHex}" stop-opacity="${mid}"/>` +
    `<stop offset="86%" stop-color="${colorHex}" stop-opacity="${edge}"/>` +
    `<stop offset="100%" stop-color="${colorHex}" stop-opacity="0"/>` +
    `</linearGradient></defs>` +
    `<rect x="0.8" y="0" width="1.4" height="${ph}" fill="url(#vl)"/>` +
    `</svg>`;
  return encodeSvgDataUri(svg);
}

function kvLine(G, k, v) {
  return row([
    txt(k, 10, G.muted, "regular"),
    spacer(),
    txt(v || "--", 10.5, G.sub, "medium", { minScale: 0.72 })
  ]);
}

function encodeSvgDataUri(svg) {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg).replace(/'/g, "%27");
}

function buildRingSvgUri(score, isBright) {
  const val = clampNum(score, 0, 100, 88);
  const r = 16.5;
  const c = 2 * Math.PI * r;
  const dash = ((val / 100) * c).toFixed(2);
  const rest = (c - (val / 100) * c).toFixed(2);
  const color = val >= 80 ? (isBright ? "#059669" : "#34D399") : val >= 55 ? (isBright ? "#D97706" : "#FBBF24") : (isBright ? "#E11D48" : "#FB7185");
  const track = isBright ? "rgba(15,23,42,0.16)" : "rgba(255,255,255,0.22)";
  const numFill = isBright ? "#0B1324" : "#FFFFFF";

  // 内部 100% 透明无实色填底，仅留纤细光环与数字悬浮在液态晶体玻璃上
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="126" height="126" viewBox="0 0 42 42">` +
    `<circle cx="21" cy="21" r="${r}" fill="none" stroke="${track}" stroke-width="2.6"/>` +
    `<circle cx="21" cy="21" r="${r}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" ` +
    `stroke-dasharray="${dash} ${rest}" transform="rotate(-90 21 21)"/>` +
    `<text x="21" y="24.6" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="11" font-weight="700" fill="${numFill}">${val}</text>` +
    `</svg>`;

  return encodeSvgDataUri(svg);
}

function buildWaveSvgUri(proxyHist, directHist, W, H, isBright) {
  const pArr = padHistory(proxyHist, 115);
  const dArr = padHistory(directHist, 36);
  const maxVal = Math.max(180, ...pArr, ...dArr) * 1.12;
  const padX = 4;
  const padY = 5;
  const uw = W - padX * 2;
  const uh = H - padY * 2;

  const mapPts = (arr) =>
    arr.map((v, i) => {
      const x = padX + (i / Math.max(1, arr.length - 1)) * uw;
      const ratio = clampNum(v / maxVal, 0.06, 0.94, 0.3);
      const y = padY + uh * (1 - ratio);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
    });

  const pPts = mapPts(pArr);
  const dPts = mapPts(dArr);
  const pPath = smoothPath(pPts);
  const dPath = smoothPath(dPts);
  const last = pPts[pPts.length - 1];
  const first = pPts[0];
  const area = `${pPath} L ${last.x},${H - 2} L ${first.x},${H - 2} Z`;
  const proxyStroke = isBright ? "#0284C7" : "#5CE1E6";
  const directStroke = isBright ? "#059669" : "#34D399";
  const dotFill = isBright ? "#0B1324" : "#FFFFFF";

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 3}" height="${H * 3}" viewBox="0 0 ${W} ${H}">` +
    `<defs>` +
    `<linearGradient id="wg" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="${proxyStroke}" stop-opacity="0.24"/>` +
    `<stop offset="100%" stop-color="${proxyStroke}" stop-opacity="0.0"/>` +
    `</linearGradient>` +
    `</defs>` +
    `<path d="${area}" fill="url(#wg)"/>` +
    `<path d="${dPath}" fill="none" stroke="${directStroke}" stroke-opacity="0.82" stroke-width="1.3" stroke-linecap="round"/>` +
    `<path d="${pPath}" fill="none" stroke="${proxyStroke}" stroke-width="1.8" stroke-linecap="round"/>` +
    `<circle cx="${last.x}" cy="${last.y}" r="2.5" fill="${dotFill}" stroke="${proxyStroke}" stroke-width="1.4"/>` +
    `</svg>`;

  return encodeSvgDataUri(svg);
}

function smoothPath(pts) {
  if (!pts.length) return "";
  if (pts.length === 1) return `M ${pts[0].x},${pts[0].y}`;
  let d = `M ${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? 0 : i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];
    const c1x = (p1.x + (p2.x - p0.x) / 6).toFixed(1);
    const c1y = (p1.y + (p2.y - p0.y) / 6).toFixed(1);
    const c2x = (p2.x - (p3.x - p1.x) / 6).toFixed(1);
    const c2y = (p2.y - (p3.y - p1.y) / 6).toFixed(1);
    d += ` C ${c1x},${c1y} ${c2x},${c2y} ${p2.x},${p2.y}`;
  }
  return d;
}

function padHistory(list, seedFallback) {
  const valid = Array.isArray(list) ? list.filter((n) => typeof n === "number" && n > 0) : [];
  if (valid.length >= 6) return valid.slice(-MAX_POINTS);
  const base = valid.length ? valid[valid.length - 1] : seedFallback;
  const deltas = [-10, 7, -4, 9, -3, 5];
  return deltas.map((d) => Math.max(12, Math.round(base + d))).concat(valid).slice(-MAX_POINTS);
}

/* ============================================================================
 * 5. 极速网络探测与存储工具
 * ========================================================================== */

function withDeadline(promise, ms, fallbackVal) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallbackVal);
      }
    }, ms);

    promise
      .then((res) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(res);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallbackVal);
        }
      });
  });
}

async function httpGetSafe(ctx, url, opts = {}) {
  if (!ctx || !ctx.http || typeof ctx.http.get !== "function") {
    throw new Error("http unavailable");
  }
  const reqOpts = {
    timeout: opts.timeout || 1500,
    headers: { "User-Agent": "Egern-AuraGlass/3.0" }
  };
  if (opts.policy) reqOpts.policy = opts.policy;

  try {
    return await ctx.http.get(url, reqOpts);
  } catch (err) {
    if (opts.policy && opts.fallbackNoPolicy) {
      return await ctx.http.get(url, { timeout: reqOpts.timeout, headers: reqOpts.headers });
    }
    throw err;
  }
}

async function probeLatency(ctx, url, opts = {}) {
  const t0 = Date.now();
  try {
    const resp = await httpGetSafe(ctx, url, opts);
    const ms = Math.max(1, Date.now() - t0);
    const ok = Boolean(resp && resp.status >= 200 && resp.status < 400);
    return { ok, ms: ok ? ms : 0 };
  } catch (_) {
    return { ok: false, ms: 0 };
  }
}

async function probeExitInfo(ctx, policy, timeout) {
  const tasks = [
    (async () => {
      const t0 = Date.now();
      const resp = await httpGetSafe(ctx, "https://www.cloudflare.com/cdn-cgi/trace", {
        policy: policy || undefined,
        timeout,
        fallbackNoPolicy: true
      });
      if (!resp || resp.status !== 200) throw new Error("cf");
      const ms = Math.max(1, Date.now() - t0);
      const kv = {};
      for (const line of String(await resp.text()).split("\n")) {
        const i = line.indexOf("=");
        if (i > 0) kv[line.slice(0, i).trim()] = line.slice(i + 1).trim();
      }
      if (!kv.ip) throw new Error("no ip");
      return { ip: kv.ip, country: kv.loc || "", org: "", asn: "", colo: kv.colo || "", ms };
    })(),
    (async () => {
      const t0 = Date.now();
      const resp = await httpGetSafe(ctx, "https://my.ippure.com/v1/info", {
        policy: policy || undefined,
        timeout,
        fallbackNoPolicy: true
      });
      if (!resp || resp.status !== 200) throw new Error("ippure");
      const ms = Math.max(1, Date.now() - t0);
      const data = JSON.parse(await resp.text());
      if (!data || !data.ip) throw new Error("no ip");
      return {
        ip: cleanStr(data.ip),
        country: cleanStr(data.countryCode),
        org: cleanStr(data.asOrganization),
        asn: data.asn ? `AS${data.asn}` : "",
        colo: "",
        ms
      };
    })()
  ];
  return await firstResolved(tasks, { ip: "", country: "", org: "", asn: "", colo: "", ms: 0 });
}

async function probeDirectIp(ctx, timeout) {
  const tasks = [
    (async () => {
      const t0 = Date.now();
      const resp = await httpGetSafe(ctx, "https://myip.ipip.net/json", { policy: "DIRECT", timeout });
      if (!resp || resp.status !== 200) throw new Error("ipip");
      const ms = Math.max(1, Date.now() - t0);
      const j = JSON.parse(await resp.text());
      const ip = cleanStr(j && j.data && j.data.ip);
      if (!ip) throw new Error("empty");
      return { ip, ms };
    })(),
    (async () => {
      const t0 = Date.now();
      const resp = await httpGetSafe(ctx, "https://checkip.amazonaws.com", { policy: "DIRECT", timeout });
      if (!resp || resp.status !== 200) throw new Error("aws");
      const ms = Math.max(1, Date.now() - t0);
      const ip = cleanStr(await resp.text());
      if (!ip) throw new Error("empty");
      return { ip, ms };
    })()
  ];
  return await firstResolved(tasks, { ip: "", ms: 0 });
}

function firstResolved(promises, fallback) {
  return new Promise((resolve) => {
    let pending = promises.length;
    let done = false;
    if (pending === 0) return resolve(fallback);
    for (const p of promises) {
      p.then((val) => {
        if (!done) {
          done = true;
          resolve(val);
        }
      }).catch(() => {
        pending -= 1;
        if (pending <= 0 && !done) {
          done = true;
          resolve(fallback);
        }
      });
    }
  });
}

function readLocalNetwork(device) {
  const d = device || {};
  const ssid = cleanStr(d.wifi && d.wifi.ssid);
  const carrier = cleanStr(d.cellular && d.cellular.carrier);
  const radio = cleanStr(d.cellular && d.cellular.radio);
  const ipv4 = cleanStr(d.ipv4 && d.ipv4.address) || "未获取";
  const ipv6 = cleanStr(d.ipv6 && d.ipv6.address);
  const dns = Array.isArray(d.dnsServers) && d.dnsServers.length ? d.dnsServers[0] : "Auto";

  if (ssid) {
    return {
      icon: "wifi",
      label: trunc(ssid, 10),
      shortLabel: trunc(ssid, 7),
      ipv4,
      hasIpv6: Boolean(ipv6),
      primaryDns: dns
    };
  }
  if (carrier || radio) {
    const label = [carrier, radio].filter(Boolean).join(" ");
    return {
      icon: "antenna.radiowaves.left.and.right",
      label: trunc(label || "蜂窝数据", 10),
      shortLabel: trunc(carrier || radio || "5G", 7),
      ipv4,
      hasIpv6: Boolean(ipv6),
      primaryDns: dns
    };
  }
  return {
    icon: "network",
    label: ipv4 !== "未获取" ? "本地网络" : "待机网络",
    shortLabel: "网络",
    ipv4,
    hasIpv6: Boolean(ipv6),
    primaryDns: dns
  };
}

function lookupIpSafe(ctx, ip) {
  if (!ctx || typeof ctx.lookupIP !== "function" || !cleanStr(ip)) return null;
  try {
    return ctx.lookupIP(ip) || null;
  } catch (_) {
    return null;
  }
}

function computeQualityScore(directMs, proxyMs, services) {
  const okCount = services.filter((s) => s.ok).length;
  if (okCount === 0 && !directMs && !proxyMs) return 60;
  let s = 44 + okCount * 11;
  if (proxyMs > 0) s += proxyMs < 140 ? 10 : proxyMs < 280 ? 6 : 2;
  if (directMs > 0 && directMs < 100) s += 3;
  return clampNum(Math.round(s), 25, 99, 88);
}

function msColor(G, ms) {
  if (!ms || ms <= 0) return G.muted;
  if (ms <= 160) return G.good;
  if (ms <= 360) return G.warn;
  return G.bad;
}

function fmtMs(ms) {
  return ms && ms > 0 ? `${Math.round(ms)}ms` : "--";
}

function formatClockNow() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function maskIpIfNeeded(ip, hide) {
  const raw = cleanStr(ip);
  if (!raw || !hide) return raw || "--";
  if (raw.includes(".")) {
    const p = raw.split(".");
    if (p.length === 4) return `${p[0]}.${p[1]}.*.*`;
  }
  if (raw.includes(":")) {
    const p = raw.split(":").filter(Boolean);
    return p.length >= 2 ? `${p[0]}:${p[1]}::*` : raw;
  }
  return raw;
}

function countryToFlag(code) {
  const cc = cleanStr(code).toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return "🌐";
  return String.fromCodePoint(127397 + cc.charCodeAt(0), 127397 + cc.charCodeAt(1));
}

function shortenOrg(str) {
  const s = cleanStr(str)
    .replace(/,?\s*(Inc\.?|LLC|Ltd\.?|Limited|Corporation|Corp\.?|Co\.?)/gi, "")
    .trim();
  return trunc(s || "Network", 16);
}

function trunc(str, n) {
  const s = cleanStr(str);
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function normalizeTint(val) {
  const v = cleanStr(val).toLowerCase();
  if (v === "pure" || v === "frameless") return "pure";
  if (v === "tint" || v === "aurora") return "tint";
  return "hairline";
}

function cleanStr(v) {
  return v == null ? "" : String(v).trim();
}

function clampNum(n, min, max, fb) {
  return typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
}

function pushSample(arr, val, limit) {
  const list = Array.isArray(arr) ? arr.filter((x) => typeof x === "number" && x > 0) : [];
  if (typeof val === "number" && val > 0) list.push(Math.round(val));
  return list.slice(-limit);
}

function storageGetJSON(ctx, key) {
  try {
    return (ctx.storage && ctx.storage.getJSON(key)) || null;
  } catch (_) {
    return null;
  }
}

function storageSetJSON(ctx, key, val) {
  try {
    if (ctx.storage) ctx.storage.setJSON(key, val);
  } catch (_) {}
}
