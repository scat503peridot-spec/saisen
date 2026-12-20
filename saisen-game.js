// ==========================================
// 【賽戦】バトル計算・進行プログラム
// ==========================================

const HP_CAP = 210000;

// 【調整用】真耐久で耐えたときに残すHP割合（1〜99の整数・%）
const TRUE_ENDURE_KEEP_RATE = 10;

// 【調整用】賽子変更で扱う面数一覧
const VALID_DICE_FACES = [4, 6, 8, 12, 20];

let state = {
  party: [],
  maxHp: 0,
  hp: 0,
  totalAtk: 0,
  totalHeal: 0,
  atkBuff: 1.0,
  usedSkills: {},
  enemy: null,
  turn: 1,
  diceFaces: 6,            // 自分の現在の賽子面数（4・6・8・12・20）
  diceChangeOneShot: false, // 1回限りの賽子変更が有効かどうか
  usedOneShotDice: false,   // 1回限りの賽子変更を今回の行動で使ったか
  lastDice: 0,
  thornActive: false,
  skillDiceFaces: 6,       // 自分の技用の賽子面数
  enemyDiceFaces: 6,       // 敵の行動用の賽子面数
  enemyDiceChangeDone: false,
  lastSkillDice: null,
  lastEnemyDice: null,
  isGameOver: false
};

// 指定した面数（4・6・8・12・20）で賽子を振る
function rollDiceByFaces(faces) {
  const numFaces = Number(faces);
  const validFaces = VALID_DICE_FACES.includes(numFaces) ? numFaces : 6;
  return Math.floor(Math.random() * validFaces) + 1;
}

// 自分の賽子面数を設定・画面表示を更新
function setMyDiceFaces(faces, logText = null, oneShot = false) {
  const numFaces = Number(faces);
  if (!VALID_DICE_FACES.includes(numFaces)) return;
  const alreadySame = (state.diceFaces === numFaces) && (state.diceChangeOneShot === Boolean(oneShot));
  state.diceFaces = numFaces;
  state.diceChangeOneShot = Boolean(oneShot);
  state.usedOneShotDice = false;
  if (!alreadySame && logText) {
    addLog(logText);
  }
  updateScreen();
}

// 1回限りの賽子変更を使ったあとに6面へ戻す
function resetOneShotDiceFacesIfUsed() {
  if (!state.diceChangeOneShot || !state.usedOneShotDice) return;
  state.diceChangeOneShot = false;
  state.usedOneShotDice = false;
  state.diceFaces = 6;
  addLog("【賽子変更】効果が切れ、自分の賽子が6面に戻った");
}

// 自分の技の賽子面数を変更する（※自分の技のみ）
function setSkillDiceFaces(faces) {
  const numFaces = Number(faces);
  if (!VALID_DICE_FACES.includes(numFaces)) return;
  const alreadySame = state.skillDiceFaces === numFaces;
  state.skillDiceFaces = numFaces;
  if (!alreadySame) {
    addLog(`【賽子変更】自分の技の賽子が${numFaces}面に変わった`);
  }
  updateScreen();
}

// 敵の行動で賽子変更：敵が指定面数（4・6・8・12・20）にすると、自分の賽子が変わる
function setEnemyDiceFaces(faces, oneShot = false) {
  const numFaces = Number(faces);
  if (!VALID_DICE_FACES.includes(numFaces)) return;

  const alreadySameFaces = (state.enemyDiceFaces === numFaces) && (state.diceFaces === numFaces);
  const isAlwaysMode = !oneShot && alreadySameFaces;

  state.enemyDiceFaces = numFaces;
  state.diceFaces = numFaces;
  state.diceChangeOneShot = Boolean(oneShot);
  state.usedOneShotDice = false;

  if (!isAlwaysMode) {
    addLog(`【賽子変更】${state.enemy.name}が${numFaces}面に変更　自分の賽子が${numFaces}面に変わった`);
  }
  updateScreen();
}

