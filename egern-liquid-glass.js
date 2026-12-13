/**
 * Aura Glass — iOS 26 / iOS 27 Native Liquid Glass Widget for Egern
 *
 * 原生液态玻璃实现原理：
 * 1. 根容器 (type: "widget") 使用完全透明色 "#00000000"，不设置任何不透明背景图或实色渐变，
 *    使 Egern 底层的 WidgetKit containerBackground 直接向 iOS 26/27 SpringBoard (ChronoKit)
 *    暴露透明画布，由系统硬件级着色器原生接管实时壁纸折射、边缘透镜畸变与环境高光。
 * 2. 内部所有悬浮舱体与胶囊均杜绝实色 (alpha = 1.0) 填充，全部采用自适应低透明度斜向高光渐变
 *    与 0.8pt 菲涅尔高光细描边，彻底避免 iOS 26/27「清透 (Clear) / 色调 (Tinted)」模式下实色块被系统泛白的问题。
 */

const STORAGE_KEY = "aura_liquid_glass_telemetry_v1";
const MAX_HISTORY_POINTS = 12;

const REGION_NAMES_ZH = {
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
  const env = (ctx && ctx.env) || {};
  const family = (ctx && ctx.widgetFamily) || "systemMedium";

  const title = cleanText(env.WIDGET_TITLE) || "Aura Glass";
  const glassTint = normalizeTint(env.GLASS_TINT);
  const proxyPolicy = cleanText(env.PROXY_POLICY);
  const hideIp = String(env.HIDE_IP || "false").trim().toLowerCase() === "true";
  const tapUrl = cleanText(env.TAP_URL) || "egern://";
  const refreshMinutes = clampNumber(parseInt(env.REFRESH_MINUTES || "15", 10), 3, 180, 15);

  const G = createLiquidGlassTokens(glassTint);
  const localInfo = readDeviceLink(ctx ? ctx.device : null);
  const cached = readStorageJSON(ctx, STORAGE_KEY) || { historyDirect: [], historyProxy: [] };

  // 并发探测：直连延迟、代理出口与延迟、核心服务连通性
  const [directLatencyRes, proxyTraceRes, directIpRes, githubRes, aiRes, mediaRes] =
    await Promise.all([
      measureLatency(ctx, "http://connect.rom.miui.com/generate_204", {
        policy: "DIRECT",
        timeout: 2600
      }),
      fetchCloudflareTrace(ctx, proxyPolicy, 3200),
      fetchDirectExitIp(ctx, 2800),
      measureLatency(ctx, "https://www.gstatic.com/generate_204", {
        policy: proxyPolicy || undefined,
        timeout: 2800,
        allowPolicyFallback: true
      }),
      measureLatency(ctx, "https://chatgpt.com/favicon.ico", {
        method: "HEAD",
        policy: proxyPolicy || undefined,
        timeout: 3000,
        allowPolicyFallback: true
      }),
      measureLatency(ctx, "https://i.ytimg.com/generate_204", {
        policy: proxyPolicy || undefined,
        timeout: 2800,
        allowPolicyFallback: true
      })
    ]);

  // 解析代理/全球出口信息 + Egern 原生离线 ASN/Geo 查询
  const proxyIp = proxyTraceRes.ip || cached.lastProxyIp || "";
  const proxyGeo = lookupIpSafe(ctx, proxyIp);
  const proxyCountry = (
    (proxyGeo && proxyGeo.country) ||
    proxyTraceRes.loc ||
    cached.lastProxyCountry ||
    ""
  ).toUpperCase();
  const proxyOrg = shortenOrg(
    (proxyGeo && proxyGeo.organization) || cached.lastProxyOrg || "Global Transit"
  );
  const proxyAsn =
    proxyGeo && proxyGeo.asn
      ? `AS${proxyGeo.asn}`
      : cached.lastProxyAsn || "";
  const proxyColo = proxyTraceRes.colo || cached.lastProxyColo || "";
  const proxyHttpVer = formatHttpProtocol(proxyTraceRes.http);
  const proxyMs = proxyTraceRes.latencyMs;

  // 解析直连出口信息
  const directIp = directIpRes.ip || cached.lastDirectIp || localInfo.ipv4;
  const directGeo = lookupIpSafe(ctx, directIp);
  const directCountry = ((directGeo && directGeo.country) || "CN").toUpperCase();
  const directMs = directLatencyRes.ok ? directLatencyRes.ms : directIpRes.latencyMs;

  // 更新 12 点滚动延迟历史，用于绘制液态贝塞尔波形图
  const historyDirect = pushHistory(cached.historyDirect, directMs, MAX_HISTORY_POINTS);
  const historyProxy = pushHistory(cached.historyProxy, proxyMs, MAX_HISTORY_POINTS);

  writeStorageJSON(ctx, STORAGE_KEY, {
    lastProxyIp: proxyIp,
    lastProxyCountry: proxyCountry,
    lastProxyOrg: proxyOrg,
    lastProxyAsn: proxyAsn,
    lastProxyColo: proxyColo,
    lastDirectIp: directIp,
    historyDirect,
    historyProxy,
    updatedAt: Date.now()
  });

  const services = [
    { id: "global", label: "Global", icon: "globe.americas.fill", ms: githubRes.ms, ok: githubRes.ok },
    { id: "ai", label: "AI 引擎", icon: "sparkles", ms: aiRes.ms, ok: aiRes.ok },
    { id: "media", label: "流媒体", icon: "play.tv.fill", ms: mediaRes.ms, ok: mediaRes.ok },
    { id: "direct", label: "直连", icon: "bolt.horizontal.fill", ms: directMs, ok: directMs > 0 }
  ];

  const qualityScore = computeLinkQualityScore({
    directMs,
    proxyMs,
    services
  });

  const telemetry = {
    title,
    tapUrl,
    refreshAfter: new Date(Date.now() + refreshMinutes * 60 * 1000).toISOString(),
    nowIso: new Date().toISOString(),
    policyLabel: proxyPolicy || "智能路由",
    local: localInfo,
    direct: {
      ip: formatDisplayIp(directIp, hideIp),
      country: directCountry,
      flag: countryToFlag(directCountry),
      ms: directMs
    },
    proxy: {
      ip: formatDisplayIp(proxyIp || "未获取", hideIp),
      country: proxyCountry || "--",
      regionName: REGION_NAMES_ZH[proxyCountry] || proxyCountry || "未知区域",
      flag: countryToFlag(proxyCountry),
      org: proxyOrg,
      asn: proxyAsn,
      colo: proxyColo,
      httpVer: proxyHttpVer,
      ms: proxyMs
    },
    services,
    qualityScore,
    historyDirect,
    historyProxy
  };

  // 锁定屏幕组件分支
  if (family === "accessoryInline") {
    return renderAccessoryInline(telemetry);
  }
  if (family === "accessoryCircular") {
    return renderAccessoryCircular(telemetry, G);
  }
  if (family === "accessoryRectangular") {
    return renderAccessoryRectangular(telemetry, G);
  }

  // 主屏幕原生液态玻璃尺寸分支
  if (family === "systemSmall") {
    return renderSmallGlass(telemetry, G);
  }
  if (family === "systemLarge" || family === "systemExtraLarge") {
    return renderLargeGlass(telemetry, G, family === "systemExtraLarge");
  }
  return renderMediumGlass(telemetry, G);
}

