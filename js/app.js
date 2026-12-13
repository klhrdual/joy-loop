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
  MIN_MESSAGE_LENGTH,
  MAX_SIGNATURE_LENGTH,
  MAX_RECEIVES_PER_CARD,
  EXCHANGE_COOLDOWN_SECONDS,
} from "./config.js";

import { getLang, initI18n, onChange, t } from "./i18n.js";

/* ------------------------------------------------------------------ *
 * Constants & helpers
 * ------------------------------------------------------------------ */

const TEMPLATE_LINK_ID = "templateCss";
const LS_LAST_EXCHANGE = "scx.lastExchangeAt";
const LS_LIKED_CARDS = "scx.likedCards";
const LS_RECEIVED_CARDS = "scx.receivedCards"; // card ids this browser already received
const LS_DRAFT = "scx.draft"; // Step 2 autosave (message + signature + language)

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
    language: "en",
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
    language: "en",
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
    language: "en",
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
    language: "en",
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
    language: "en",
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

/** Rough language detection: any CJK character → "zh-TW", else "en". */
function detectLanguage(text) {
  return /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(text)
    ? "zh-TW"
    : "en";
}

/** "2 days ago" / "2 天前" — coarse relative time. */
function timeAgo(iso) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return t("time.justNow");
  const minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 1) return t("time.justNow");
  if (minutes < 60) return t("time.minutesAgo", { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("time.hoursAgo", { n: hours });
  return t("time.daysAgo", { n: Math.floor(hours / 24) });
}

/** Writer's time-of-day mood, estimated from the timestamp (UTC hour). */
function timePeriod(iso) {
  const hour = new Date(iso).getUTCHours();
  if (hour >= 5 && hour < 12) return "time.morning";
  if (hour >= 12 && hour < 18) return "time.afternoon";
  if (hour >= 18 && hour < 23) return "time.evening";
  return "time.lateNight";
}

/** "Written 2 days ago · Late Night" / "寫於 2 天前的深夜" */
function formatImprint(iso) {
  const safeIso = iso ?? new Date().toISOString();
  return t("card.writtenAgo", { ago: timeAgo(safeIso), period: t(timePeriod(safeIso)) });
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
  lastWriterLength: 0, // char length of the message just written (for matching)
  receivedCard: null,
  cardLang: "en", // language stamped onto the card being written
  langTouched: false, // true once the writer picks a language manually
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
  dom.downloadImageBtn = $("#downloadImageBtn");
  dom.langHint = $("#langHint");
  dom.senderNote = $("#senderNote");
  dom.cardLangSelect = $("#cardLangSelect");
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
 * Card base-size scaling
 * Every card is laid out at a fixed 560×420 design size and scaled to
 * fit its frame, so line wrapping and proportions are identical on
 * phones, tablets and desktops regardless of screen ratio.
 * ------------------------------------------------------------------ */

const CARD_BASE_W = 560; // design width — keep in sync with .card-scaler in css/main.css

function fitCardFrames() {
  document.querySelectorAll(".card-frame").forEach((frame) => {
    const scaler = frame.querySelector(".card-scaler");
    if (!scaler || !frame.clientWidth) return; // hidden → nothing to fit yet
    scaler.style.transform = `scale(${frame.clientWidth / CARD_BASE_W})`;
    scaler.dataset.fitted = "true";
  });
}

function observeCardFrames() {
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(fitCardFrames);
    document.querySelectorAll(".card-frame").forEach((frame) => observer.observe(frame));
  }
  window.addEventListener("resize", fitCardFrames);
  fitCardFrames();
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
  dom.previewDate.textContent = formatImprint(new Date().toISOString());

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
  fitCardFrames(); // frames may have been hidden (width 0) until now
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
  const chars = [...message];
  if (chars.length < MIN_MESSAGE_LENGTH) {
    showToast(t("step2.errTooShort"));
    dom.messageInput.focus();
    return;
  }
  if (new Set(message.replace(/\s+/g, "")).size <= 1) {
    showToast(t("step2.errTooRepetitive"));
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
    state.lastWriterLength = chars.length;
    localStorage.setItem(LS_LAST_EXCHANGE, String(Date.now()));
    state.receivedCard = await fetchMatchingCard(buildExcludeIds(), state.lastWriterLength);
    if (state.receivedCard) rememberReceivedId(state.receivedCard.id);
    clearDraft();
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
      sender_tags: [...state.vibeTags],
      language: state.cardLang,
      template_id: state.templateId,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data;
}

/**
 * Ask the backend for one card that matches the seeker's vibe.
 * The RPC scores candidates by tag precision, message-length similarity
 * and exposure fairness, prefers the reader's language, picks randomly
 * among the top 5, and bumps the winner's received_count.
 * exclude_ids = [card just written, ...cards this browser already received].
 */
async function fetchMatchingCard(excludeIds, writerLength) {
  if (supabase) {
    const { data, error } = await supabase.rpc("receive_random_card", {
      user_tags: [...state.vibeTags],
      exclude_ids: excludeIds,
      writer_length: writerLength,
      preferred_lang: getLang(),
      allow_other_langs: true,
    });
    if (error) throw error;
    const card = Array.isArray(data) ? data[0] : data;
    return card ?? null;
  }
  return demoPickCard(excludeIds, writerLength);
}

/** Fresh card first, then every card this browser has already received. */
function buildExcludeIds() {
  return [
    ...new Set([state.lastWrittenCardId, ...readJson(LS_RECEIVED_CARDS, [])]),
  ].filter(Boolean);
}

function rememberReceivedId(id) {
  if (!id) return;
  const ids = readJson(LS_RECEIVED_CARDS, []).filter((x) => x !== id);
  ids.push(id);
  writeJson(LS_RECEIVED_CARDS, ids.slice(-50));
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
    sender_tags: [...state.vibeTags],
    language: state.cardLang,
    template_id: state.templateId,
    warmth_count: 0,
    received_count: 0,
    created_at: new Date().toISOString(),
  };
}

/** Demo twin of the weighted SQL matching (same scoring constants). */
function demoPickCard(excludeIds, writerLength) {
  const relevant = demoCards.filter(
    (card) =>
      (card.received_count ?? 0) < MAX_RECEIVES_PER_CARD &&
      (card.target_tags.includes(ANYONE_TAG) ||
        card.target_tags.some((tag) => state.vibeTags.has(tag)))
  );
  if (!relevant.length) return null;

  // Attempt 1: exclude everything this browser wrote/received; relax if empty.
  let candidates = relevant.filter((card) => !excludeIds.includes(card.id));
  if (!candidates.length) candidates = relevant.filter((card) => card.id !== excludeIds[0]);
  if (!candidates.length) return null;

  // Prefer the reader's language when possible.
  const sameLang = candidates.filter((card) => (card.language ?? "en") === getLang());
  if (sameLang.length) candidates = sameLang;

  const scored = candidates
    .map((card) => {
      const overlap = card.target_tags.filter(
        (tag) => tag !== ANYONE_TAG && state.vibeTags.has(tag)
      ).length;
      const gap = Math.abs([...card.message].length - (writerLength || 0));
      const score =
        (overlap > 0 ? overlap * 100 : 30) +
        Math.max(0, 120 - Math.floor(gap / 2)) +
        Math.max(0, 50 - (card.received_count ?? 0) * 5);
      return { card, score };
    })
    .sort((a, b) => b.score - a.score || Math.random() - 0.5);

  const top5 = scored.slice(0, 5);
  const picked = top5[Math.floor(Math.random() * top5.length)].card;
  picked.received_count = (picked.received_count ?? 0) + 1;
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
    dom.downloadImageBtn.hidden = true;
    dom.langHint.hidden = true;
    return;
  }
  dom.flipStage.hidden = false;
  dom.receiveEmpty.hidden = true;
  dom.step3Actions.hidden = false;
  dom.warmthBtn.hidden = false;
  dom.downloadImageBtn.hidden = false;

  applyTemplate(card.template_id); // the received card wears its own paper
  renderReceivedCardFields(card);
  resetFlipAnimation();
  refreshWarmthButton();
}

