// ==========================================
// 【賽戦】我茶・リスト・管理者画面（saisen-gacha.js）
// ==========================================

const ADMIN_PASS_STORAGE_KEY = "saisen_admin_pass_v1";
const DEFAULT_ADMIN_PASS = "0000";
const GACHA_BAG_STORAGE_KEY = "saisen_gacha_bag_v1";

function getTicketApi() {
  return window.SaisenTicket || window.SaisenTickets || null;
}

function getAdminPassword() {
  try {
    const saved = localStorage.getItem(ADMIN_PASS_STORAGE_KEY);
    if (saved && saved.trim().length > 0) {
      return saved;
    }
  } catch (e) {}
  return DEFAULT_ADMIN_PASS;
}

function setAdminPassword(newPass) {
  const trimmed = String(newPass || "").trim();
  if (!trimmed) {
    renderAdminMessage("パスワードは空にできません。");
    return false;
  }
  try {
    localStorage.setItem(ADMIN_PASS_STORAGE_KEY, trimmed);
  } catch (e) {}
  renderAdminMessage(`パスワードを「${trimmed}」に変更しました。`);
  return true;
}

function renderAdminMessage(text) {
  const el = document.getElementById("admin-status-msg");
  if (el) el.textContent = text;
}

// 券のメッセージは管理者パスワード/ステータス欄へ流さない
function setAdminTicketMsg(text) {
  const el = document.getElementById("admin-ticket-msg");
  if (el) el.textContent = text || "";
}

function syncAdminTicketDiscountRow() {
  const typeEl = document.getElementById("admin-ticket-type");
  const discRow = document.getElementById("admin-discount-row");
  if (!typeEl || !discRow) return;
  discRow.style.display = typeEl.value === "discount_gacha" ? "block" : "none";
}

// 初期所持α（後で運営から追加・0化可能）
let gachaAlpha = 100;

// 所持キャラ管理（id -> 所持数）
let ownedCharas = {};

// 我茶履歴（最新順）
let gachaHistory = [];

// ① 全キャラの袋（IDの配列・③で引いたものを排除していく）
let gachaBagIds = [];

function shuffleIds(list) {
  const ids = Array.isArray(list)
    ? list.map((c) => c && c.id).filter((id) => id !== undefined && id !== null)
    : [];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

function saveGachaBag() {
  try {
    localStorage.setItem(GACHA_BAG_STORAGE_KEY, JSON.stringify(gachaBagIds));
  } catch (e) {}
}

function loadGachaBag() {
  if (!Array.isArray(CHARA_LIST) || CHARA_LIST.length === 0) {
    gachaBagIds = [];
    return;
  }
  const validIds = new Set(CHARA_LIST.map((c) => c.id));
  try {
    const raw = localStorage.getItem(GACHA_BAG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((id) => validIds.has(id));
        if (filtered.length > 0) {
          gachaBagIds = filtered;
          return;
        }
      }
    }
  } catch (e) {}

  // ① 保存がない／空なら全キャラをランダムに袋へ用意する
  gachaBagIds = shuffleIds(CHARA_LIST);
  saveGachaBag();
}

function getTotalOwnedCount() {
  return Object.values(ownedCharas).reduce((sum, n) => sum + n, 0);
}

// 無償券・割引券は「一服（count === 1）」のみ適用
function isTicketAllowedForCount(count, ticket) {
  if (count !== 1 || !ticket) return false;
  return ticket.type === "free_gacha" || ticket.type === "discount_gacha";
}

function getGachaCost(count) {
  const baseCost = count === 3 ? 30 : 10;
  if (count !== 1) {
    return { finalCost: baseCost, rate: 0, ticket: null };
  }

  const api = getTicketApi();
  if (api && typeof api.calcGachaCost === "function") {
    const info = api.calcGachaCost(baseCost);
    if (info && isTicketAllowedForCount(count, info.ticket)) {
      return info;
    }
  }
  return { finalCost: baseCost, rate: 0, ticket: null };
}

function refreshTicketsUI() {
  const api = getTicketApi();
  if (!api) return;

  if (typeof api.renderTicketList === "function") {
    api.renderTicketList("saisen-ticket-list");
  }

  const selected = typeof api.getSelectedTicket === "function" ? api.getSelectedTicket() : null;
  const labelEl = document.getElementById("selected-ticket-label");
  if (labelEl) {
    if (!selected) {
      labelEl.textContent = "なし";
    } else if (selected.type === "free_gacha") {
      labelEl.textContent = `${selected.title}（100%割引・一服のみ）`;
    } else if (selected.type === "discount_gacha") {
      labelEl.textContent = `${selected.title}（${selected.discountPercent}%割引・一服のみ）`;
    } else {
      labelEl.textContent = selected.title;
    }
  }
  updateGachaDisplay();
}

function clearTicketSelection() {
  const api = getTicketApi();
  if (!api || typeof api.clearSelection !== "function") return;
  api.clearSelection();
  refreshTicketsUI();
}