/* ============================================================================
 * 1. iOS 26 / iOS 27 原生液态玻璃光学配色令牌 (Zero-Opaque Optical Tokens)
 * ========================================================================== */

function createLiquidGlassTokens(tint) {
  const dual = (light, dark) => ({ light, dark });

  // 根容器保持绝对透明 (#00000000)，交由 iOS 26/27 ChronoKit 原生渲染实时液态玻璃折射
  const rootTransparent = "#00000000";

  if (tint === "obsidian") {
    // 暗曜熏黑液态玻璃：针对高亮度浅色壁纸增强对比度，同时保留穿透折射感
    return {
      root: rootTransparent,
      chamberGradient: {
        type: "linear",
        colors: [
          dual("rgba(18, 24, 38, 0.30)", "rgba(255, 255, 255, 0.13)"),
          dual("rgba(12, 17, 28, 0.18)", "rgba(255, 255, 255, 0.04)"),
          dual("rgba(22, 30, 46, 0.25)", "rgba(255, 255, 255, 0.08)")
        ],
        stops: [0, 0.52, 1],
        startPoint: { x: 0, y: 0 },
        endPoint: { x: 1, y: 1 }
      },
      pillGradient: {
        type: "linear",
        colors: [
          dual("rgba(18, 24, 38, 0.24)", "rgba(255, 255, 255, 0.11)"),
          dual("rgba(12, 17, 28, 0.14)", "rgba(255, 255, 255, 0.05)")
        ],
        stops: [0, 1],
        startPoint: { x: 0, y: 0 },
        endPoint: { x: 1, y: 1 }
      },
      rimBorder: dual("rgba(255, 255, 255, 0.45)", "rgba(255, 255, 255, 0.22)"),
      pillBorder: dual("rgba(255, 255, 255, 0.34)", "rgba(255, 255, 255, 0.15)"),
      hairline: dual("rgba(255, 255, 255, 0.22)", "rgba(255, 255, 255, 0.12)"),
      inkPrimary: "#FFFFFF",
      inkSecondary: "rgba(255, 255, 255, 0.78)",
      inkMuted: "rgba(255, 255, 255, 0.54)",
      accentCyan: "#5CE1E6",
      accentBlue: "#60A5FA",
      good: "#34D399",
      warn: "#FBBF24",
      bad: "#FB7185",
      textShadow: "rgba(0, 0, 0, 0.26)"
    };
  }

  if (tint === "aurora") {
    // 极光色散液态玻璃：模拟曲面玻璃边缘的青紫棱镜色散光晕
    return {
      root: rootTransparent,
      chamberGradient: {
        type: "linear",
        colors: [
          dual("rgba(224, 247, 255, 0.44)", "rgba(96, 215, 255, 0.15)"),
          dual("rgba(255, 255, 255, 0.16)", "rgba(255, 255, 255, 0.04)"),
          dual("rgba(238, 224, 255, 0.34)", "rgba(182, 138, 255, 0.12)")
        ],
        stops: [0, 0.5, 1],
        startPoint: { x: 0, y: 0 },
        endPoint: { x: 1, y: 1 }
      },
      pillGradient: {
        type: "linear",
        colors: [
          dual("rgba(255, 255, 255, 0.36)", "rgba(140, 220, 255, 0.11)"),
          dual("rgba(240, 232, 255, 0.20)", "rgba(182, 138, 255, 0.06)")
        ],
        stops: [0, 1],
        startPoint: { x: 0, y: 0 },
        endPoint: { x: 1, y: 1 }
      },
      rimBorder: dual("rgba(255, 255, 255, 0.72)", "rgba(180, 235, 255, 0.26)"),
      pillBorder: dual("rgba(255, 255, 255, 0.56)", "rgba(185, 225, 255, 0.18)"),
      hairline: dual("rgba(255, 255, 255, 0.42)", "rgba(255, 255, 255, 0.12)"),
      inkPrimary: dual("#0A1224", "#FFFFFF"),
      inkSecondary: dual("rgba(12, 22, 44, 0.74)", "rgba(255, 255, 255, 0.78)"),
      inkMuted: dual("rgba(12, 22, 44, 0.50)", "rgba(255, 255, 255, 0.52)"),
      accentCyan: dual("#0284C7", "#5CE1E6"),
      accentBlue: dual("#4F46E5", "#A78BFA"),
      good: dual("#059669", "#34D399"),
      warn: dual("#D97706", "#FBBF24"),
      bad: dual("#E11D48", "#FB7185"),
      textShadow: "rgba(0, 0, 0, 0.14)"
    };
  }

  // 默认 crystal（纯净原色晶透液态玻璃）：完全无色偏，最大化还原 iOS 26/27 原生玻璃光泽
  return {
    root: rootTransparent,
    chamberGradient: {
      type: "linear",
      colors: [
        dual("rgba(255, 255, 255, 0.44)", "rgba(255, 255, 255, 0.14)"),
        dual("rgba(255, 255, 255, 0.15)", "rgba(255, 255, 255, 0.04)"),
        dual("rgba(255, 255, 255, 0.28)", "rgba(255, 255, 255, 0.09)")
      ],
      stops: [0, 0.52, 1],
      startPoint: { x: 0, y: 0 },
      endPoint: { x: 1, y: 1 }
    },
    pillGradient: {
      type: "linear",
      colors: [
        dual("rgba(255, 255, 255, 0.34)", "rgba(255, 255, 255, 0.10)"),
        dual("rgba(255, 255, 255, 0.18)", "rgba(255, 255, 255, 0.04)")
      ],
      stops: [0, 1],
      startPoint: { x: 0, y: 0 },
      endPoint: { x: 1, y: 1 }
    },
    rimBorder: dual("rgba(255, 255, 255, 0.68)", "rgba(255, 255, 255, 0.22)"),
    pillBorder: dual("rgba(255, 255, 255, 0.52)", "rgba(255, 255, 255, 0.15)"),
    hairline: dual("rgba(255, 255, 255, 0.40)", "rgba(255, 255, 255, 0.11)"),
    inkPrimary: dual("#0B1324", "#FFFFFF"),
    inkSecondary: dual("rgba(15, 23, 42, 0.74)", "rgba(255, 255, 255, 0.76)"),
    inkMuted: dual("rgba(15, 23, 42, 0.50)", "rgba(255, 255, 255, 0.50)"),
    accentCyan: dual("#0284C7", "#38BDF8"),
    accentBlue: dual("#2563EB", "#60A5FA"),
    good: dual("#059669", "#34D399"),
    warn: dual("#D97706", "#FBBF24"),
    bad: dual("#E11D48", "#FB7185"),
    textShadow: "rgba(0, 0, 0, 0.14)"
  };
}