// 敵の行動時に設定された賽子変更を実行する
function triggerEnemyDiceChangeOnAction() {
  const enemy = state.enemy;
  if (!enemy) return;

  const targetFaces = Number(enemy.enemyDiceChangeFaces);
  if (!VALID_DICE_FACES.includes(targetFaces)) return;

  const timing = enemy.enemyDiceChangeTiming || "once";
  if (timing === "once") {
    if (state.enemyDiceChangeDone) return;
    state.enemyDiceChangeDone = true;
    setEnemyDiceFaces(targetFaces, true);
  } else {
    setEnemyDiceFaces(targetFaces, false);
  }
}

// 自分の技で賽子を振る処理
function rollSkillDice(faces = state.skillDiceFaces) {
  const rolled = rollDiceByFaces(faces);
  state.lastSkillDice = rolled;
  addLog(`【技の賽子（${faces}面）】出目：${rolled}`);
  return rolled;
}

// 敵の行動で賽子を振る処理
function rollEnemyDice(faces = state.enemyDiceFaces) {
  const rolled = rollDiceByFaces(faces);
  state.lastEnemyDice = rolled;
  addLog(`【敵の賽子（${faces}面）】出目：${rolled}`);
  return rolled;
}

function escapeBadgeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderStatusBadge(label, variantClass = "") {
  const cls = variantClass ? `status-badge ${variantClass}` : "status-badge";
  return `<span class="${cls}">${escapeBadgeHtml(label)}</span>`;
}

// 真耐久で残すHPを計算（1〜99の整数割合・最低1）
function calcTrueEndureHp(maxHp) {
  const rate = Math.max(1, Math.min(99, Math.floor(TRUE_ENDURE_KEEP_RATE)));
  return Math.max(1, Math.floor(maxHp * (rate / 100)));
}

// 敵へのダメージ適用（真耐久・耐久は必ず耐える／発動後はロゴを消す）
function applyDamageToEnemy(damage) {
  const enemy = state.enemy;
  if (!enemy || damage <= 0) return;

  const rawAfterHp = enemy.hp - damage;

  // 真耐久：必ず敵のHPの○%で耐える
  if (enemy.trueEndure) {
    const keepHp = Math.min(enemy.hp, calcTrueEndureHp(enemy.maxHp));
    if (rawAfterHp < keepHp) {
      enemy.hp = keepHp;
      enemy.trueEndure = false;
      enemy.endure = false;
      addLog(`${enemy.name}に${damage.toLocaleString()}の攻撃！　【真耐久】発動、HP${keepHp.toLocaleString()}で耐えた`);
      updateScreen();
      return;
    }
  }

  // 耐久：必ず敵のHPが1で耐える
  if (enemy.endure) {
    if (rawAfterHp < 1) {
      enemy.hp = 1;
      enemy.endure = false;
      enemy.trueEndure = false;
      addLog(`${enemy.name}に${damage.toLocaleString()}の攻撃！　【耐久】発動、HPが1で耐えた`);
      updateScreen();
      return;
    }
  }

  enemy.hp = Math.max(0, rawAfterHp);
  addLog(`${enemy.name}に${damage.toLocaleString()}の攻撃`);
  updateScreen();
}

