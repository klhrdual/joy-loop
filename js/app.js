/**
 * Stranger Card Exchange — application entry point (ES Module)
 *
 * Flow: Step 1 pick your vibe → Step 2 write a card (live template preview)
 *       → Step 3 receive a stranger's card and send warmth back.
 *
 * Supabase is pulled from the ESM CDN only when js/config.js provides
 * credentials; otherwise the app runs in an offline "demo mode" so the UI
 * (and template design!) works without any setup.
 */

import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  AVAILABLE_TAGS,
  ANYONE_TAG,
  MAX_SELECTED_TAGS,
  MAX_MESSAGE_LENGTH,
  MAX_SIGNATURE_LENGTH,
  MAX_CLAIMS_PER_CARD,
  EXCHANGE_COOLDOWN_SECONDS,
} from "./config.js";

import { getLang, initI18n, onChange, t } from "./i18n.js";

/* ------------------------------------------------------------------ *
 * Constants & helpers
 * ------------------------------------------------------------------ */

const TEMPLATE_LINK_ID = "templateCss";
const LS_LAST_EXCHANGE = "scx.lastExchangeAt";
const LS_LIKED_CARDS = "scx.likedCards";

/** Used when templates/registry.json cannot be fetched. */
const FALLBACK_TEMPLATES = [
  {
    id: "minimal-paper",
    name: "Minimal Paper",
    author: "",
    cssPath: "./templates/minimal-paper.css",
    isDark: false,
    default: true,
  },
];

/** Offline demo pool — mirrors the seed cards in supabase_setup.sql. */
const DEMO_SEED_CARDS = [
  {
    id: "demo-exam",
    message:
      "To everyone staring at flashcards right now: your worth was never a grade. Breathe, drink some water, and trust the hours you already put in. You are closer than you think.",
    signature: "A Kind Stranger",
    target_tags: ["exam_prep", "late_night_study"],
    template_id: "minimal-paper",
    warmth_count: 3,
    claim_count: 0,
    created_at: "2026-12-01T10:00:00Z",
  },
  {
    id: "demo-night",
    message:
      "It's 2 a.m. and your desk lamp is still on. I've been there too. The paragraphs will forgive you for sleeping — close the laptop, rest, and come back gentler tomorrow.",
    signature: "A Fellow Night Owl",
    target_tags: ["late_night_study", "anyone"],
    template_id: "midnight-stars",
    warmth_count: 5,
    claim_count: 0,
    created_at: "2026-12-02T18:30:00Z",
  },
  {
    id: "demo-college",
    message:
      "Nobody has college life figured out — the ones who look like they do are just better at pretending. Eat something warm today, and call the friend who laughs at your jokes.",
    signature: "A Senior Who Made It",
    target_tags: ["college_life", "friendship_crush"],
    template_id: "minimal-paper",
    warmth_count: 2,
    claim_count: 0,
    created_at: "2026-12-03T09:15:00Z",
  },
  {
    id: "demo-staircase",
    message:
      "You don't need to see the whole staircase. Everyone you admire once stood exactly where you are — unsure — and simply took one small step. That is all it ever takes.",
    signature: "A Kind Stranger",
    target_tags: ["future_anxiety", "need_courage"],
    template_id: "midnight-stars",
    warmth_count: 4,
    claim_count: 0,
    created_at: "2026-12-04T21:05:00Z",
  },
  {
    id: "demo-courage",
    message:
      "Courage isn't the absence of shaky hands. Send the message. Raise your hand. Ask the question. Worst case: an awkward minute. Best case: everything changes.",
    signature: "A Formerly Shy Kid",
    target_tags: ["need_courage", "anyone"],
    template_id: "minimal-paper",
    warmth_count: 6,
    claim_count: 0,
    created_at: "2026-12-05T14:40:00Z",
  },
];

/** Local copy of the demo pool for this browser session. */
const demoCards = JSON.parse(JSON.stringify(DEMO_SEED_CARDS));

const $ = (selector) => document.querySelector(selector);

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