function renderReceivedCardFields(card) {
  dom.receivedBody.textContent = card.message;
  dom.receivedSignature.textContent = card.signature || t("card.anonSignature");

  // Time imprint: "Written 2 days ago · Late Night" / "寫於 2 天前的深夜"
  dom.receivedDate.textContent = formatImprint(card.created_at);
  dom.receivedDate.title = formatDate(card.created_at); // absolute date on hover

  // "From a stranger also in #Exam Prep"
  const senderTags = card.sender_tags ?? [];
  if (senderTags.length) {
    const joiner = getLang() === "zh-TW" ? "、" : ", ";
    dom.senderNote.textContent = t("card.fromStrangerAlso", {
      tags: senderTags.map((key) => `#${t(`tag.${key}`)}`).join(joiner),
    });
    dom.senderNote.hidden = false;
  } else {
    dom.senderNote.hidden = true;
  }

  // Gentle note when the card is written in another language
  if (["en", "zh-TW"].includes(card.language) && card.language !== getLang()) {
    dom.langHint.textContent = t("card.otherLangHint", {
      lang: t(`langName.${card.language}`),
    });
    dom.langHint.hidden = false;
  } else {
    dom.langHint.hidden = true;
  }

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
 * Draft autosave (survives page reloads; cleared on successful send)
 * ------------------------------------------------------------------ */

function saveDraft() {
  writeJson(LS_DRAFT, {
    message: dom.messageInput.value,
    signature: dom.signatureInput.value,
    lang: state.cardLang,
    langTouched: state.langTouched,
  });
}

function clearDraft() {
  try {
    localStorage.removeItem(LS_DRAFT);
  } catch {
    /* ignore */
  }
}

function restoreDraft() {
  const draft = readJson(LS_DRAFT, null);
  if (!draft) return;
  if (typeof draft.message === "string") dom.messageInput.value = draft.message;
  if (typeof draft.signature === "string") dom.signatureInput.value = draft.signature;
  if (draft.lang === "en" || draft.lang === "zh-TW") {
    state.cardLang = draft.lang;
    dom.cardLangSelect.value = draft.lang;
  }
  state.langTouched = Boolean(draft.langTouched);
  dom.charCount.textContent = `${dom.messageInput.value.length} / ${MAX_MESSAGE_LENGTH}`;
  dom.charCount.classList.toggle(
    "is-warning",
    dom.messageInput.value.length >= MAX_MESSAGE_LENGTH - 30
  );
}

/* ------------------------------------------------------------------ *
 * Save card as image (Canvas → PNG download, no external libraries)
 * ------------------------------------------------------------------ */

const templateColorsCache = new Map();

/** Pull the template's real base/ink colors out of its CSS file. */
async function getTemplateColors(tpl) {
  if (!tpl) return { bg: "#fdf9ee", ink: "#33302a" };
  if (templateColorsCache.has(tpl.id)) return templateColorsCache.get(tpl.id);

  let colors = tpl.isDark
    ? { bg: "#1a2350", ink: "#e9edff" }
    : { bg: "#fdf9ee", ink: "#33302a" };
  try {
    const css = await (await fetch(tpl.cssPath)).text();
    const block = css.match(/\.card-surface\s*\{([^}]*)\}/);
    if (block) {
      const bgValue = block[1].match(/background[^:;]*:\s*([^;]+);/i)?.[1];
      const bgTokens = bgValue?.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g);
      if (bgTokens?.length) colors.bg = bgTokens[bgTokens.length - 1];
      const inkValue = block[1].match(/(?:^|[;\s])color\s*:\s*([^;]+);/m)?.[1];
      const inkToken = inkValue?.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/);
      if (inkToken) colors.ink = inkToken[0];
    }
  } catch {
    /* keep the fallback colors */
  }
  templateColorsCache.set(tpl.id, colors);
  return colors;
}

function roundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Word-wrap for mixed Latin/CJK text (any character may end a CJK line). */
function wrapCanvasText(ctx, text, maxWidth) {
  const lines = [];
  for (const paragraph of String(text).split("\n")) {
    let line = "";
    for (const ch of paragraph) {
      if (line && ctx.measureText(line + ch).width > maxWidth) {
        lines.push(line.trimEnd());
        line = ch === " " ? "" : ch;
      } else {
        line += ch;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

const CARD_IMAGE_W = 1080;
const CARD_IMAGE_H = 810; // classic postcard ratio (4:3)
const CARD_IMAGE_SCALE = 2; // 2× export resolution

/** Paint the card into a 1080×810 coordinate space (ctx may be pre-scaled). */
function drawCardCanvas(ctx, card, colors) {
  const W = CARD_IMAGE_W;
  const H = CARD_IMAGE_H;
  const pad = 80;
  const fontStack = 'Inter, "Noto Sans TC", "Microsoft JhengHei", sans-serif';

  roundedRectPath(ctx, 0, 0, W, H, 48);
  ctx.fillStyle = colors.bg;
  ctx.fill();
  ctx.strokeStyle = colors.ink;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = colors.ink;

  // Little envelope mark, top-right
  ctx.font = `40px ${fontStack}`;
  ctx.fillText("💌", W - pad - 44, pad + 28);

  // Message — shrink slightly when it is very long
  const maxTextWidth = W - pad * 2;
  let fontSize = 30;
  let lineHeight = 48;
  let lines = [];
  for (;;) {
    ctx.font = `500 ${fontSize}px ${fontStack}`;
    lineHeight = Math.round(fontSize * 1.6);
    lines = wrapCanvasText(ctx, card.message, maxTextWidth);
    if (lines.length * lineHeight <= H * 0.52 || fontSize <= 20) break;
    fontSize -= 2;
  }
  let y = pad + 72;
  for (const line of lines) {
    ctx.fillText(line, pad, y);
    y += lineHeight;
  }

  // Footer: sender note, signature, time imprint
  const baseY = H - pad;
  const senderTags = card.sender_tags ?? [];
  if (senderTags.length) {
    const joiner = getLang() === "zh-TW" ? "、" : ", ";
    ctx.font = `italic 400 22px ${fontStack}`;
    ctx.globalAlpha = 0.72;
    ctx.fillText(
      t("card.fromStrangerAlso", {
        tags: senderTags.map((key) => `#${t(`tag.${key}`)}`).join(joiner),
      }),
      pad,
      baseY - 78
    );
    ctx.globalAlpha = 1;
  }
  ctx.font = `italic 600 28px ${fontStack}`;
  ctx.fillText(`— ${card.signature || t("card.anonSignature")}`, pad, baseY);

  ctx.font = `400 22px ${fontStack}`;
  ctx.globalAlpha = 0.7;
  ctx.textAlign = "right";
  ctx.fillText(formatImprint(card.created_at), W - pad, baseY);
  ctx.textAlign = "left";
  ctx.globalAlpha = 1;
}

function canvasToBlob(canvas) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    } catch {
      resolve(null); // tainted canvas or unsupported → graceful fallback
    }
  });
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function buildCardText(card) {
  const tags = (card.target_tags ?? []).map((key) => `#${t(`tag.${key}`)}`).join(" ");
  return [
    card.message,
    "",
    `— ${card.signature || t("card.anonSignature")}`,
    formatImprint(card.created_at),
    tags,
  ].join("\n");
}

async function copyCardText(card) {
  const text = buildCardText(card);
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.append(helper);
    helper.select();
    const succeeded = document.execCommand("copy");
    helper.remove();
    return succeeded;
  } catch {
    return false;
  }
}