/* ============================================================================
 * 2. 主屏幕多尺寸液态玻璃视图渲染器 (Small / Medium / Large / ExtraLarge)
 * ========================================================================== */

function renderSmallGlass(t, G) {
  const ringSvg = buildLiquidRingSvg(t.qualityScore);

  return {
    type: "widget",
    backgroundColor: G.root,
    padding: 12,
    gap: 8,
    url: t.tapUrl,
    refreshAfter: t.refreshAfter,
    children: [
      // 顶部：网络状态胶囊 + 光学品质圆环
      {
        type: "stack",
        direction: "row",
        alignItems: "center",
        gap: 6,
        children: [
          glassPill(
            G,
            [
              {
                type: "image",
                src: `sf-symbol:${t.local.icon}`,
                width: 11,
                height: 11,
                color: G.accentCyan
              },
              {
                type: "text",
                text: t.local.shortLabel,
                font: { size: 11, weight: "semibold" },
                textColor: G.inkPrimary,
                maxLines: 1,
                minScale: 0.75
              }
            ],
            { padding: [4, 8], borderRadius: 99 }
          ),
          { type: "spacer" },
          {
            type: "image",
            src: ringSvg,
            width: 26,
            height: 26
          }
        ]
      },

      // 中部：出口地区与 ASN 主玻璃透镜舱
      glassChamber(
        G,
        [
          {
            type: "stack",
            direction: "row",
            alignItems: "center",
            gap: 5,
            children: [
              {
                type: "text",
                text: `${t.proxy.flag} ${t.proxy.regionName}`,
                font: { size: 14, weight: "bold" },
                textColor: G.inkPrimary,
                maxLines: 1,
                minScale: 0.75,
                shadowColor: G.textShadow,
                shadowRadius: 2,
                shadowOffset: { x: 0, y: 1 }
              },
              { type: "spacer" },
              t.proxy.colo
                ? {
                    type: "text",
                    text: t.proxy.colo,
                    font: { size: 10, weight: "bold", family: "Menlo" },
                    textColor: G.accentCyan,
                    maxLines: 1
                  }
                : { type: "spacer", length: 1 }
            ]
          },
          {
            type: "text",
            text: t.proxy.ip,
            font: { size: 11, weight: "medium", family: "Menlo" },
            textColor: G.inkSecondary,
            maxLines: 1,
            minScale: 0.7
          },
          {
            type: "text",
            text: [t.proxy.asn, t.proxy.org].filter(Boolean).join(" · "),
            font: { size: 10, weight: "regular" },
            textColor: G.inkMuted,
            maxLines: 1,
            minScale: 0.75
          }
        ],
        { padding: [8, 10], gap: 3, flex: 1 }
      ),

      // 底部：直连与代理双延迟折射胶囊
      {
        type: "stack",
        direction: "row",
        alignItems: "center",
        gap: 6,
        children: [
          miniLatencyPill(G, "直连", t.direct.ms),
          miniLatencyPill(G, "代理", t.proxy.ms)
        ]
      }
    ]
  };
}