function initGame() {
  const charList = typeof CHARA_LIST !== "undefined" ? CHARA_LIST : [];
  const partyIds = typeof PARTY_IDS !== "undefined" ? PARTY_IDS : [];
  const enemyList = typeof ENEMY_LIST !== "undefined" ? ENEMY_LIST : [];

  state.party = partyIds
    .map(id => charList.find(c => c.id === id))
    .filter(Boolean);

  state.totalAtk = state.party.reduce((sum, c) => sum + (c.atk || 0), 0);
  state.totalHeal = state.party.reduce((sum, c) => sum + (c.heal || 0), 0);

  state.maxHp = Math.min(state.totalHeal * 20, HP_CAP);
  state.hp = state.maxHp;
  state.usedSkills = {};
  state.atkBuff = 1.0;

  const baseEnemy = enemyList[0] || {
    id: "kami",
    name: "神",
    maxHp: 100000,
    atk: 8000,
    shieldHp: 0,
    thorn: false,
    endure: false,
    trueEndure: false,
    diceFaces: 6,
    enemyDiceChangeFaces: null,
    enemyDiceChangeTiming: "once",
    poison: { normal: 0, deadly: 0 }
  };

  state.enemy = Object.assign({}, baseEnemy, {
    hp: baseEnemy.maxHp,
    shieldHp: baseEnemy.shieldHp || 0,
    endure: Boolean(baseEnemy.endure),
    trueEndure: Boolean(baseEnemy.trueEndure),
    poison: {
      normal: (baseEnemy.poison && baseEnemy.poison.normal) || 0,
      deadly: (baseEnemy.poison && baseEnemy.poison.deadly) || 0
    }
  });

  state.turn = 1;
  state.diceFaces = 6;
  state.diceChangeOneShot = false;
  state.usedOneShotDice = false;
  state.lastDice = 0;
  state.lastSkillDice = null;
  state.lastEnemyDice = null;
  state.enemyDiceChangeDone = false;
  state.thornActive = Boolean(baseEnemy.thorn);
  state.skillDiceFaces = VALID_DICE_FACES.includes(Number(baseEnemy.skillDiceFaces)) ? Number(baseEnemy.skillDiceFaces) : 6;
  state.enemyDiceFaces = VALID_DICE_FACES.includes(Number(baseEnemy.diceFaces)) ? Number(baseEnemy.diceFaces) : 6;
  state.isGameOver = false;

  const diceResultEl = document.getElementById("dice-result");
  if (diceResultEl) diceResultEl.textContent = "-";

  const logBox = document.getElementById("battle-log");
  if (logBox) logBox.innerHTML = "";

  renderPartyCards();
  updateScreen();
  addLog("=== 賽戦　開始 ===");

  if (state.enemy.shieldHp > 0) {
    addLog(`${state.enemy.name}が盾を生成`);
  }
  if (state.thornActive) {
    addLog(`${state.enemy.name}が棘を発動`);
  }
  if (state.enemy.trueEndure) {
    addLog(`${state.enemy.name}は【真耐久】を持っている`);
  } else if (state.enemy.endure) {
    addLog(`${state.enemy.name}は【耐久】を持っている`);
  }
}

function updateScreen() {
  if (!state.enemy) return;

  const enemyNameEl = document.getElementById("enemy-name");
  const enemyNextEl = document.getElementById("enemy-next");
  const enemyHpEl = document.getElementById("enemy-hp");
  const enemyMaxHpEl = document.getElementById("enemy-max-hp");
  const enemyHpBarEl = document.getElementById("enemy-hp-bar");
  const enemyStatusEl = document.getElementById("enemy-status");
  const diceTypeEl = document.getElementById("dice-type");

  if (diceTypeEl) {
    diceTypeEl.textContent = `${state.diceFaces}面`;
  }

  if (enemyNameEl) enemyNameEl.textContent = state.enemy.name;
  if (enemyNextEl) enemyNextEl.textContent = state.enemy.nextActionText || "未定";
  if (enemyHpEl) enemyHpEl.textContent = state.enemy.hp.toLocaleString();
  if (enemyMaxHpEl) enemyMaxHpEl.textContent = state.enemy.maxHp.toLocaleString();
  if (enemyHpBarEl) {
    const ratio = state.enemy.maxHp > 0 ? (state.enemy.hp / state.enemy.maxHp) * 100 : 0;
    enemyHpBarEl.style.width = `${Math.max(0, Math.min(100, ratio))}%`;
  }

  let badges = [];
  if (state.enemy.trueEndure) {
    badges.push(renderStatusBadge(`真耐久 ${TRUE_ENDURE_KEEP_RATE}%`, "true-endure-badge"));
  } else if (state.enemy.endure) {
    badges.push(renderStatusBadge("耐久", "endure-badge"));
  }
  if (state.enemy.shieldHp > 0) {
    badges.push(renderStatusBadge(`盾:${state.enemy.shieldHp.toLocaleString()}`));
  }
  if (state.enemy.poison.normal > 0) {
    badges.push(renderStatusBadge(`毒×${state.enemy.poison.normal}`));
  }
  if (state.enemy.poison.deadly > 0) {
    badges.push(renderStatusBadge(`猛毒×${state.enemy.poison.deadly}`));
  }
  if (state.thornActive) {
    badges.push(renderStatusBadge("棘"));
  }
  if (enemyStatusEl) enemyStatusEl.innerHTML = badges.join("");

  const partyHpEl = document.getElementById("party-hp");
  const partyMaxHpEl = document.getElementById("party-max-hp");
  const partyHpBarEl = document.getElementById("party-hp-bar");
  const totalAtkEl = document.getElementById("total-atk");
  const totalHealEl = document.getElementById("total-heal");

  if (partyHpEl) partyHpEl.textContent = state.hp.toLocaleString();
  if (partyMaxHpEl) partyMaxHpEl.textContent = state.maxHp.toLocaleString();
  if (partyHpBarEl) {
    const hpRatio = state.maxHp > 0 ? (state.hp / state.maxHp) * 100 : 0;
    partyHpBarEl.style.width = `${Math.max(0, Math.min(100, hpRatio))}%`;
  }
  if (totalAtkEl) totalAtkEl.textContent = state.totalAtk.toLocaleString();
  if (totalHealEl) totalHealEl.textContent = state.totalHeal.toLocaleString();
}