function cooldownRemaining() {
  const last = Number(localStorage.getItem(LS_LAST_EXCHANGE) || 0);
  if (!last) return 0;
  return Math.max(0, Math.ceil(EXCHANGE_COOLDOWN_SECONDS - (Date.now() - last) / 1000));
}

function formatDate(iso) {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(getLang() === "zh-TW" ? "zh-TW" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/* ------------------------------------------------------------------ *
 * State & DOM
 * ------------------------------------------------------------------ */

const state = {
  vibeTags: new Set(),
  targetTags: new Set(),
  templates: [],
  templateId: null,
  lastWrittenCardId: null,
  receivedCard: null,
  busy: false,
};

let supabase = null;
let toastTimer = 0;
let autoOpenTimer = 0;
let focusTimer = 0;

const dom = {};

function cacheDom() {
  dom.demoBanner = $("#demoBanner");
  dom.vibeTags = $("#vibeTags");
  dom.vibeCount = $("#vibeCount");
  dom.toStep2Btn = $("#toStep2Btn");
  dom.targetTags = $("#targetTags");
  dom.templateGrid = $("#templateGrid");
  dom.messageInput = $("#messageInput");
  dom.charCount = $("#charCount");
  dom.signatureInput = $("#signatureInput");
  dom.previewBody = $("#previewBody");
  dom.previewTags = $("#previewTags");
  dom.previewSignature = $("#previewSignature");
  dom.previewDate = $("#previewDate");
  dom.backToStep1Btn = $("#backToStep1Btn");
  dom.submitBtn = $("#submitBtn");
  dom.flipStage = $("#flipStage");
  dom.openCardBtn = $("#openCardBtn");
  dom.receivedSurface = $("#receivedSurface");
  dom.receivedBody = $("#receivedBody");
  dom.receivedTags = $("#receivedTags");
  dom.receivedSignature = $("#receivedSignature");
  dom.receivedDate = $("#receivedDate");
  dom.receiveEmpty = $("#receiveEmpty");
  dom.retryBtn = $("#retryBtn");
  dom.step3Actions = $("#step3Actions");
  dom.anotherBtn = $("#anotherBtn");
  dom.warmthBtn = $("#warmthBtn");
  dom.toast = $("#toast");
}

/* ------------------------------------------------------------------ *
 * Templates
 * ------------------------------------------------------------------ */

function getTemplate(id) {
  return state.templates.find((tpl) => tpl.id === id) ?? null;
}

/** Swap the stylesheet so the card instantly wears the chosen paper. */
function applyTemplate(templateId) {
  const tpl = getTemplate(templateId) ?? getTemplate(state.templateId) ?? state.templates[0];
  if (!tpl) return;
  state.templateId = tpl.id;
  const link = document.getElementById(TEMPLATE_LINK_ID);
  if (link && link.getAttribute("href") !== tpl.cssPath) {
    link.setAttribute("href", tpl.cssPath);
  }
  document.documentElement.classList.toggle("has-dark-card", Boolean(tpl.isDark));
  refreshTemplateGridSelection();
}

async function loadTemplates() {
  try {
    const response = await fetch("./templates/registry.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const registry = await response.json();
    state.templates = (registry.templates || []).filter((tpl) => tpl && tpl.id && tpl.cssPath);
  } catch (error) {
    console.error("[registry] failed to load, using fallback:", error);
    state.templates = FALLBACK_TEMPLATES;
  }
  if (!state.templates.length) state.templates = FALLBACK_TEMPLATES;

  const preferred = state.templates.find((tpl) => tpl.default) ?? state.templates[0];
  state.templateId = preferred.id;
  applyTemplate(preferred.id);
}

/** Load Supabase from the ESM CDN only when credentials exist. */
async function initSupabase() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return;
  try {
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  } catch (error) {
    console.error("[supabase] failed to load the client, staying in demo mode:", error);
  }
}

function renderTemplateGrid() {
  dom.templateGrid.innerHTML = "";
  for (const tpl of state.templates) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "template-chip";
    chip.dataset.templateId = tpl.id;
    chip.setAttribute("role", "radio");
    chip.setAttribute("aria-checked", String(tpl.id === state.templateId));

    const swatch = document.createElement("span");
    swatch.className = "template-chip-swatch" + (tpl.isDark ? " template-chip-swatch--dark" : "");
    swatch.setAttribute("aria-hidden", "true");

    const name = document.createElement("span");
    name.className = "template-chip-name";
    name.textContent = tpl.name || tpl.id;

    const author = document.createElement("span");
    author.className = "template-chip-author";
    author.textContent = tpl.author ? `© ${tpl.author}` : "";

    chip.append(swatch, name, author);
    chip.addEventListener("click", () => {
      applyTemplate(tpl.id);
    });
    dom.templateGrid.append(chip);

    paintSwatch(swatch, tpl);
  }
}

/** Show the template's real base color inside its picker swatch. */
async function paintSwatch(swatch, tpl) {
  try {
    const css = await (await fetch(tpl.cssPath)).text();
    const block = css.match(/\.card-surface\s*\{([^}]*)\}/);
    if (!block) return;
    const colorish = block[1].match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/);
    if (colorish) swatch.style.background = colorish[0];
  } catch {
    /* keep the default swatch */
  }
}