/**
 * "Download Image" — draws the card at 2× onto an offscreen canvas and
 * downloads card-<id>.png. If canvas export is unavailable (security
 * restrictions, private mode…), degrade gracefully: copy the card text,
 * or download it as a .txt file instead.
 */
async function downloadCard() {
  const card = state.receivedCard;
  if (!card || dom.downloadImageBtn.disabled) return;
  dom.downloadImageBtn.disabled = true;
  try {
    try {
      await document.fonts.ready; // make sure the webfont is usable on canvas
    } catch {
      /* older browsers */
    }
    const tpl = getTemplate(card.template_id) ?? state.templates[0];
    const colors = await getTemplateColors(tpl);
    const canvas = document.createElement("canvas");
    canvas.width = CARD_IMAGE_W * CARD_IMAGE_SCALE;
    canvas.height = CARD_IMAGE_H * CARD_IMAGE_SCALE;
    const ctx = canvas.getContext("2d");
    ctx.scale(CARD_IMAGE_SCALE, CARD_IMAGE_SCALE);
    drawCardCanvas(ctx, card, colors);

    const blob = await canvasToBlob(canvas);
    if (!blob) throw new Error("canvas export unavailable");
    triggerDownload(blob, `card-${String(card.id).slice(0, 8)}.png`);
    showToast(t("step3.imageSaved"));
  } catch (error) {
    console.error("[download]", error);
    if (await copyCardText(card)) {
      showToast(t("step3.copyFallbackToast"));
    } else {
      triggerDownload(
        new Blob([buildCardText(card)], { type: "text/plain;charset=utf-8" }),
        `card-${String(card.id).slice(0, 8)}.txt`
      );
      showToast(t("step3.txtFallbackToast"));
    }
  } finally {
    dom.downloadImageBtn.disabled = false;
  }
}