function renderMediumGlass(t, G) {
  const waveSvg = buildLiquidWaveSvg(t.historyProxy, t.historyDirect, 176, 48);
  const ringSvg = buildLiquidRingSvg(t.qualityScore);

  return {
    type: "widget",
    backgroundColor: G.root,
    padding: 12,
    gap: 8,
    url: t.tapUrl,
    refreshAfter: t.refreshAfter,
    children: [
      // 顶部悬浮状态栏
      {
        type: "stack",
        direction: "row",
        alignItems: "center",
        gap: 6,
        children: [
          glassPill(
            G,
            [
              {
                type: "image",
                src: `sf-symbol:${t.local.icon}`,
                width: 12,
                height: 12,
                color: G.accentCyan
              },
              {
                type: "text",
                text: t.local.label,
                font: { size: 11, weight: "semibold" },
                textColor: G.inkPrimary,
                maxLines: 1,
                minScale: 0.8
              }
            ],
            { padding: [4, 9], borderRadius: 99 }
          ),
          t.local.hasIpv6
            ? glassPill(
                G,
                [
                  {
                    type: "text",
                    text: "IPv6",
                    font: { size: 10, weight: "bold", family: "Menlo" },
                    textColor: G.good
                  }
                ],
                { padding: [4, 7], borderRadius: 99 }
              )
            : { type: "spacer", length: 1 },
          { type: "spacer" },
          {
            type: "image",
            src: "sf-symbol:clock",
            width: 10,
            height: 10,
            color: G.inkMuted
          },
          {
            type: "date",
            date: t.nowIso,
            format: "relative",
            font: { size: 10, weight: "medium" },
            textColor: G.inkMuted,
            maxLines: 1
          }
        ]
      },

      // 主体双透镜玻璃舱（1:1.15 黄金分栏）
      {
        type: "stack",
        direction: "row",
        alignItems: "center",
        gap: 8,
        flex: 1,
        children: [
          // 左舱：代理出口透视 + 光学评分环
          glassChamber(
            G,
            [
              {
                type: "stack",
                direction: "row",
                alignItems: "center",
                gap: 6,
                children: [
                  {
                    type: "text",
                    text: `${t.proxy.flag} ${t.proxy.regionName}`,
                    font: { size: 15, weight: "bold" },
                    textColor: G.inkPrimary,
                    maxLines: 1,
                    minScale: 0.75,
                    shadowColor: G.textShadow,
                    shadowRadius: 2,
                    shadowOffset: { x: 0, y: 1 }
                  },
                  { type: "spacer" },
                  {
                    type: "image",
                    src: ringSvg,
                    width: 28,
                    height: 28
                  }
                ]
              },
              {
                type: "text",
                text: t.proxy.ip,
                font: { size: 12, weight: "semibold", family: "Menlo" },
                textColor: G.inkSecondary,
                maxLines: 1,
                minScale: 0.72
              },
              { type: "spacer" },
              {
                type: "stack",
                direction: "row",
                alignItems: "center",
                gap: 5,
                children: [
                  {
                    type: "text",
                    text: [t.proxy.asn, t.proxy.org].filter(Boolean).join(" · "),
                    font: { size: 10, weight: "medium" },
                    textColor: G.inkMuted,
                    maxLines: 1,
                    minScale: 0.75,
                    flex: 1
                  },
                  t.proxy.colo
                    ? {
                        type: "text",
                        text: t.proxy.colo,
                        font: { size: 10, weight: "bold", family: "Menlo" },
                        textColor: G.accentCyan
                      }
                    : { type: "spacer", length: 1 }
                ]
              }
            ],
            { flex: 10, padding: [10, 11], gap: 4 }
          ),

          // 右舱：液态波形曲线 + 三路实时探针
          glassChamber(
            G,
            [
              {
                type: "stack",
                direction: "row",
                alignItems: "center",
                children: [
                  {
                    type: "text",
                    text: t.policyLabel,
                    font: { size: 11, weight: "semibold" },
                    textColor: G.inkSecondary,
                    maxLines: 1,
                    minScale: 0.8
                  },
                  { type: "spacer" },
                  {
                    type: "text",
                    text: formatMs(t.proxy.ms),
                    font: { size: 11, weight: "bold", family: "Menlo" },
                    textColor: latencyColor(G, t.proxy.ms)
                  }
                ]
              },
              {
                type: "stack",
                direction: "row",
                alignItems: "center",
                children: [
                  { type: "spacer" },
                  {
                    type: "image",
                    src: waveSvg,
                    width: 134,
                    height: 34,
                    resizeMode: "contain"
                  },
                  { type: "spacer" }
                ]
              },
              { type: "spacer" },
              {
                type: "stack",
                direction: "row",
                alignItems: "center",
                gap: 4,
                children: [
                  compactMetricBadge(G, "直连", t.direct.ms),
                  compactMetricBadge(G, "AI", t.services[1].ms),
                  compactMetricBadge(G, "媒体", t.services[2].ms)
                ]
              }
            ],
            { flex: 11, padding: [10, 11], gap: 4 }
          )
        ]
      }
    ]
  };
}