function updateGachaDisplay() {
  const alphaEl = document.getElementById("gacha-alpha");
  const countEl = document.getElementById("gacha-owned-count");
  if (alphaEl) alphaEl.textContent = gachaAlpha;
  if (countEl) countEl.textContent = getTotalOwnedCount();

  const cost1 = getGachaCost(1);
  const cost3 = getGachaCost(3);
  const btns = document.querySelectorAll("#screen-gacha .gacha-btn");
  if (btns[0]) {
    btns[0].textContent = cost1.rate > 0
      ? `一服（α ${cost1.finalCost} / ${cost1.rate}%引）`
      : `一服（α ${cost1.finalCost}）`;
  }
  if (btns[1]) {
    btns[1].textContent = `三服（α ${cost3.finalCost}）`;
  }
}

function drawOnePremiumChara() {
  if (!Array.isArray(CHARA_LIST) || CHARA_LIST.length === 0) return null;

  // 袋が空なら ① 全キャラをランダムに用意し直す
  if (gachaBagIds.length === 0) {
    gachaBagIds = shuffleIds(CHARA_LIST);
  }

  // ② 袋から無作為に1つ選ぶ
  const idx = Math.floor(Math.random() * gachaBagIds.length);
  const pickedId = gachaBagIds[idx];

  // ③ 選ばれたものを袋から排除する
  gachaBagIds.splice(idx, 1);

  // ④ 袋が空になったら次の抽選に備えて ① を行う
  if (gachaBagIds.length === 0) {
    gachaBagIds = shuffleIds(CHARA_LIST);
  }

  saveGachaBag();

  const picked = CHARA_LIST.find((c) => c.id === pickedId);
  return picked || CHARA_LIST[0];
}

function pullPremiumGacha(count) {
  const costInfo = getGachaCost(count);
  const cost = costInfo.finalCost;

  if (gachaAlpha < cost) {
    renderGachaNote(`α が足りません（必要: ${cost} / 所持: ${gachaAlpha}）。`);
    return;
  }

  gachaAlpha -= cost;
  const api = getTicketApi();
  const usedTicket = isTicketAllowedForCount(count, costInfo.ticket) ? costInfo.ticket : null;
  if (api && usedTicket && typeof api.consumeSelectedTicket === "function") {
    api.consumeSelectedTicket();
  }

  const results = [];
  for (let i = 0; i < count; i++) {
    const picked = drawOnePremiumChara();
    if (!picked) continue;
    results.push(picked);
    ownedCharas[picked.id] = (ownedCharas[picked.id] || 0) + 1;
    gachaHistory.unshift({
      name: picked.name,
      atk: picked.atk,
      heal: picked.heal,
      skillName: picked.skillName
    });
  }

  if (gachaHistory.length > 30) {
    gachaHistory.length = 30;
  }

  updateGachaDisplay();
  renderGachaResults(results, count, { ...costInfo, ticket: usedTicket });
  renderGachaHistory();
  renderCharaList();
  refreshTicketsUI();
  return results;
}

function renderGachaNote(message) {
  const box = document.getElementById("gacha-result");
  if (!box) return;
  box.innerHTML = `<div class="gacha-note">${message}</div>`;
}

function renderGachaResults(results, count, costInfo = { rate: 0, ticket: null }) {
  const box = document.getElementById("gacha-result");
  if (!box) return;

  const ticketNote = costInfo.ticket
    ? `／ 券使用: ${costInfo.ticket.title}`
    : "";

  const heading = count === 3
    ? `三服の結果（消費 α ${costInfo.finalCost}${ticketNote}）`
    : `一服の結果（消費 α ${costInfo.finalCost}${ticketNote}）`;

  const cardsHtml = results.map((c) => `
    <div class="gacha-item">
      <div class="gacha-item-top">
        <span class="gacha-char-name">${c.name}</span>
        <span class="gacha-char-num">所持: ${ownedCharas[c.id]}</span>
      </div>
      <div class="gacha-char-sub">
        攻 ${c.atk} ／ 回 ${c.heal} ／ 技: ${c.skillName}
      </div>
    </div>
  `).join("");

  box.innerHTML = `
    <div class="gacha-result-title">${heading}</div>
    ${cardsHtml}
  `;
}

function renderGachaHistory() {
  const listEl = document.getElementById("gacha-history");
  if (!listEl) return;

  if (gachaHistory.length === 0) {
    listEl.innerHTML = `<div class="gacha-empty">まだ履歴はありません。</div>`;
    return;
  }

  listEl.innerHTML = gachaHistory.slice(0, 10).map((item, idx) => `
    <div class="gacha-history-row">
      <span>${idx + 1}. ${item.name}</span>
      <span>攻${item.atk} / 回${item.heal}</span>
    </div>
  `).join("");
}