/* ------------------------------------------------------------------ *
 * Another / retry & cooldown
 * ------------------------------------------------------------------ */

function handleAnother() {
  dom.messageInput.value = "";
  dom.signatureInput.value = "";
  dom.charCount.textContent = `0 / ${MAX_MESSAGE_LENGTH}`;
  dom.charCount.classList.remove("is-warning");
  clearDraft();
  state.langTouched = false;
  state.cardLang = "en";
  dom.cardLangSelect.value = "en";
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
    const card = await fetchMatchingCard(buildExcludeIds(), state.lastWriterLength);
    if (card) {
      // A claimed card counts as an exchange → restart the cooldown.
      localStorage.setItem(LS_LAST_EXCHANGE, String(Date.now()));
      state.receivedCard = card;
      rememberReceivedId(card.id);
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
    if (!state.langTouched) {
      state.cardLang = detectLanguage(dom.messageInput.value);
      dom.cardLangSelect.value = state.cardLang;
    }
    saveDraft();
    refreshPreview();
    refreshSubmitButton();
  });

  dom.signatureInput.addEventListener("input", () => {
    saveDraft();
    refreshPreview();
  });

  dom.cardLangSelect.addEventListener("change", () => {
    state.cardLang = dom.cardLangSelect.value;
    state.langTouched = true; // respect the writer's manual choice
  });

  dom.downloadImageBtn.addEventListener("click", downloadCard);
}

async function init() {
  cacheDom();
  initI18n();
  bindEvents();
  observeCardFrames();
  startCooldownTicker();

  dom.messageInput.maxLength = MAX_MESSAGE_LENGTH;
  dom.signatureInput.maxLength = MAX_SIGNATURE_LENGTH;
  dom.charCount.textContent = `0 / ${MAX_MESSAGE_LENGTH}`;

  await loadTemplates();
  await initSupabase();
  if (!supabase) dom.demoBanner.hidden = false;

  restoreDraft(); // bring back an unsent draft after a page reload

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
