// ==========================================
// 【賽戦】和風クーポン「券」モジュール（saisen-ticket.js）
// ==========================================
(function () {
  const TICKET_STORAGE_KEY = "saisen_ticket_state_v1";
  const LEGACY_TICKET_KEY = "saisen_tickets_state_v1";
  const TENSHA_LOG_KEY = "saisen_tensha_granted_v1";

  const TENSHA_DAYS = [
    "2027-02-28",
    "2027-04-29",
    "2027-05-15",
    "2027-07-14",
    "2027-09-26",
    "2027-12-11"
  ];

  const KIND_LABELS = {
    free_gacha: "無償我茶券",
    discount_gacha: "割引我茶券",
    tensha: "天赦日券",
    yoken: "余券"
  };

  let ticketState = {
    serial: 1,
    selectedId: null,
    ticketList: []
  };

  function formatDateJP(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function clampDiscount(val) {
    const n = Number(val);
    if (Number.isNaN(n)) return 10;
    return Math.min(99, Math.max(1, Math.round(n)));
  }

  function makeCode(type, serial) {
    const prefix = {
      free_gacha: "MUGA",
      discount_gacha: "WARI",
      tensha: "TEN",
      yoken: "YO"
    }[type] || "札";
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `AI-${prefix}-${String(serial).padStart(4, "0")}-${rand}`;
  }

  function buildBarcodeDataUrl(code) {
    let hash = 2166136261;
    for (let i = 0; i < code.length; i++) {
      hash ^= code.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const rects = [];
    let x = 2;
    for (let i = 0; i < 42; i++) {
      const bits = (hash >>> (i % 24)) & 3;
      const w = bits === 0 ? 1 : bits === 1 ? 2 : 3;
      if (i % 5 !== 2) {
        rects.push(`<rect x="${x}" y="0" width="${w}" height="24" fill="#0b3561"/>`);
      }
      x += w + (bits === 3 ? 2 : 1);
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${x}" height="24" viewBox="0 0 ${x} 24">${rects.join("")}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function loadTicket() {
    try {
      localStorage.removeItem(LEGACY_TICKET_KEY);
      const raw = localStorage.getItem(TICKET_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed.ticketList)
          ? parsed.ticketList
          : (Array.isArray(parsed.ticket) ? parsed.ticket : []);
        const cleaned = list.filter((t) => t && !t.used);
        const selectedId = cleaned.some((t) => t.id === parsed.selectedId)
          ? parsed.selectedId
          : null;
        ticketState = {
          serial: Number(parsed.serial) || 1,
          selectedId,
          ticketList: cleaned
        };
      }
    } catch (e) {}
  }

  function saveTicket() {
    try {
      localStorage.setItem(TICKET_STORAGE_KEY, JSON.stringify(ticketState));
    } catch (e) {}
  }

  function issueTicket({ type, title, discountPercent = 0, source = "manual" }) {
    const serial = ticketState.serial++;
    const item = {
      id: `t_${Date.now()}_${serial}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      title: (title || KIND_LABELS[type]).trim(),
      code: makeCode(type, serial),
      discountPercent:
        type === "free_gacha" ? 100 :
        type === "discount_gacha" ? clampDiscount(discountPercent) : 0,
      source,
      issuedDate: formatDateJP()
    };
    ticketState.ticketList.unshift(item);
    saveTicket();
    return item;
  }

  function removeTicketById(id) {
    const before = ticketState.ticketList.length;
    ticketState.ticketList = ticketState.ticketList.filter((t) => t.id !== id);
    if (ticketState.selectedId === id) {
      ticketState.selectedId = null;
    }
    saveTicket();
    return before !== ticketState.ticketList.length;
  }

  function expireAllTicket() {
    const count = ticketState.ticketList.length;
    ticketState.ticketList = [];
    ticketState.selectedId = null;
    saveTicket();
    return count;
  }

  function runTenshaAutoGrant(forceTest = false) {
    const today = formatDateJP();
    const isTensha = TENSHA_DAYS.includes(today);
    let grantedLog = {};
    try {
      grantedLog = JSON.parse(localStorage.getItem(TENSHA_LOG_KEY) || "{}");
    } catch (e) {}

    if (!isTensha && !forceTest) {
      return { granted: false, isTensha: false, today };
    }
    if (grantedLog[today] && !forceTest) {
      return { granted: false, isTensha, today, alreadyGranted: true };
    }

    const item = issueTicket({
      type: "tensha",
      title: "天赦日解禁札",
      source: forceTest ? `test_${today}` : `tensha_${today}`
    });
    grantedLog[today] = true;
    try {
      localStorage.setItem(TENSHA_LOG_KEY, JSON.stringify(grantedLog));
    } catch (e) {}

    return { granted: true, isTensha, today, ticket: item };
  }

  function resetTenshaLog() {
    try {
      localStorage.removeItem(TENSHA_LOG_KEY);
    } catch (e) {}
  }

  function getSelectedTicket() {
    return ticketState.ticketList.find((t) => t.id === ticketState.selectedId) || null;
  }

  function selectTicket(id) {
    const t = ticketState.ticketList.find((x) => x.id === id);
    if (!t || t.type === "yoken") return false;
    ticketState.selectedId = ticketState.selectedId === id ? null : id;
    saveTicket();
    return true;
  }

  function clearSelection() {
    ticketState.selectedId = null;
    saveTicket();
  }

  function calcGachaCost(baseCost) {
    const t = getSelectedTicket();
    if (!t) return { finalCost: baseCost, rate: 0, ticket: null };

    let rate = 0;
    if (t.type === "free_gacha") rate = 100;
    if (t.type === "discount_gacha") rate = t.discountPercent;

    const finalCost = rate === 100
      ? 0
      : Math.max(0, Math.ceil(baseCost * (1 - rate / 100)));

    return { finalCost, rate, ticket: t };
  }

  function consumeSelectedTicket() {
    const t = getSelectedTicket();
    if (!t) return null;
    if (t.type === "free_gacha" || t.type === "discount_gacha") {
      removeTicketById(t.id);
      return t;
    }
    return null;
  }

  function renderCaptionHtml(t) {
    if (t.type === "free_gacha") return "我茶配布・100%OFF";
    if (t.type === "discount_gacha") return `我茶クーポン・${t.discountPercent}%OFF`;
    if (t.type === "tensha") return "天赦の賜り品";
    return `<ruby>万<rt>よろず</rt></ruby>の札`;
  }

  function renderTicketList(containerId) {
    const el = document.getElementById(containerId);
    if (!el) return;

    if (ticketState.ticketList.length === 0) {
      el.innerHTML = `<div class="saisen-ticket-empty">所持している券は御座いません。</div>`;
      return;
    }

    el.innerHTML = ticketState.ticketList.map((t) => {
      const isSelected = ticketState.selectedId === t.id;
      const classes = [
        "saisen-ticket",
        `type-${t.type}`,
        "selectable",
        isSelected ? "selected" : ""
      ].join(" ");

      return `
        <article class="${classes}" onclick="SaisenTicket.onCardClick('${t.id}')">
          <div class="saisen-ticket-top">
            <div class="saisen-ticket-title">${escapeHtml(t.title)}</div>
            ${isSelected ? '<span class="saisen-coupon-tag">選択中</span>' : ""}
          </div>
          <div class="saisen-barcode-box">
            <div class="saisen-barcode-bars" style="background-image:${buildBarcodeDataUrl(t.code)};"></div>
            <div class="saisen-code-text">${escapeHtml(t.code)}</div>
          </div>
          <div class="saisen-ticket-footer">
            <div class="saisen-ticket-caption">${renderCaptionHtml(t)}</div>
          </div>
        </article>
      `;
    }).join("");
  }

  let onUpdateCallback = null;

  window.SaisenTicket = {
    KIND_LABELS,
    TENSHA_DAYS,
    init(onUpdate) {
      onUpdateCallback = typeof onUpdate === "function" ? onUpdate : null;
      loadTicket();
      const tenshaResult = runTenshaAutoGrant(false);
      if (onUpdateCallback) onUpdateCallback({ tenshaResult });
      return tenshaResult;
    },
    issueTicket,
    removeTicketById,
    expireAllTicket,
    runTenshaAutoGrant,
    resetTenshaLog,
    getSelectedTicket,
    selectTicket,
    clearSelection,
    calcGachaCost,
    consumeSelectedTicket,
    renderTicketList,
    getAll() {
      return ticketState.ticketList.slice();
    },
    onCardClick(id) {
      if (selectTicket(id) && onUpdateCallback) onUpdateCallback();
    }
  };
})();