function renderLargeGlass(t, G, isExtraLarge) {
  const waveWidth = isExtraLarge ? 520 : 284;
  const waveSvg = buildLiquidWaveSvg(t.historyProxy, t.historyDirect, waveWidth, 54);
  const ringSvg = buildLiquidRingSvg(t.qualityScore);

  return {
    type: "widget",
    backgroundColor: G.root,
    padding: 14,
    gap: 10,
    url: t.tapUrl,
    refreshAfter: t.refreshAfter,
    children: [
      // 1. 顶部液态玻璃悬浮顶栏
      {
        type: "stack",
        direction: "row",
        alignItems: "center",
        gap: 8,
        children: [
          glassPill(
            G,
            [
              {
                type: "image",
                src: "sf-symbol:drop.halffull",
                width: 12,
                height: 12,
                color: G.accentCyan
              },
              {
                type: "text",
                text: t.title,
                font: { size: 12, weight: "bold" },
                textColor: G.inkPrimary,
                maxLines: 1
              }
            ],
            { padding: [5, 10], borderRadius: 99 }
          ),
          glassPill(
            G,
            [
              {
                type: "image",
                src: `sf-symbol:${t.local.icon}`,
                width: 11,
                height: 11,
                color: G.good
              },
              {
                type: "text",
                text: t.local.label,
                font: { size: 11, weight: "medium" },
                textColor: G.inkSecondary,
                maxLines: 1,
                minScale: 0.75
              }
            ],
            { padding: [5, 9], borderRadius: 99 }
          ),
          { type: "spacer" },
          {
            type: "date",
            date: t.nowIso,
            format: "relative",
            font: { size: 11, weight: "medium" },
            textColor: G.inkMuted,
            maxLines: 1
          }
        ]
      },

      // 2. 双联主透视玻璃舱：左本地/直连链路，右全球代理出口
      {
        type: "stack",
        direction: "row",
        alignItems: "center",
        gap: 10,
        children: [
          // 左舱：本地与直连链路
          glassChamber(
            G,
            [
              {
                type: "stack",
                direction: "row",
                alignItems: "center",
                children: [
                  {
                    type: "image",
                    src: "sf-symbol:network",
                    width: 13,
                    height: 13,
                    color: G.accentBlue
                  },
                  { type: "spacer", length: 5 },
                  {
                    type: "text",
                    text: "本地与直连",
                    font: { size: 12, weight: "semibold" },
                    textColor: G.inkSecondary
                  },
                  { type: "spacer" },
                  {
                    type: "text",
                    text: formatMs(t.direct.ms),
                    font: { size: 11, weight: "bold", family: "Menlo" },
                    textColor: latencyColor(G, t.direct.ms)
                  }
                ]
              },
              {
                type: "text",
                text: `${t.direct.flag} ${t.direct.ip}`,
                font: { size: 13, weight: "bold", family: "Menlo" },
                textColor: G.inkPrimary,
                maxLines: 1,
                minScale: 0.72,
                shadowColor: G.textShadow,
                shadowRadius: 2,
                shadowOffset: { x: 0, y: 1 }
              },
              keyValueRow(G, "内网地址", t.local.ipv4),
              keyValueRow(
                G,
                "双栈 / DNS",
                `${t.local.hasIpv6 ? "IPv4+v6" : "IPv4"} · ${t.local.primaryDns}`
              )
            ],
            { flex: 1, padding: [11, 12], gap: 6 }
          ),

          // 右舱：代理出口与 ASN
          glassChamber(
            G,
            [
              {
                type: "stack",
                direction: "row",
                alignItems: "center",
                children: [
                  {
                    type: "text",
                    text: `${t.proxy.flag} ${t.proxy.regionName}`,
                    font: { size: 14, weight: "bold" },
                    textColor: G.inkPrimary,
                    maxLines: 1,
                    minScale: 0.75
                  },
                  { type: "spacer" },
                  {
                    type: "image",
                    src: ringSvg,
                    width: 26,
                    height: 26
                  }
                ]
              },
              {
                type: "text",
                text: t.proxy.ip,
                font: { size: 13, weight: "bold", family: "Menlo" },
                textColor: G.inkPrimary,
                maxLines: 1,
                minScale: 0.72,
                shadowColor: G.textShadow,
                shadowRadius: 2,
                shadowOffset: { x: 0, y: 1 }
              },
              keyValueRow(G, "自治系统", [t.proxy.asn, t.proxy.org].filter(Boolean).join(" ")),
              keyValueRow(
                G,
                "边缘节点",
                [t.proxy.colo || "Auto", t.proxy.httpVer, formatMs(t.proxy.ms)]
                  .filter(Boolean)
                  .join(" · ")
              )
            ],
            { flex: 1, padding: [11, 12], gap: 6 }
          )
        ]
      },

      // 3. 中部液态玻璃双轨延迟波形舱
      glassChamber(
        G,
        [
          {
            type: "stack",
            direction: "row",
            alignItems: "center",
            gap: 8,
            children: [
              {
                type: "image",
                src: "sf-symbol:waveform.path.ecg",
                width: 13,
                height: 13,
                color: G.accentCyan
              },
              {
                type: "text",
                text: `链路折射脉搏 · ${t.policyLabel}`,
                font: { size: 12, weight: "semibold" },
                textColor: G.inkPrimary,
                maxLines: 1
              },
              { type: "spacer" },
              legendDot(G, "#38BDF8", "代理"),
              legendDot(G, "#34D399", "直连")
            ]
          },
          {
            type: "stack",
            direction: "row",
            alignItems: "center",
            children: [
              { type: "spacer" },
              {
                type: "image",
                src: waveSvg,
                width: waveWidth,
                height: 54,
                resizeMode: "contain"
              },
              { type: "spacer" }
            ]
          }
        ],
        { flex: 1, padding: [10, 12], gap: 6 }
      ),

      // 4. 底部四联服务连通性折射矩阵
      {
        type: "stack",
        direction: "row",
        alignItems: "center",
        gap: 8,
        children: t.services.map((svc) => serviceGlassTile(G, svc))
      }
    ]
  };
}

/* ============================================================================
 * 3. 锁定屏幕组件渲染器 (Accessory Circular / Rectangular / Inline)
 * ========================================================================== */

function renderAccessoryInline(t) {
  return {
    type: "widget",
    children: [
      {
        type: "text",
        text: `${t.proxy.flag} ${t.proxy.regionName} ${formatMs(t.proxy.ms)} · 直连 ${formatMs(t.direct.ms)}`
      }
    ]
  };
}

function renderAccessoryCircular(t, G) {
  return {
    type: "widget",
    backgroundColor: G.root,
    padding: 6,
    children: [
      {
        type: "stack",
        direction: "column",
        alignItems: "center",
        gap: 2,
        flex: 1,
        children: [
          { type: "spacer" },
          {
            type: "text",
            text: t.proxy.country || "NET",
            font: { size: 13, weight: "bold", family: "Menlo" }
          },
          {
            type: "text",
            text: formatMs(t.proxy.ms),
            font: { size: 11, weight: "semibold", family: "Menlo" }
          },
          { type: "spacer" }
        ]
      }
    ]
  };
}

function renderAccessoryRectangular(t, G) {
  return {
    type: "widget",
    backgroundColor: G.root,
    gap: 2,
    children: [
      {
        type: "stack",
        direction: "row",
        alignItems: "center",
        gap: 4,
        children: [
          {
            type: "image",
            src: `sf-symbol:${t.local.icon}`,
            width: 12,
            height: 12
          },
          {
            type: "text",
            text: `${t.proxy.flag} ${t.proxy.regionName}`,
            font: { size: 13, weight: "bold" },
            maxLines: 1
          },
          { type: "spacer" },
          {
            type: "text",
            text: `${t.qualityScore}`,
            font: { size: 12, weight: "bold", family: "Menlo" }
          }
        ]
      },
      {
        type: "text",
        text: t.proxy.ip,
        font: { size: 11, weight: "medium", family: "Menlo" },
        maxLines: 1
      },
      {
        type: "text",
        text: `代理 ${formatMs(t.proxy.ms)} · 直连 ${formatMs(t.direct.ms)}`,
        font: { size: 11, weight: "regular" },
        maxLines: 1
      }
    ]
  };
}

/* ============================================================================
 * 4. 可复用液态玻璃 UI 组件原语 (Glass Chambers, Pills & Micro-Tiles)
 * ========================================================================== */

