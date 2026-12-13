/**
 * Aura Glass — iOS 26 / iOS 27 原生液态玻璃小组件 (Egern 专用真机兼容版)
 *
 * 针对真机灰屏/空白快照的稳定性保障：
 * 1. 根容器使用真机验证的 "#00000000" 全透明底色，交由 iOS 26/27 ChronoKit 原生渲染液态玻璃折射；
 * 2. 全面移除可能触发旧版 Egern JSONDecoder 类型不匹配的 borderRadius: "auto"、小数 borderWidth、
 *    shadowOffset 以及带空格 rgba 渐变，统一使用纯数值圆角与标准 8 位 #RRGGBBAA 自适应半透明色；
 * 3. 全局 1.9 秒硬超时保护 (Promise.race) + 顶层 try/catch 兜底，彻底杜绝 iOS WidgetKit 首屏快照超时灰屏。
 */

const STORAGE_KEY = "aura_liquid_glass_state_v2";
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
  try {
    return await buildAuraGlassWidget(ctx || {});
  } catch (err) {
    return renderEmergencyFallback(ctx || {}, err);
  }
}

async function buildAuraGlassWidget(ctx) {
  const env = ctx.env || {};
  const family = ctx.widgetFamily || "systemMedium";

  const title = cleanStr(env.WIDGET_TITLE) || "Aura Glass";
  const tint = normalizeTint(env.GLASS_TINT);
  const proxyPolicy = cleanStr(env.PROXY_POLICY);
  const hideIp = String(env.HIDE_IP || "false").trim().toLowerCase() === "true";
  const tapUrl = cleanStr(env.TAP_URL) || "egern://";
  const refreshMinutes = clampNum(parseInt(env.REFRESH_MINUTES || "15", 10), 5, 180, 15);

  const G = createGlassPalette(tint);
  const local = readLocalNetwork(ctx.device);
  const cached = storageGet(ctx, STORAGE_KEY) || {};

  // 所有网络探测统一包裹在 1900ms 全局硬截止时间内，确保绝不触发 iOS WidgetKit 快照超时灰屏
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
    1950,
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

  storageSet(ctx, STORAGE_KEY, {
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

  const model = {
    title,
    tapUrl,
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

/* ============================================================================
 * 1. 真机验证 8 位 Hex 半透明液态玻璃配色 (兼容 iOS 26/27 Clear & Tinted 模式)
 * ========================================================================== */

function createGlassPalette(tint) {
  const dual = (light, dark) => ({ light, dark });

  if (tint === "obsidian") {
    return {
      rootBg: "#00000000",
      cardBg: dual("#0F172A47", "#090E1A54"),
      cardBorder: dual("#FFFFFF66", "#FFFFFF2E"),
      pillBg: dual("#0F172A36", "#FFFFFF14"),
      pillBorder: dual("#FFFFFF4D", "#FFFFFF24"),
      ink: "#FFFFFF",
      sub: "#FFFFFFC7",
      muted: "#FFFFFF8A",
      cyan: "#5CE1E6",
      blue: "#60A5FA",
      good: "#34D399",
      warn: "#FBBF24",
      bad: "#FB7185"
    };
  }

  if (tint === "aurora") {
    return {
      rootBg: "#00000000",
      cardBg: dual("#E6F7FF78", "#38BDF81F"),
      cardBorder: dual("#FFFFFFB8", "#7DD3FC40"),
      pillBg: dual("#F3E8FF66", "#A78BFA1C"),
      pillBorder: dual("#FFFFFF99", "#C4B5FD30"),
      ink: dual("#0B1324", "#FFFFFF"),
      sub: dual("#0F172AC2", "#FFFFFFC7"),
      muted: dual("#0F172A85", "#FFFFFF85"),
      cyan: dual("#0284C7", "#5CE1E6"),
      blue: dual("#4F46E5", "#A78BFA"),
      good: dual("#059669", "#34D399"),
      warn: dual("#D97706", "#FBBF24"),
      bad: dual("#E11D48", "#FB7185")
    };
  }

  // 默认 crystal：纯净无色偏晶透液态玻璃
  return {
    rootBg: "#00000000",
    cardBg: dual("#FFFFFF73", "#FFFFFF17"),
    cardBorder: dual("#FFFFFFB0", "#FFFFFF30"),
    pillBg: dual("#FFFFFF54", "#FFFFFF12"),
    pillBorder: dual("#FFFFFF8C", "#FFFFFF24"),
    ink: dual("#0B1324", "#FFFFFF"),
    sub: dual("#0F172AC2", "#FFFFFFC4"),
    muted: dual("#0F172A82", "#FFFFFF82"),
    cyan: dual("#0284C7", "#38BDF8"),
    blue: dual("#2563EB", "#60A5FA"),
    good: dual("#059669", "#34D399"),
    warn: dual("#D97706", "#FBBF24"),
    bad: dual("#E11D48", "#FB7185")
  };
}

/* ============================================================================
 * 2. 主屏幕小/中/大尺寸液态玻璃布局 (严格遵循真机 Flex/Spacer 约束)
 * ========================================================================== */

function renderSmall(m, G) {
  const ringUri = buildRingSvgUri(m.score);

  return {
    type: "widget",
    backgroundColor: G.rootBg,
    padding: 12,
    gap: 8,
    url: m.tapUrl,
    refreshAfter: m.refreshAfter,
    children: [
      // 顶栏：连接胶囊 + 品质圆环
      row([
        glassPill(G, [
          symbol(m.local.icon, 11, G.cyan),
          txt(m.local.shortLabel, 11, G.ink, "semibold", { minScale: 0.75 })
        ]),
        spacer(),
        { type: "image", src: ringUri, width: 26, height: 26 }
      ]),

      spacer(),

      // 主玻璃舱：出口地区与 IP
      glassCard(
        G,
        [
          row([
            txt(`${m.proxy.flag} ${m.proxy.regionName}`, 14, G.ink, "bold", { minScale: 0.72 }),
            spacer(),
            m.proxy.colo ? txt(m.proxy.colo, 10, G.cyan, "bold") : null
          ]),
          row([txt(m.proxy.ip, 12, G.sub, "semibold", { minScale: 0.65 }), spacer()]),
          row([
            txt([m.proxy.asn, m.proxy.org].filter(Boolean).join(" · ") || m.policyLabel, 10, G.muted, "medium", {
              minScale: 0.72
            }),
            spacer()
          ])
        ],
        { padding: [9, 10], gap: 4, borderRadius: 14 }
      ),

      spacer(),

      // 底栏：直连与代理双胶囊
      row(
        [
          latencyPill(G, "直连", m.direct.ms),
          latencyPill(G, "代理", m.proxy.ms)
        ],
        { gap: 6 }
      )
    ]
  };
}

function renderMedium(m, G) {
  const ringUri = buildRingSvgUri(m.score);
  const waveUri = buildWaveSvgUri(m.histProxy, m.histDirect, 136, 36);

  return {
    type: "widget",
    backgroundColor: G.rootBg,
    padding: 12,
    gap: 8,
    url: m.tapUrl,
    refreshAfter: m.refreshAfter,
    children: [
      // 顶部悬浮状态栏
      row(
        [
          glassPill(G, [
            symbol(m.local.icon, 11, G.cyan),
            txt(m.local.label, 11, G.ink, "semibold", { minScale: 0.75 })
          ]),
          m.local.hasIpv6
            ? glassPill(G, [txt("IPv6", 10, G.good, "bold")], { padding: [3, 7] })
            : null,
          spacer(),
          symbol("clock", 10, G.muted),
          txt(m.timeText, 10, G.muted, "medium")
        ],
        { gap: 6 }
      ),

      spacer(),

      // 左右双联玻璃舱（固定高度避免 Egern flex 纵向撑爆）
      row(
        [
          glassCard(
            G,
            [
              row([
                txt(`${m.proxy.flag} ${m.proxy.regionName}`, 14, G.ink, "bold", { minScale: 0.72 }),
                spacer(),
                { type: "image", src: ringUri, width: 26, height: 26 }
              ]),
              row([txt(m.proxy.ip, 12, G.sub, "bold", { minScale: 0.65 }), spacer()]),
              spacer(),
              row([
                txt([m.proxy.asn, m.proxy.org].filter(Boolean).join(" · "), 10, G.muted, "medium", {
                  minScale: 0.7
                }),
                spacer(),
                m.proxy.colo ? txt(m.proxy.colo, 10, G.cyan, "bold") : null
              ])
            ],
            { flex: 1, height: 96, padding: [9, 10], gap: 4, borderRadius: 15 }
          ),

          glassCard(
            G,
            [
              row([
                txt(m.policyLabel, 11, G.sub, "semibold", { minScale: 0.75 }),
                spacer(),
                txt(fmtMs(m.proxy.ms), 11, msColor(G, m.proxy.ms), "bold")
              ]),
              row([
                spacer(),
                { type: "image", src: waveUri, width: 136, height: 36, resizeMode: "contain" },
                spacer()
              ]),
              spacer(),
              row([
                txt(`直连 ${fmtMs(m.direct.ms)}`, 10, msColor(G, m.direct.ms), "semibold", { minScale: 0.75 }),
                spacer(),
                txt(`媒体 ${fmtMs(m.services[2].ms)}`, 10, msColor(G, m.services[2].ms), "semibold", { minScale: 0.75 })
              ])
            ],
            { flex: 1, height: 96, padding: [9, 10], gap: 3, borderRadius: 15 }
          )
        ],
        { gap: 8, height: 96 }
      )
    ]
  };
}

function renderLarge(m, G, isXL) {
  const waveW = isXL ? 500 : 282;
  const ringUri = buildRingSvgUri(m.score);
  const waveUri = buildWaveSvgUri(m.histProxy, m.histDirect, waveW, 56);

  return {
    type: "widget",
    backgroundColor: G.rootBg,
    padding: 14,
    gap: 9,
    url: m.tapUrl,
    refreshAfter: m.refreshAfter,
    children: [
      // 1. 顶部液态玻璃悬浮栏
      row(
        [
          glassPill(G, [
            symbol("drop.halffull", 12, G.cyan),
            txt(m.title, 12, G.ink, "bold")
          ]),
          glassPill(G, [
            symbol(m.local.icon, 11, G.good),
            txt(m.local.label, 11, G.sub, "medium", { minScale: 0.75 })
          ]),
          spacer(),
          txt(m.timeText, 11, G.muted, "medium")
        ],
        { gap: 6 }
      ),

      // 2. 双联主透视玻璃舱
      row(
        [
          glassCard(
            G,
            [
              row([
                symbol("network", 12, G.blue),
                spacer(4),
                txt("本地与直连", 12, G.sub, "semibold"),
                spacer(),
                txt(fmtMs(m.direct.ms), 11, msColor(G, m.direct.ms), "bold")
              ]),
              row([txt(`${m.direct.flag} ${m.direct.ip}`, 13, G.ink, "bold", { minScale: 0.68 }), spacer()]),
              spacer(),
              kvLine(G, "内网 IP", m.local.ipv4),
              kvLine(G, "协议栈", `${m.local.hasIpv6 ? "IPv4/v6" : "IPv4"} · ${m.local.primaryDns}`)
            ],
            { flex: 1, height: 104, padding: [10, 11], gap: 4, borderRadius: 16 }
          ),

          glassCard(
            G,
            [
              row([
                txt(`${m.proxy.flag} ${m.proxy.regionName}`, 13, G.ink, "bold", { minScale: 0.72 }),
                spacer(),
                { type: "image", src: ringUri, width: 24, height: 24 }
              ]),
              row([txt(m.proxy.ip, 13, G.ink, "bold", { minScale: 0.68 }), spacer()]),
              spacer(),
              kvLine(G, "运营商", [m.proxy.asn, m.proxy.org].filter(Boolean).join(" ") || "--"),
              kvLine(G, "边缘点", [m.proxy.colo || "Auto", fmtMs(m.proxy.ms)].join(" · "))
            ],
            { flex: 1, height: 104, padding: [10, 11], gap: 4, borderRadius: 16 }
          )
        ],
        { gap: 9, height: 104 }
      ),

      spacer(),

      // 3. 中部双轨延迟液态波形舱
      glassCard(
        G,
        [
          row(
            [
              symbol("waveform.path.ecg", 12, G.cyan),
              txt(`链路脉搏 · ${m.policyLabel}`, 12, G.ink, "semibold"),
              spacer(),
              txt("● 代理", 10, "#38BDF8", "semibold"),
              spacer(6),
              txt("● 直连", 10, "#34D399", "semibold")
            ],
            { gap: 5 }
          ),
          row([
            spacer(),
            { type: "image", src: waveUri, width: waveW, height: 56, resizeMode: "contain" },
            spacer()
          ])
        ],
        { padding: [10, 12], gap: 6, borderRadius: 16 }
      ),

      spacer(),

      // 4. 底部四联服务折射矩阵
      row(
        m.services.map((svc) =>
          glassCard(
            G,
            [
              row([
                symbol(svc.icon, 12, msColor(G, svc.ms)),
                spacer(),
                txt(svc.ok ? "●" : "○", 9, msColor(G, svc.ms), "bold")
              ]),
              row([txt(svc.label, 11, G.sub, "semibold"), spacer()]),
              row([txt(fmtMs(svc.ms), 11, G.ink, "bold", { minScale: 0.75 }), spacer()])
            ],
            { flex: 1, height: 64, padding: [8, 9], gap: 3, borderRadius: 14 }
          )
        ),
        { gap: 7, height: 64 }
      )
    ]
  };
}

/* ============================================================================
 * 3. 锁屏组件与异常安全兜底视图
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
  const G = createGlassPalette("crystal");
  const msg = shortenOrg(String((err && err.message) || err || "正在初始化"));
  return {
    type: "widget",
    backgroundColor: G.rootBg,
    padding: 14,
    gap: 6,
    refreshAfter: new Date(Date.now() + 5 * 60000).toISOString(),
    children: [
      row([symbol("drop.halffull", 14, G.cyan), spacer(5), txt("Aura Glass", 14, G.ink, "bold"), spacer()]),
      spacer(),
      glassCard(
        G,
        [
          row([txt("液态玻璃组件已就绪", 13, G.ink, "semibold"), spacer()]),
          row([txt(`状态：${msg}`, 11, G.sub, "regular", { maxLines: 2 }), spacer()])
        ],
        { padding: [10, 12], gap: 4, borderRadius: 14 }
      ),
      spacer()
    ]
  };
}

/* ============================================================================
 * 4. 基础 DSL 构造器 (无实验性属性，100% 兼容各版本 Egern)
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

function spacer(length) {
  return typeof length === "number" ? { type: "spacer", length } : { type: "spacer" };
}

function glassCard(G, children, opts = {}) {
  const node = {
    type: "stack",
    direction: "column",
    alignItems: "start",
    padding: opts.padding || [10, 10],
    gap: opts.gap !== undefined ? opts.gap : 4,
    backgroundColor: G.cardBg,
    borderRadius: typeof opts.borderRadius === "number" ? opts.borderRadius : 15,
    borderWidth: 1,
    borderColor: G.cardBorder,
    children: children.filter(Boolean)
  };
  if (opts.flex !== undefined) node.flex = opts.flex;
  if (opts.height !== undefined) node.height = opts.height;
  return node;
}

function glassPill(G, children, opts = {}) {
  const node = {
    type: "stack",
    direction: "row",
    alignItems: "center",
    padding: opts.padding || [4, 9],
    gap: opts.gap !== undefined ? opts.gap : 5,
    backgroundColor: G.pillBg,
    borderRadius: typeof opts.borderRadius === "number" ? opts.borderRadius : 99,
    borderWidth: 1,
    borderColor: G.pillBorder,
    children: children.filter(Boolean)
  };
  if (opts.flex !== undefined) node.flex = opts.flex;
  if (opts.height !== undefined) node.height = opts.height;
  return node;
}

function latencyPill(G, label, ms) {
  return glassPill(
    G,
    [
      txt(label, 10, G.sub, "medium"),
      spacer(),
      txt(fmtMs(ms), 10, msColor(G, ms), "bold")
    ],
    { flex: 1, height: 24, padding: [4, 8], borderRadius: 11 }
  );
}

function kvLine(G, k, v) {
  return row([
    txt(k, 10, G.muted, "regular"),
    spacer(),
    txt(v || "--", 10, G.sub, "medium", { minScale: 0.72 })
  ]);
}

/* ============================================================================
 * 5. 真机验证 SVG 矢量图形编码器 (显式 3x 栅格尺寸 + URL 编码)
 * ========================================================================== */

function encodeSvgDataUri(svg) {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg).replace(/'/g, "%27");
}

function buildRingSvgUri(score) {
  const val = clampNum(score, 0, 100, 88);
  const r = 16;
  const c = 2 * Math.PI * r;
  const dash = ((val / 100) * c).toFixed(2);
  const rest = (c - (val / 100) * c).toFixed(2);
  const color = val >= 80 ? "#34D399" : val >= 55 ? "#FBBF24" : "#FB7185";

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="126" height="126" viewBox="0 0 42 42">` +
    `<circle cx="21" cy="21" r="${r}" fill="rgba(15,23,42,0.22)" stroke="rgba(255,255,255,0.28)" stroke-width="3.4"/>` +
    `<circle cx="21" cy="21" r="${r}" fill="none" stroke="${color}" stroke-width="3.4" stroke-linecap="round" ` +
    `stroke-dasharray="${dash} ${rest}" transform="rotate(-90 21 21)"/>` +
    `<text x="21" y="24.6" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="10.5" font-weight="700" fill="#FFFFFF">${val}</text>` +
    `</svg>`;

  return encodeSvgDataUri(svg);
}

function buildWaveSvgUri(proxyHist, directHist, W, H) {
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

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 3}" height="${H * 3}" viewBox="0 0 ${W} ${H}">` +
    `<defs>` +
    `<linearGradient id="wg" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="#38BDF8" stop-opacity="0.32"/>` +
    `<stop offset="100%" stop-color="#38BDF8" stop-opacity="0.0"/>` +
    `</linearGradient>` +
    `</defs>` +
    `<path d="${area}" fill="url(#wg)"/>` +
    `<path d="${dPath}" fill="none" stroke="#34D399" stroke-opacity="0.85" stroke-width="1.6" stroke-linecap="round"/>` +
    `<path d="${pPath}" fill="none" stroke="#38BDF8" stroke-width="2.1" stroke-linecap="round"/>` +
    `<circle cx="${last.x}" cy="${last.y}" r="2.8" fill="#FFFFFF" stroke="#38BDF8" stroke-width="1.6"/>` +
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
 * 6. 极速并发网络探测 (1.9s 硬超时上限) 与辅助工具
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
    headers: { "User-Agent": "Egern-AuraGlass/2.0" }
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
  // 两个快速出口源并发竞速，谁先返回用谁，绝不串行苦等
  const tasks = [
    (async () => {
      const t0 = Date.now();
      const resp = await httpGetSafe(ctx, "https://www.cloudflare.com/cdn-cgi/trace", {
        policy: policy || undefined,
        timeout,
        fallbackNoPolicy: true
      });
      if (!resp || resp.status !== 200) throw new Error("cf status");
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
      if (!resp || resp.status !== 200) throw new Error("ippure status");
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
      label: trunc(ssid, 12),
      shortLabel: trunc(ssid, 8),
      ipv4,
      hasIpv6: Boolean(ipv6),
      primaryDns: dns
    };
  }
  if (carrier || radio) {
    const label = [carrier, radio].filter(Boolean).join(" ");
    return {
      icon: "antenna.radiowaves.left.and.right",
      label: trunc(label || "蜂窝数据", 12),
      shortLabel: trunc(carrier || radio || "5G", 8),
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
  if (v === "aurora" || v === "obsidian") return v;
  return "crystal";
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

function storageGet(ctx, key) {
  try {
    return (ctx.storage && ctx.storage.getJSON(key)) || null;
  } catch (_) {
    return null;
  }
}

function storageSet(ctx, key, val) {
  try {
    if (ctx.storage) ctx.storage.setJSON(key, val);
  } catch (_) {}
}