function renderPartyCards() {
  const container = document.getElementById("party-cards");
  if (!container) return;
  container.innerHTML = "";
  state.party.forEach(c => {
    const used = state.usedSkills[c.id];
    const div = document.createElement("div");
    div.className = "chara-slot";
    div.style.opacity = used ? "0.5" : "1";
    div.style.cursor = "pointer";
    div.innerHTML = `
      <strong>${c.name}</strong><br>
      攻:${c.atk} / 回:${c.heal}<br>
      <span>${c.skillName}</span>
    `;
    div.onclick = () => useSkill(c);
    container.appendChild(div);
  });
}

function applyPoison(type, count = 1) {
  if (!state.enemy || count <= 0) return;
  if (type === "deadly") {
    state.enemy.poison.deadly += count;
    addLog(`猛毒が${count}つ付与`);
  } else {
    state.enemy.poison.normal += count;
    addLog(`毒が${count}つ付与`);
  }
  updateScreen();
}

function useSkill(chara) {
  if (state.isGameOver) return;
  if (state.usedSkills[chara.id]) {
    addLog(`${chara.name}の技は既に使用している`);
    return;
  }

  state.usedSkills[chara.id] = true;
  addLog(`${chara.name}：${chara.skillName}`);

  if (chara.skillType === "atk_buff") {
    state.atkBuff *= chara.skillValue;
    addLog(`今回の攻撃力が${chara.skillValue}倍に`);
  } else if (chara.skillType === "poison") {
    applyPoison("normal", chara.skillValue || 1);
  } else if (chara.skillType === "deadly_poison") {
    applyPoison("deadly", chara.skillValue || 1);
  } else if (chara.skillType === "direct_heal") {
    state.hp = Math.min(state.hp + chara.skillValue, state.maxHp);
    addLog(`HPが${chara.skillValue.toLocaleString()}回復した`);
  } else if (chara.skillType === "skill_dice_change") {
    setSkillDiceFaces(chara.skillValue);
  } else if (chara.skillType === "enemy_dice_change") {
    setEnemyDiceFaces(chara.skillValue, false);
  }

  renderPartyCards();
  updateScreen();
}

function damageEnemyShield(amount) {
  const before = state.enemy.shieldHp;
  state.enemy.shieldHp = Math.max(0, state.enemy.shieldHp - amount);
  const hit = Math.min(before, amount);

  if (state.enemy.shieldHp === 0) {
    addLog(`盾に${hit.toLocaleString()}の攻撃、盾を破壊した`);
  } else {
    addLog(`盾に${hit.toLocaleString()}の攻撃、残り：${state.enemy.shieldHp.toLocaleString()}`);
  }
}