function glassChamber(G, children, opts = {}) {
  const node = {
    type: "stack",
    direction: opts.direction || "column",
    alignItems: opts.alignItems || "start",
    padding: opts.padding || 10,
    gap: opts.gap !== undefined ? opts.gap : 6,
    backgroundGradient: G.chamberGradient,
    borderRadius: opts.borderRadius !== undefined ? opts.borderRadius : "auto",
    borderWidth: 0.8,
    borderColor: G.rimBorder,
    children
  };
  if (opts.flex !== undefined) node.flex = opts.flex;
  return node;
}

function glassPill(G, children, opts = {}) {
  const node = {
    type: "stack",
    direction: "row",
    alignItems: "center",
    padding: opts.padding || [4, 8],
    gap: opts.gap !== undefined ? opts.gap : 5,
    backgroundGradient: G.pillGradient,
    borderRadius: opts.borderRadius || 14,
    borderWidth: 0.75,
    borderColor: G.pillBorder,
    children
  };
  if (opts.flex !== undefined) node.flex = opts.flex;
  return node;
}

function miniLatencyPill(G, label, ms) {
  return glassPill(
    G,
    [
      {
        type: "text",
        text: label,
        font: { size: 10, weight: "medium" },
        textColor: G.inkSecondary
      },
      { type: "spacer" },
      {
        type: "text",
        text: formatMs(ms),
        font: { size: 10, weight: "bold", family: "Menlo" },
        textColor: latencyColor(G, ms)
      }
    ],
    { flex: 1, padding: [5, 8], borderRadius: 12 }
  );
}

function compactMetricBadge(G, label, ms) {
  return glassPill(
    G,
    [
      {
        type: "text",
        text: label,
        font: { size: 9, weight: "medium" },
        textColor: G.inkMuted,
        maxLines: 1
      },
      { type: "spacer" },
      {
        type: "text",
        text: ms > 0 ? `${ms}` : "--",
        font: { size: 10, weight: "bold", family: "Menlo" },
        textColor: latencyColor(G, ms),
        maxLines: 1
      }
    ],
    { flex: 1, padding: [4, 6], borderRadius: 9, gap: 2 }
  );
}

function serviceGlassTile(G, svc) {
  return glassChamber(
    G,
    [
      {
        type: "stack",
        direction: "row",
        alignItems: "center",
        children: [
          {
            type: "image",
            src: `sf-symbol:${svc.icon}`,
            width: 12,
            height: 12,
            color: latencyColor(G, svc.ms)
          },
          { type: "spacer" },
          {
            type: "text",
            text: svc.ok && svc.ms > 0 ? "●" : "○",
            font: { size: 8, weight: "bold" },
            textColor: latencyColor(G, svc.ms)
          }
        ]
      },
      {
        type: "text",
        text: svc.label,
        font: { size: 11, weight: "semibold" },
        textColor: G.inkSecondary,
        maxLines: 1,
        minScale: 0.8
      },
      {
        type: "text",
        text: formatMs(svc.ms),
        font: { size: 11, weight: "bold", family: "Menlo" },
        textColor: G.inkPrimary,
        maxLines: 1,
        minScale: 0.75
      }
    ],
    { flex: 1, padding: [8, 9], gap: 3, borderRadius: 14 }
  );
}

function keyValueRow(G, key, value) {
  return {
    type: "stack",
    direction: "row",
    alignItems: "center",
    gap: 4,
    children: [
      {
        type: "text",
        text: key,
        font: { size: 10, weight: "regular" },
        textColor: G.inkMuted,
        maxLines: 1
      },
      { type: "spacer" },
      {
        type: "text",
        text: value || "--",
        font: { size: 10, weight: "medium" },
        textColor: G.inkSecondary,
        maxLines: 1,
        minScale: 0.72
      }
    ]
  };
}

function legendDot(G, hexColor, label) {
  return {
    type: "stack",
    direction: "row",
    alignItems: "center",
    gap: 3,
    children: [
      {
        type: "text",
        text: "●",
        font: { size: 9, weight: "bold" },
        textColor: hexColor
      },
      {
        type: "text",
        text: label,
        font: { size: 10, weight: "medium" },
        textColor: G.inkMuted
      }
    ]
  };
}

/* ============================================================================
 * 5. 动态矢量液态玻璃图形生成器 (Pure-JS Base64 SVG Ring & Bezier Wave)
 * ========================================================================== */

function buildLiquidRingSvg(score) {
  const clamped = clampNumber(score, 0, 100, 85);
  const r = 16;
  const c = 2 * Math.PI * r;
  const dash = ((clamped / 100) * c).toFixed(2);
  const gap = (c - (clamped / 100) * c).toFixed(2);
  const strokeStart = clamped >= 80 ? "#34D399" : clamped >= 55 ? "#FBBF24" : "#FB7185";
  const strokeEnd = clamped >= 80 ? "#38BDF8" : clamped >= 55 ? "#FB923C" : "#F43F5E";

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 42 42">` +
    `<defs>` +
    `<linearGradient id="rg" x1="0%" y1="0%" x2="100%" y2="100%">` +
    `<stop offset="0%" stop-color="${strokeStart}"/>` +
    `<stop offset="100%" stop-color="${strokeEnd}"/>` +
    `</linearGradient>` +
    `</defs>` +
    `<circle cx="21" cy="21" r="${r}" fill="rgba(15,23,42,0.20)" stroke="rgba(255,255,255,0.24)" stroke-width="3.4"/>` +
    `<circle cx="21" cy="21" r="${r}" fill="none" stroke="url(#rg)" stroke-width="3.4" stroke-linecap="round" ` +
    `stroke-dasharray="${dash} ${gap}" transform="rotate(-90 21 21)"/>` +
    `<text x="21" y="24.5" text-anchor="middle" font-family="Menlo, sans-serif" font-size="10.5" font-weight="700" fill="#FFFFFF">${clamped}</text>` +
    `</svg>`;

  return `data:image/svg+xml;base64,${encodeBase64Utf8(svg)}`;
}