function refreshTemplateGridSelection() {
  dom.templateGrid?.querySelectorAll(".template-chip").forEach((chip) => {
    chip.setAttribute("aria-checked", String(chip.dataset.templateId === state.templateId));
  });
}

/* ------------------------------------------------------------------ *
 * Tag pills
 * ------------------------------------------------------------------ */

function renderTagGroup(container, selectedSet, onToggle) {
  container.innerHTML = "";
  for (const key of AVAILABLE_TAGS) {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "pill";
    pill.dataset.tag = key;
    pill.setAttribute("aria-pressed", String(selectedSet.has(key)));
    pill.textContent = `#${t(`tag.${key}`)}`;
    pill.addEventListener("click", () => onToggle(key));
    container.append(pill);
  }
}

function refreshTagGroup(container, selectedSet) {
  container.querySelectorAll(".pill").forEach((pill) => {
    pill.setAttribute("aria-pressed", String(selectedSet.has(pill.dataset.tag)));
  });
}

function toggleVibeTag(key) {
  if (state.vibeTags.has(key)) {
    state.vibeTags.delete(key);
  } else if (state.vibeTags.size >= MAX_SELECTED_TAGS) {
    showToast(t("toast.maxTags", { n: MAX_SELECTED_TAGS }));
    return;
  } else {
    state.vibeTags.add(key);
  }
  refreshTagGroup(dom.vibeTags, state.vibeTags);
  refreshVibeUi();
}

function toggleTargetTag(key) {
  if (key === ANYONE_TAG) {
    // #Anyone is exclusive: it never mixes with other tags.
    const wasSelected = state.targetTags.has(ANYONE_TAG);
    state.targetTags.clear();
    if (!wasSelected) state.targetTags.add(ANYONE_TAG);
  } else if (state.targetTags.has(key)) {
    state.targetTags.delete(key);
  } else {
    if (!state.targetTags.has(ANYONE_TAG) && state.targetTags.size >= MAX_SELECTED_TAGS) {
      showToast(t("toast.maxTags", { n: MAX_SELECTED_TAGS }));
      return;
    }
    state.targetTags.delete(ANYONE_TAG);
    state.targetTags.add(key);
  }
  refreshTagGroup(dom.targetTags, state.targetTags);
  refreshPreview();
  refreshSubmitButton();
}

function refreshVibeUi() {
  dom.vibeCount.textContent = state.vibeTags.size
    ? t("step1.counter", { n: state.vibeTags.size, max: MAX_SELECTED_TAGS })
    : "";
  dom.toStep2Btn.disabled = state.vibeTags.size === 0;
}

/* ------------------------------------------------------------------ *
 * Live preview (Step 2)
 * ------------------------------------------------------------------ */

function createTagChip(key) {
  const chip = document.createElement("span");
  chip.className = "card-tag-chip";
  chip.textContent = `#${t(`tag.${key}`)}`;
  return chip;
}