function onAction(type) {
  if (state.isGameOver) return;

  // 現在の自分の賽子面数（4・6・8・12・20）で賽子を振る
  const dice = rollDiceByFaces(state.diceFaces);
  state.lastDice = dice;
  if (state.diceChangeOneShot) {
    state.usedOneShotDice = true;
  }
  const diceResultEl = document.getElementById("dice-result");
  if (diceResultEl) diceResultEl.textContent = dice;

  if (type === "attack") {
    const damage = Math.floor(state.totalAtk * dice * state.atkBuff);
    if (state.enemy.shieldHp > 0) {
      damageEnemyShield(damage);
    } else {
      addLog(`賽子出目：${dice}`);
      applyDamageToEnemy(damage);
    }
  } else if (type === "heal") {
    const healVal = Math.floor(state.totalHeal * dice);
    state.hp = Math.min(state.maxHp, state.hp + healVal);
    addLog(`賽子出目：${dice} HPが${healVal.toLocaleString()}回復`);
  }

  state.atkBuff = 1.0;

  if (state.enemy.hp <= 0) {
    updateScreen();
    addLog(`${state.enemy.name}を倒した　勝利`);
    state.isGameOver = true;
    if (typeof window.onBattleVictory === "function") {
      window.onBattleVictory();
    }
    return;
  }

  // ③ 敵の行動（攻撃＋敵の賽子変更）
  state.hp = Math.max(0, state.hp - state.enemy.atk);
  addLog(`【敵の行動】${state.enemy.name}の攻撃、${state.enemy.atk.toLocaleString()}の負傷`);
  triggerEnemyDiceChangeOnAction();

  if (state.hp <= 0) {
    updateScreen();
    addLog("HPが0になった　敗北");
    state.isGameOver = true;
    return;
  }

  if (resolveSpecialStates()) {
    return;
  }

  // 変更された賽子を使って行動したあと、1回限りの変更なら6面へ戻す
  resetOneShotDiceFacesIfUsed();

  state.turn += 1;
  updateScreen();
}

function resolveSpecialStates() {
  if (state.enemy.poison.normal > 0) {
    const normalDmg = Math.floor(state.maxHp * 0.05 * state.enemy.poison.normal);
    state.hp = Math.max(0, state.hp - normalDmg);
    addLog(`【状態確認】毒(${state.enemy.poison.normal}個)により、${normalDmg.toLocaleString()}の負傷`);
    if (checkBattleEnd()) return true;
  }

  if (state.enemy.poison.deadly > 0) {
    const deadlyDmg = Math.floor(state.maxHp * 0.10 * state.enemy.poison.deadly);
    state.hp = Math.max(0, state.hp - deadlyDmg);
    addLog(`【状態確認】猛毒(${state.enemy.poison.deadly}個)により、${deadlyDmg.toLocaleString()}の負傷`);
    if (checkBattleEnd()) return true;
  }

  if (state.thornActive) {
    const thornDmg = Math.floor(state.maxHp * 0.04 * state.lastDice);
    state.thornActive = false;
    state.hp = Math.max(0, state.hp - thornDmg);
    addLog(`【状態確認】棘(賽子出目：${state.lastDice})により、${thornDmg.toLocaleString()}の負傷`);
    if (checkBattleEnd()) return true;
  }

  return false;
}

function checkBattleEnd() {
  if (state.enemy.hp <= 0) {
    updateScreen();
    addLog(`${state.enemy.name}を倒した　勝利`);
    state.isGameOver = true;
    if (typeof window.onBattleVictory === "function") {
      window.onBattleVictory();
    }
    return true;
  }
  if (state.hp <= 0) {
    updateScreen();
    addLog("HPが0になった　敗北");
    state.isGameOver = true;
    return true;
  }
  return false;
}

function addLog(text) {
  const logBox = document.getElementById("battle-log");
  if (!logBox) return;
  logBox.innerHTML += `<div>${text}</div>`;
  logBox.scrollTop = logBox.scrollHeight;
}

document.addEventListener("DOMContentLoaded", () => {
  initGame();
});