function buildLiquidWaveSvg(proxySeries, directSeries, width, height) {
  const pList = normalizeSeries(proxySeries, 120);
  const dList = normalizeSeries(directSeries, 38);
  const allValues = pList.concat(dList);
  const maxVal = Math.max(200, ...allValues) * 1.12;
  const minVal = 0;

  const padX = 4;
  const padY = 6;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;

  const toPoints = (arr) =>
    arr.map((val, idx) => {
      const x = padX + (idx / Math.max(1, arr.length - 1)) * usableW;
      const ratio = clampNumber((val - minVal) / (maxVal - minVal), 0.04, 0.96, 0.3);
      const y = padY + usableH * (1 - ratio);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
    });

  const pPts = toPoints(pList);
  const dPts = toPoints(dList);

  const pPath = buildSmoothBezierPath(pPts);
  const dPath = buildSmoothBezierPath(dPts);
  const pLast = pPts[pPts.length - 1];
  const pFirst = pPts[0];
  const areaPath = `${pPath} L ${pLast.x},${height - 2} L ${pFirst.x},${height - 2} Z`;
  const midY = (height * 0.5).toFixed(1);

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">` +
    `<defs>` +
    `<linearGradient id="areaG" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="#38BDF8" stop-opacity="0.34"/>` +
    `<stop offset="100%" stop-color="#38BDF8" stop-opacity="0.0"/>` +
    `</linearGradient>` +
    `</defs>` +
    `<line x1="${padX}" y1="${midY}" x2="${width - padX}" y2="${midY}" stroke="rgba(255,255,255,0.16)" stroke-width="0.8" stroke-dasharray="3 3"/>` +
    `<path d="${areaPath}" fill="url(#areaG)"/>` +
    `<path d="${dPath}" fill="none" stroke="#34D399" stroke-opacity="0.82" stroke-width="1.6" stroke-linecap="round"/>` +
    `<path d="${pPath}" fill="none" stroke="#38BDF8" stroke-width="2.2" stroke-linecap="round"/>` +
    `<circle cx="${pLast.x}" cy="${pLast.y}" r="3.2" fill="#FFFFFF" stroke="#38BDF8" stroke-width="1.8"/>` +
    `</svg>`;

  return `data:image/svg+xml;base64,${encodeBase64Utf8(svg)}`;
}