function refreshPreview() {
  const message = dom.messageInput.value;
  if (message.trim()) {
    dom.previewBody.textContent = message;
    dom.previewBody.classList.remove("is-hint");
  } else {
    dom.previewBody.textContent = t("step2.previewHint");
    dom.previewBody.classList.add("is-hint");
  }

  dom.previewSignature.textContent =
    dom.signatureInput.value.trim() || t("card.anonSignature");
  dom.previewDate.textContent = formatDate();

  dom.previewTags.innerHTML = "";
  for (const key of state.targetTags) {
    dom.previewTags.append(createTagChip(key));
  }
}

/* ------------------------------------------------------------------ *
 * Navigation
 * ------------------------------------------------------------------ */

function goToStep(step) {
  for (const n of [1, 2, 3]) {
    const section = document.getElementById(`step-${n}`);
    section.hidden = n !== step;
    section.classList.toggle("is-active", n === step);
  }
  document.querySelectorAll("[data-step-dot]").forEach((item) => {
    const n = Number(item.dataset.stepDot);
    item.classList.toggle("is-current", n === step);
    item.classList.toggle("is-done", n < step);
  });
  if (step === 2) applyTemplate(state.templateId); // preview wears the writer's paper
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ------------------------------------------------------------------ *
 * Exchange (write → receive)
 * ------------------------------------------------------------------ */

async function handleSubmit() {
  if (state.busy) return;
  const message = dom.messageInput.value.trim();
  if (!message) {
    showToast(t("step2.errEmpty"));
    dom.messageInput.focus();
    return;
  }
  if (!state.targetTags.size) {
    showToast(t("step2.errTarget"));
    return;
  }
  const cooldown = cooldownRemaining();
  if (cooldown > 0) {
    showToast(t("toast.cooldown", { s: cooldown }));
    return;
  }

  setBusy(true);
  try {
    const written = supabase ? await insertCard(message) : demoWriteCard(message);
    state.lastWrittenCardId = written?.id ?? null;
    localStorage.setItem(LS_LAST_EXCHANGE, String(Date.now()));
    state.receivedCard = await fetchMatchingCard(state.lastWrittenCardId);
    showStep3(state.receivedCard);
  } catch (error) {
    console.error("[exchange]", error);
    showToast(t("toast.error"));
  } finally {
    setBusy(false);
  }
}

function setBusy(busy) {
  state.busy = busy;
  dom.submitBtn.disabled = busy;
  dom.submitBtn.setAttribute("aria-busy", String(busy));
  dom.submitBtn.classList.toggle("is-loading", busy);
  if (busy) {
    dom.submitBtn.textContent = "";
    const spinner = document.createElement("span");
    spinner.className = "spinner";
    spinner.setAttribute("aria-hidden", "true");
    dom.submitBtn.append(spinner, document.createTextNode(t("step2.sending")));
  } else {
    refreshSubmitButton();
  }
}

async function insertCard(message) {
  const { data, error } = await supabase
    .from("cards")
    .insert({
      message,
      signature: dom.signatureInput.value.trim() || null,
      target_tags: [...state.targetTags],
      template_id: state.templateId,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data;
}

/**
 * Ask the backend for one card that matches the seeker's Step 1 vibe.
 * The RPC excludes the just-written card, skips fully claimed cards,
 * and prefers the least-claimed match (target tag hit or #anyone).
 */
async function fetchMatchingCard(excludeId) {
  if (supabase) {
    const { data, error } = await supabase.rpc("receive_random_card", {
      p_tags: [...state.vibeTags],
      p_exclude_id: excludeId,
    });
    if (error) throw error;
    const card = Array.isArray(data) ? data[0] : data;
    return card ?? null;
  }
  return demoPickCard(excludeId);
}

/* --- demo-mode stand-ins for the Supabase RPCs ------------------- */

function demoWriteCard(message) {
  return {
    id: crypto.randomUUID
      ? crypto.randomUUID()
      : `demo-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    message,
    signature: dom.signatureInput.value.trim() || null,
    target_tags: [...state.targetTags],
    template_id: state.templateId,
    warmth_count: 0,
    claim_count: 0,
    created_at: new Date().toISOString(),
  };
}

function demoPickCard(excludeId) {
  const pool = demoCards.filter(
    (card) =>
      card.id !== excludeId &&
      (card.claim_count ?? 0) < MAX_CLAIMS_PER_CARD &&
      (card.target_tags.includes(ANYONE_TAG) ||
        card.target_tags.some((tag) => state.vibeTags.has(tag)))
  );
  if (!pool.length) return null;
  const minClaims = Math.min(...pool.map((card) => card.claim_count ?? 0));
  const ties = pool.filter((card) => (card.claim_count ?? 0) === minClaims);
  const picked = ties[Math.floor(Math.random() * ties.length)];
  picked.claim_count = (picked.claim_count ?? 0) + 1;
  return picked;
}

/* ------------------------------------------------------------------ *
 * Step 3 · receive, flip, warmth
 * ------------------------------------------------------------------ */

function showStep3(card) {
  goToStep(3);
  if (!card) {
    dom.flipStage.hidden = true;
    dom.receiveEmpty.hidden = false;
    dom.step3Actions.hidden = false;
    dom.warmthBtn.hidden = true;
    return;
  }
  dom.flipStage.hidden = false;
  dom.receiveEmpty.hidden = true;
  dom.step3Actions.hidden = false;
  dom.warmthBtn.hidden = false;

  applyTemplate(card.template_id); // the received card wears its own paper
  renderReceivedCardFields(card);
  resetFlipAnimation();
  refreshWarmthButton();
}

function renderReceivedCardFields(card) {
  dom.receivedBody.textContent = card.message;
  dom.receivedSignature.textContent = card.signature || t("card.anonSignature");
  dom.receivedDate.textContent = formatDate(card.created_at);
  dom.receivedTags.innerHTML = "";
  for (const key of card.target_tags || []) {
    dom.receivedTags.append(createTagChip(key));
  }
}

function resetFlipAnimation() {
  const inner = dom.flipStage.querySelector(".flip-inner");
  inner.style.transition = "none";
  dom.flipStage.classList.remove("is-open");
  void inner.offsetWidth; // snap back to the envelope without animating
  inner.style.transition = "";
  dom.openCardBtn.disabled = false;
  clearTimeout(autoOpenTimer);
  autoOpenTimer = setTimeout(openCard, 1400); // auto-open for the lazy ones
}

function openCard() {
  if (dom.flipStage.classList.contains("is-open")) return;
  clearTimeout(autoOpenTimer);
  dom.flipStage.classList.add("is-open");
  dom.openCardBtn.disabled = true;
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => dom.receivedSurface?.focus({ preventScroll: true }), 950);
}

async function handleWarmth() {
  const card = state.receivedCard;
  if (!card) return;
  const liked = readJson(LS_LIKED_CARDS, []);
  if (liked.includes(card.id)) return;
  dom.warmthBtn.disabled = true;
  try {
    if (supabase) {
      const { error } = await supabase.rpc("send_warmth", { p_card_id: card.id });
      if (error) throw error;
    }
    liked.push(card.id);
    writeJson(LS_LIKED_CARDS, liked.slice(-500));
    dom.warmthBtn.textContent = t("step3.warmthSent");
    showToast(t("step3.warmthToast"));
  } catch (error) {
    console.error("[warmth]", error);
    dom.warmthBtn.disabled = false;
    showToast(t("toast.error"));
  }
}

function refreshWarmthButton() {
  const liked = readJson(LS_LIKED_CARDS, []);
  const isLiked = Boolean(state.receivedCard && liked.includes(state.receivedCard.id));
  dom.warmthBtn.disabled = isLiked;
  dom.warmthBtn.textContent = t(isLiked ? "step3.warmthSent" : "step3.warmth");
}

/* ------------------------------------------------------------------ *
 * Another / retry & cooldown
 * ------------------------------------------------------------------ */

function handleAnother() {
  dom.messageInput.value = "";
  dom.signatureInput.value = "";
  dom.charCount.textContent = `0 / ${MAX_MESSAGE_LENGTH}`;
  dom.charCount.classList.remove("is-warning");
  refreshPreview();
  goToStep(1);
  refreshSubmitButton();
}

async function handleRetry() {
  if (state.busy) return;
  const cooldown = cooldownRemaining();
  if (cooldown > 0) {
    showToast(t("toast.cooldown", { s: cooldown }));
    return;
  }
  state.busy = true;
  dom.retryBtn.disabled = true;
  try {
    const card = await fetchMatchingCard(state.lastWrittenCardId);
    if (card) {
      // A claimed card counts as an exchange → restart the cooldown.
      localStorage.setItem(LS_LAST_EXCHANGE, String(Date.now()));
      state.receivedCard = card;
      showStep3(card);
    } else {
      showToast(t("step3.stillEmpty"));
    }
  } catch (error) {
    console.error("[retry]", error);
    showToast(t("toast.error"));
  } finally {
    state.busy = false;
    dom.retryBtn.disabled = false;
  }
}

function refreshSubmitButton() {
  if (state.busy) return;
  const cooldown = cooldownRemaining();
  const canWrite = dom.messageInput.value.trim().length > 0 && state.targetTags.size > 0;
  dom.submitBtn.disabled = cooldown > 0 || !canWrite;
  dom.submitBtn.textContent = cooldown > 0 ? `⏳ ${cooldown}s` : t("step2.cta");
}

function refreshAnotherButton() {
  const cooldown = cooldownRemaining();
  dom.anotherBtn.disabled = cooldown > 0;
  dom.anotherBtn.textContent = cooldown > 0 ? `⏳ ${cooldown}s` : t("step3.again");
}

function startCooldownTicker() {
  window.setInterval(() => {
    refreshSubmitButton();
    refreshAnotherButton();
  }, 1000);
}

/* ------------------------------------------------------------------ *
 * Toast & language
 * ------------------------------------------------------------------ */

function showToast(message) {
  dom.toast.textContent = message;
  dom.toast.classList.add("is-show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.remove("is-show"), 2600);
}

function handleLanguageChange() {
  renderTagGroup(dom.vibeTags, state.vibeTags, toggleVibeTag);
  renderTagGroup(dom.targetTags, state.targetTags, toggleTargetTag);
  renderTemplateGrid();
  refreshPreview();
  refreshVibeUi();
  refreshSubmitButton();
  refreshAnotherButton();
  refreshWarmthButton();
  if (state.receivedCard) renderReceivedCardFields(state.receivedCard);
}

/* ------------------------------------------------------------------ *
 * Bootstrap
 * ------------------------------------------------------------------ */

function bindEvents() {
  dom.toStep2Btn.addEventListener("click", () => goToStep(2));
  dom.backToStep1Btn.addEventListener("click", () => goToStep(1));
  dom.submitBtn.addEventListener("click", handleSubmit);
  dom.anotherBtn.addEventListener("click", handleAnother);
  dom.warmthBtn.addEventListener("click", handleWarmth);
  dom.retryBtn.addEventListener("click", handleRetry);
  dom.openCardBtn.addEventListener("click", openCard);

  dom.messageInput.addEventListener("input", () => {
    dom.charCount.textContent = `${dom.messageInput.value.length} / ${MAX_MESSAGE_LENGTH}`;
    dom.charCount.classList.toggle(
      "is-warning",
      dom.messageInput.value.length >= MAX_MESSAGE_LENGTH - 30
    );
    refreshPreview();
    refreshSubmitButton();
  });

  dom.signatureInput.addEventListener("input", refreshPreview);
}

async function init() {
  cacheDom();
  initI18n();
  bindEvents();
  startCooldownTicker();

  dom.messageInput.maxLength = MAX_MESSAGE_LENGTH;
  dom.signatureInput.maxLength = MAX_SIGNATURE_LENGTH;
  dom.charCount.textContent = `0 / ${MAX_MESSAGE_LENGTH}`;

  await loadTemplates();
  await initSupabase();
  if (!supabase) dom.demoBanner.hidden = false;

  renderTagGroup(dom.vibeTags, state.vibeTags, toggleVibeTag);
  renderTagGroup(dom.targetTags, state.targetTags, toggleTargetTag);
  renderTemplateGrid();
  refreshPreview();
  refreshVibeUi();
  refreshSubmitButton();
  refreshAnotherButton();

  onChange(handleLanguageChange);
}

init();