function renderCharaList() {
  const listEl = document.getElementById("chara-list");
  if (!listEl) return;

  const ownedEntries = CHARA_LIST.filter((c) => (ownedCharas[c.id] || 0) > 0);

  if (ownedEntries.length === 0) {
    listEl.innerHTML = `<div class="gacha-empty">まだ所持キャラはいません。特我茶を引いてみてください。</div>`;
    return;
  }

  listEl.innerHTML = ownedEntries.map((c) => `
    <div class="chara-list-card">
      <div class="chara-list-top">
        <strong>${c.name}</strong>
        <span>所持数: ${ownedCharas[c.id]}</span>
      </div>
      <div class="chara-list-stats">
        攻撃力: ${c.atk} ／ 回復力: ${c.heal} ／ 技: ${c.skillName}
      </div>
      <div class="chara-list-desc">${c.skillDesc}</div>
    </div>
  `).join("");
}

function adminAddAlpha(amount) {
  gachaAlpha += amount;
  updateGachaDisplay();
  renderAdminMessage(`α を +${amount} しました（現在: ${gachaAlpha}）。`);
}

function adminResetAlpha() {
  gachaAlpha = 0;
  updateGachaDisplay();
  renderAdminMessage("α を 0 にしました。");
}

function adminResetCharas() {
  ownedCharas = {};
  gachaHistory = [];
  gachaBagIds = shuffleIds(CHARA_LIST);
  saveGachaBag();
  updateGachaDisplay();
  renderGachaHistory();
  renderCharaList();
  renderGachaNote("所持キャラと履歴を初期化しました。");
  renderAdminMessage("所持キャラと履歴を初期化しました。");
}

function bindAdminTicketControls() {
  const typeEl = document.getElementById("admin-ticket-type");
  if (typeEl && !typeEl.dataset.bound) {
    typeEl.dataset.bound = "1";
    typeEl.addEventListener("change", syncAdminTicketDiscountRow);
  }
  syncAdminTicketDiscountRow();

  const countEl = document.getElementById("admin-ticket-count");
  if (countEl && !countEl.dataset.bound) {
    countEl.dataset.bound = "1";
    countEl.addEventListener("change", () => {
      const n = Math.floor(Number(countEl.value));
      if (Number.isNaN(n) || n < 1) countEl.value = "01";
      else if (n > 99) countEl.value = "99";
    });
  }

  const issueBtn = document.getElementById("admin-issue-ticket-btn");
  if (issueBtn && !issueBtn.dataset.bound) {
    issueBtn.dataset.bound = "1";
    issueBtn.addEventListener("click", () => {
      const api = getTicketApi();
      if (!api || typeof api.issueTicket !== "function") {
        setAdminTicketMsg("券モジュールが読み込まれていません（saisen-ticket.js を確認してください）。");
        return;
      }

      const type = document.getElementById("admin-ticket-type")?.value || "free_gacha";
      const title = (document.getElementById("admin-ticket-title")?.value || "").trim();
      const rawCount = Number(document.getElementById("admin-ticket-count")?.value);
      if (Number.isNaN(rawCount) || rawCount < 1 || rawCount > 99) {
        setAdminTicketMsg("枚数は 01〜99 で入力してください。");
        return;
      }
      const count = Math.floor(rawCount);

      let discountPercent = 0;
      if (type === "discount_gacha") {
        const rawDisc = Number(document.getElementById("admin-ticket-discount")?.value);
        if (Number.isNaN(rawDisc) || rawDisc < 1 || rawDisc > 99) {
          setAdminTicketMsg("割引率は 1〜99 で入力してください。");
          return;
        }
        discountPercent = Math.round(rawDisc);
      }

      for (let i = 0; i < count; i++) {
        api.issueTicket({ type, title, discountPercent, source: "admin" });
      }
      refreshTicketsUI();
      const kindLabels = api.KIND_LABELS || {};
      const kindLabel = kindLabels[type] || type;
      const discText = type === "discount_gacha" ? `（${discountPercent}%割引）` : "";
      setAdminTicketMsg(`${kindLabel}${discText} を ${count} 枚発行しました。`);
    });
  }

  const expireBtn = document.getElementById("admin-ticket-expire-btn");
  if (expireBtn && !expireBtn.dataset.bound) {
    expireBtn.dataset.bound = "1";
    expireBtn.addEventListener("click", () => {
      const api = getTicketApi();
      if (!api) {
        setAdminTicketMsg("券モジュールが読み込まれていません。");
        return;
      }
      const expireFn = api.expireAllTicket || api.expireAllTickets;
      if (typeof expireFn !== "function") return;
      const removed = expireFn.call(api);
      refreshTicketsUI();
      setAdminTicketMsg(
        removed > 0
          ? `所持している券 ${removed} 枚を失効・消去しました（復元不可）。`
          : "失効対象となる券はありません。"
      );
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadGachaBag();
  updateGachaDisplay();
  renderGachaHistory();
  renderCharaList();
  bindAdminTicketControls();

  const api = getTicketApi();
  if (api && typeof api.init === "function") {
    api.init(({ tenshaResult } = {}) => {
      refreshTicketsUI();
      if (tenshaResult && tenshaResult.granted) {
        renderGachaNote(`天赦日（${tenshaResult.today}）のため、天赦日券を自動配布しました。`);
      }
    });
    refreshTicketsUI();
  }
});