function buildSmoothBezierPath(pts) {
  if (!pts.length) return "";
  if (pts.length === 1) return `M ${pts[0].x},${pts[0].y}`;
  let d = `M ${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? 0 : i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];
    const cp1x = (p1.x + (p2.x - p0.x) / 6).toFixed(1);
    const cp1y = (p1.y + (p2.y - p0.y) / 6).toFixed(1);
    const cp2x = (p2.x - (p3.x - p1.x) / 6).toFixed(1);
    const cp2y = (p2.y - (p3.y - p1.y) / 6).toFixed(1);
    d += ` C ${cp1x},${cp1y} ${cp2x},${cp2y} ${p2.x},${p2.y}`;
  }
  return d;
}

function normalizeSeries(list, fallbackVal) {
  const valid = Array.isArray(list) ? list.filter((n) => typeof n === "number" && n > 0) : [];
  if (valid.length >= 6) return valid.slice(-MAX_HISTORY_POINTS);
  const seed = valid.length ? valid[valid.length - 1] : fallbackVal;
  const waveOffsets = [-12, 6, -5, 10, -3, 4];
  const padded = waveOffsets.map((delta) => Math.max(12, Math.round(seed + delta)));
  return padded.concat(valid).slice(-MAX_HISTORY_POINTS);
}

/* ============================================================================
 * 6. 网络探测、设备读取与纯 JS 工具函数
 * ========================================================================== */

async function requestWithFallback(ctx, method, url, opts = {}) {
  if (!ctx || !ctx.http) {
    throw new Error("ctx.http unavailable");
  }
  const fn = method === "HEAD" ? ctx.http.head.bind(ctx.http) : ctx.http.get.bind(ctx.http);
  const reqOpts = {
    timeout: opts.timeout || 3000,
    headers: opts.headers || { "User-Agent": "Egern-AuraGlass/1.0" }
  };
  if (opts.policy) {
    reqOpts.policy = opts.policy;
  }

  try {
    return await fn(url, reqOpts);
  } catch (err) {
    if (opts.policy && opts.allowPolicyFallback) {
      const retryOpts = { timeout: reqOpts.timeout, headers: reqOpts.headers };
      return await fn(url, retryOpts);
    }
    throw err;
  }
}

async function measureLatency(ctx, url, opts = {}) {
  const start = Date.now();
  try {
    const resp = await requestWithFallback(ctx, opts.method || "GET", url, opts);
    const ms = Math.max(1, Date.now() - start);
    const ok = resp && resp.status >= 200 && resp.status < 405;
    return { ok, ms: ok ? ms : 0 };
  } catch (_) {
    return { ok: false, ms: 0 };
  }
}

async function fetchCloudflareTrace(ctx, policy, timeout) {
  const endpoints = [
    "https://1.0.0.1/cdn-cgi/trace",
    "https://www.cloudflare.com/cdn-cgi/trace"
  ];

  for (const url of endpoints) {
    const start = Date.now();
    try {
      const resp = await requestWithFallback(ctx, "GET", url, {
        policy: policy || undefined,
        timeout,
        allowPolicyFallback: true
      });
      if (!resp || resp.status < 200 || resp.status >= 300) continue;
      const latencyMs = Math.max(1, Date.now() - start);
      const body = await resp.text();
      const map = {};
      for (const line of String(body).split("\n")) {
        const idx = line.indexOf("=");
        if (idx > 0) {
          map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
        }
      }
      if (map.ip) {
        return {
          ip: map.ip,
          loc: map.loc || "",
          colo: map.colo || "",
          http: map.http || "",
          latencyMs
        };
      }
    } catch (_) {
      // 尝试备用节点
    }
  }

  // 兜底 IP 查询
  const start = Date.now();
  try {
    const resp = await requestWithFallback(ctx, "GET", "https://api.ipify.org?format=json", {
      policy: policy || undefined,
      timeout,
      allowPolicyFallback: true
    });
    const latencyMs = Math.max(1, Date.now() - start);
    const data = await resp.json();
    return { ip: cleanText(data && data.ip), loc: "", colo: "", http: "", latencyMs };
  } catch (_) {
    return { ip: "", loc: "", colo: "", http: "", latencyMs: 0 };
  }
}

async function fetchDirectExitIp(ctx, timeout) {
  const candidates = [
    {
      url: "https://myip.ipip.net/json",
      extract: async (resp) => {
        const j = await resp.json();
        return j && j.data && j.data.ip;
      }
    },
    {
      url: "https://checkip.amazonaws.com",
      extract: async (resp) => (await resp.text()).trim()
    }
  ];

  for (const item of candidates) {
    const start = Date.now();
    try {
      const resp = await requestWithFallback(ctx, "GET", item.url, {
        policy: "DIRECT",
        timeout
      });
      if (!resp || resp.status < 200 || resp.status >= 300) continue;
      const latencyMs = Math.max(1, Date.now() - start);
      const ip = cleanText(await item.extract(resp));
      if (ip) return { ip, latencyMs };
    } catch (_) {
      // 尝试下一候选
    }
  }
  return { ip: "", latencyMs: 0 };
}

function readDeviceLink(device) {
  const d = device || {};
  const ssid = cleanText(d.wifi && d.wifi.ssid);
  const carrier = cleanText(d.cellular && d.cellular.carrier);
  const radio = cleanText(d.cellular && d.cellular.radio);
  const ipv4 = cleanText(d.ipv4 && d.ipv4.address) || "未连接";
  const ipv6 = cleanText(d.ipv6 && d.ipv6.address);
  const dnsList = Array.isArray(d.dnsServers) ? d.dnsServers.filter(Boolean) : [];

  if (ssid) {
    return {
      icon: "wifi",
      label: ssid,
      shortLabel: truncateText(ssid, 9),
      ipv4,
      hasIpv6: Boolean(ipv6),
      primaryDns: dnsList[0] || "系统 DNS"
    };
  }
  if (carrier || radio) {
    const full = [carrier, radio].filter(Boolean).join(" ");
    return {
      icon: "antenna.radiowaves.left.and.right",
      label: full || "蜂窝网络",
      shortLabel: truncateText(carrier || radio || "5G", 8),
      ipv4,
      hasIpv6: Boolean(ipv6),
      primaryDns: dnsList[0] || "运营商 DNS"
    };
  }
  return {
    icon: "network",
    label: ipv4 !== "未连接" ? "局域网络" : "离线缓存",
    shortLabel: ipv4 !== "未连接" ? "LAN" : "Offline",
    ipv4,
    hasIpv6: Boolean(ipv6),
    primaryDns: dnsList[0] || "Auto"
  };
}

function lookupIpSafe(ctx, ip) {
  if (!ctx || typeof ctx.lookupIP !== "function" || !cleanText(ip)) return null;
  try {
    return ctx.lookupIP(ip) || null;
  } catch (_) {
    return null;
  }
}

function computeLinkQualityScore({ directMs, proxyMs, services }) {
  const reachableCount = services.filter((s) => s.ok && s.ms > 0).length;
  if (reachableCount === 0 && proxyMs <= 0 && directMs <= 0) return 0;

  let score = 40 + reachableCount * 12;
  if (proxyMs > 0) {
    score += proxyMs < 120 ? 12 : proxyMs < 260 ? 7 : 2;
  }
  if (directMs > 0 && directMs < 100) {
    score += 4;
  }
  return clampNumber(Math.round(score), 15, 99, 88);
}

function latencyColor(G, ms) {
  if (!ms || ms <= 0) return G.inkMuted;
  if (ms <= 160) return G.good;
  if (ms <= 360) return G.warn;
  return G.bad;
}

function formatMs(ms) {
  return ms && ms > 0 ? `${Math.round(ms)}ms` : "--";
}

function formatHttpProtocol(raw) {
  const s = cleanText(raw).toLowerCase();
  if (!s) return "";
  if (s.includes("3")) return "H3";
  if (s.includes("2")) return "H2";
  return s.toUpperCase();
}

function formatDisplayIp(ip, hide) {
  const raw = cleanText(ip);
  if (!raw || !hide) return raw || "--";
  if (raw.includes(".")) {
    const parts = raw.split(".");
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  }
  if (raw.includes(":")) {
    const segs = raw.split(":").filter(Boolean);
    return `${segs.slice(0, 2).join(":")}::*`;
  }
  return raw;
}

function countryToFlag(code) {
  const cc = cleanText(code).toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return "🌐";
  const base = 0x1f1e6 - 65;
  return String.fromCodePoint(base + cc.charCodeAt(0), base + cc.charCodeAt(1));
}

function shortenOrg(org) {
  const s = cleanText(org)
    .replace(/,?\s*(Inc\.?|LLC|Ltd\.?|Limited|Corporation|Corp\.?|Co\.?)/gi, "")
    .trim();
  return truncateText(s || "Transit", 18);
}

function truncateText(str, maxLen) {
  const s = cleanText(str);
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function normalizeTint(val) {
  const v = cleanText(val).toLowerCase();
  if (v === "aurora" || v === "obsidian") return v;
  return "crystal";
}

function cleanText(val) {
  return val === null || val === undefined ? "" : String(val).trim();
}

function clampNumber(num, min, max, fallback) {
  if (typeof num !== "number" || Number.isNaN(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function pushHistory(arr, val, limit) {
  const list = Array.isArray(arr) ? arr.filter((n) => typeof n === "number" && n > 0) : [];
  if (typeof val === "number" && val > 0) {
    list.push(Math.round(val));
  }
  return list.slice(-limit);
}

function readStorageJSON(ctx, key) {
  if (!ctx || !ctx.storage || typeof ctx.storage.getJSON !== "function") return null;
  try {
    return ctx.storage.getJSON(key);
  } catch (_) {
    return null;
  }
}

function writeStorageJSON(ctx, key, val) {
  if (!ctx || !ctx.storage || typeof ctx.storage.setJSON !== "function") return;
  try {
    ctx.storage.setJSON(key, val);
  } catch (_) {
    // 忽略存储配额异常
  }
}

function encodeBase64Utf8(str) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      code = 0x10000 + (((code & 0x3ff) << 10) | (next & 0x3ff));
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }

  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[b0 >> 2];
    out += chars[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    out += i + 2 < bytes.length ? chars[b2 & 63] : "=";
  }
  return out;
}
