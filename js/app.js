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
  ROLE_TAGS,
  STATE_TAGS,
  ANYONE_TAG,
  MAX_SELECTED_ROLES,
  MAX_SELECTED_STATES,
  MAX_TARGET_ROLES,
  MAX_TARGET_STATES,
  MAX_MESSAGE_LENGTH,
  MIN_MESSAGE_LENGTH,
  MAX_SIGNATURE_LENGTH,
  MAX_RECEIVES_PER_CARD,
  EXCHANGE_COOLDOWN_SECONDS,
} from "./config.js";

import { getLang, initI18n, onChange, promptList, t } from "./i18n.js";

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
    target_tags: ["student", "late_night"],
    language: "en",
    template_id: "minimal-paper",
    warmth_count: 3,
    received_count: 0,
    created_at: "2026-12-01T10:00:00Z",
  },
  {
    id: "demo-night",
    message:
      "It's 2 a.m. and your desk lamp is still on. I've been there too. The paragraphs will forgive you for sleeping — close the laptop, rest, and come back gentler tomorrow.",
    signature: "A Fellow Night Owl",
    target_tags: ["late_night", "anyone"],
    language: "en",
    template_id: "midnight-stars",
    warmth_count: 5,
    received_count: 0,
    created_at: "2026-12-02T18:30:00Z",
  },
  {
    id: "demo-college",
    message:
      "Nobody has college life figured out — the ones who look like they do are just better at pretending. Eat something warm today, and call the friend who laughs at your jokes.",
    signature: "A Senior Who Made It",
    target_tags: ["student", "craving_warmth"],
    language: "en",
    template_id: "minimal-paper",
    warmth_count: 2,
    received_count: 0,
    created_at: "2026-12-03T09:15:00Z",
  },
  {
    id: "demo-staircase",
    message:
      "You don't need to see the whole staircase. Everyone you admire once stood exactly where you are — unsure — and simply took one small step. That is all it ever takes.",
    signature: "A Kind Stranger",
    target_tags: ["big_day_ahead", "craving_warmth"],
    language: "en",
    template_id: "midnight-stars",
    warmth_count: 4,
    received_count: 0,
    created_at: "2026-12-04T21:05:00Z",
  },
  {
    id: "demo-courage",
    message:
      "Courage isn't the absence of shaky hands. Send the message. Raise your hand. Ask the question. Worst case: an awkward minute. Best case: everything changes.",
    signature: "A Formerly Shy Kid",
    target_tags: ["craving_warmth", "anyone"],
    language: "en",
    template_id: "minimal-paper",
    warmth_count: 6,
    received_count: 0,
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
  vibeRoles: new Set(),
  vibeStates: new Set(),
  targetRoles: new Set(),
  targetStates: new Set(),
  templates: [],
  templateId: null,
  lastWrittenCardId: null,
  lastWriterLength: 0, // char length of the message just written (for matching)
  receivedCard: null,
  cardLang: "en", // language stamped onto the card being written
  langTouched: false, // true once the writer picks a language manually
  fontSize: "auto", // writer's font-size mode, stored with the card
  readerFontSize: null, // reader-side override for the received card
  busy: false,
};

let supabase = null;
let toastTimer = 0;
let autoOpenTimer = 0;
let focusTimer = 0;

const dom = {};

function cacheDom() {
  dom.demoBanner = $("#demoBanner");
  dom.flowBar = $("#flowBar");
  dom.startBtn = $("#startBtn");
  dom.backHomeBtn = $("#backHomeBtn");
  dom.vibeRoleTags = $("#roleTags");
  dom.vibeStateTags = $("#stateTags");
  dom.vibeCount = $("#vibeCount");
  dom.toStep2Btn = $("#toStep2Btn");
  dom.anyoneQuickBtn = $("#anyoneQuickBtn");
  dom.targetRoleTags = $("#targetRoles");
  dom.targetStateTags = $("#targetStates");
  dom.templateGrid = $("#templateGrid");
  dom.messageInput = $("#messageInput");
  dom.shufflePromptBtn = $("#shufflePromptBtn");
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
  dom.langSuggestBtn = $("#langSuggestBtn");
  dom.fontSizeSelect = $("#fontSizeSelect");
  dom.readerFontSelect = $("#readerFontSelect");
  dom.readerTools = $("#readerTools");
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
    const lines = document.createElement("span");
    lines.className = "swatch-lines";
    for (let i = 0; i < 3; i++) lines.append(document.createElement("i"));
    const sign = document.createElement("span");
    sign.className = "swatch-sign";
    swatch.append(lines, sign);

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

/** Render a real mini-preview of the template inside its picker swatch. */
async function paintSwatch(swatch, tpl) {
  const colors = await getTemplateColors(tpl);
  if (colors.bgCss) swatch.style.background = colors.bgCss;
  swatch.querySelectorAll(".swatch-lines i").forEach((line, i) => {
    line.style.background = colors.ink;
    line.style.opacity = String(Math.max(0.2, 0.7 - i * 0.18));
  });
  const sign = swatch.querySelector(".swatch-sign");
  if (sign) {
    sign.style.background = colors.signature || colors.ink;
    sign.style.opacity = "0.9";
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

function renderTagGroup(container, tagList, selectedSet, onToggle) {
  container.innerHTML = "";
  for (const key of tagList) {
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

function toggleVibeRole(key) {
  if (state.vibeRoles.has(key)) {
    state.vibeRoles.delete(key);
  } else {
    if (state.vibeRoles.size >= MAX_SELECTED_ROLES) {
      showToast(t("toast.maxTags", { n: MAX_SELECTED_ROLES }));
      return;
    }
    state.vibeRoles.add(key);
  }
  refreshTagGroup(dom.vibeRoleTags, state.vibeRoles);
  refreshVibeUi();
}

function toggleVibeState(key) {
  if (state.vibeStates.has(key)) {
    state.vibeStates.delete(key);
  } else {
    if (state.vibeStates.size >= MAX_SELECTED_STATES) {
      showToast(t("toast.maxTags", { n: MAX_SELECTED_STATES }));
      return;
    }
    state.vibeStates.add(key);
  }
  refreshTagGroup(dom.vibeStateTags, state.vibeStates);
  refreshVibeUi();
}

function toggleTargetRole(key) {
  if (state.targetRoles.has(key)) {
    state.targetRoles.delete(key);
  } else {
    if (state.targetRoles.size >= MAX_TARGET_ROLES) {
      showToast(t("toast.maxTags", { n: MAX_TARGET_ROLES }));
      return;
    }
    state.targetRoles.add(key);
  }
  refreshTagGroup(dom.targetRoleTags, state.targetRoles);
  refreshAnyoneQuick();
}

function toggleTargetState(key) {
  if (key === ANYONE_TAG) {
    // #Anyone is exclusive: it never mixes with other target tags.
    const wasSelected = state.targetStates.has(ANYONE_TAG);
    state.targetRoles.clear();
    state.targetStates.clear();
    if (!wasSelected) state.targetStates.add(ANYONE_TAG);
  } else if (state.targetStates.has(key)) {
    state.targetStates.delete(key);
  } else {
    if (!state.targetStates.has(ANYONE_TAG) && state.targetStates.size >= MAX_TARGET_STATES) {
      showToast(t("toast.maxTags", { n: MAX_TARGET_STATES }));
      return;
    }
    state.targetStates.delete(ANYONE_TAG);
    state.targetStates.add(key);
  }
  refreshTagGroup(dom.targetStateTags, state.targetStates);
  refreshAnyoneQuick();
}

/** One-click "send to anyone": clears both target groups. */
function quickTargetAnyone() {
  state.targetRoles.clear();
  state.targetStates.clear();
  state.targetStates.add(ANYONE_TAG);
  refreshTagGroup(dom.targetRoleTags, state.targetRoles);
  refreshTagGroup(dom.targetStateTags, state.targetStates);
  refreshAnyoneQuick();
}

function refreshAnyoneQuick() {
  const onlyAnyone =
    state.targetStates.has(ANYONE_TAG) &&
    state.targetRoles.size === 0 &&
    state.targetStates.size === 1;
  dom.anyoneQuickBtn.setAttribute("aria-pressed", String(onlyAnyone));
}

function refreshVibeUi() {
  const total = state.vibeRoles.size + state.vibeStates.size;
  dom.vibeCount.textContent = total ? t("step1.counter", { n: total }) : "";
  dom.toStep2Btn.disabled = false; // optional — skipping is always fine
}

/** Step 1 → Step 2: pre-fill the audience from the writer's own vibe. */
function goFromVibeToWrite() {
  state.targetRoles = new Set(state.vibeRoles);
  state.targetStates = new Set(state.vibeStates);
  renderTagGroup(dom.targetRoleTags, ROLE_TAGS, state.targetRoles, toggleTargetRole);
  renderTagGroup(dom.targetStateTags, STATE_TAGS, state.targetStates, toggleTargetState);
  refreshAnyoneQuick();
  promptIndex = Math.floor(Math.random() * promptList().length); // fresh spark per visit
  refreshPromptPlaceholder();
  goToStep(2);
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

/* ------------------------------------------------------------------ *
 * Line-break & font-size helpers
 * ------------------------------------------------------------------ */

/** Keep the writer's line breaks, but collapse runs of 4+ newlines. */
function normalizeBreaks(text) {
  return String(text ?? "").replace(/\n{4,}/g, "\n\n\n");
}

const FONT_SIZE_MODES = ["auto", "sm", "md", "lg"];

/** Font size in px for a card body: fixed buckets, or auto by length. */
function resolveFontSize(message, mode) {
  if (mode === "sm") return 15;
  if (mode === "md") return 19;
  if (mode === "lg") return 23;
  const len = [...String(message ?? "")].length;
  if (!len) return 19;
  if (len <= 60) return 26; // short notes get the big-poster treatment
  if (len <= 120) return 22;
  if (len <= 180) return 19;
  return 17;
}

/** Apply a font-size mode and ease it down until the text fits the card. */
function applyBodyFont(bodyEl, message, mode) {
  let size = resolveFontSize(message, mode);
  bodyEl.style.fontSize = `${size}px`;
  let guard = 24;
  while (guard-- > 0 && size > 13 && bodyEl.scrollHeight > bodyEl.clientHeight + 1) {
    size -= 1;
    bodyEl.style.fontSize = `${size}px`;
  }
}

/* ------------------------------------------------------------------ *
 * Writing sparks — random placeholder for Step 2, per UI language
 * ------------------------------------------------------------------ */

let promptIndex = Math.floor(Math.random() * 8);

function refreshPromptPlaceholder() {
  const prompts = promptList();
  if (!prompts.length) return;
  promptIndex = ((promptIndex % prompts.length) + prompts.length) % prompts.length;
  dom.messageInput.setAttribute("placeholder", prompts[promptIndex]);
}

function shufflePrompt() {
  const prompts = promptList();
  if (prompts.length < 2) return;
  let next = promptIndex;
  while (next === promptIndex) next = Math.floor(Math.random() * prompts.length);
  promptIndex = next;
  refreshPromptPlaceholder();
}

/** Gentle "switch language?" hint when the text clearly mismatches the pick. */
function refreshLangSuggest() {
  const text = dom.messageInput.value.trim();
  const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
  let suggestLang = null;
  if (state.cardLang === "en") {
    const cjkCount = (text.match(new RegExp(CJK.source, "g")) ?? []).length;
    if (cjkCount >= 2) suggestLang = "zh-TW";
  } else if (state.cardLang === "zh-TW") {
    const latinCount = (text.match(/[A-Za-z]/g) ?? []).length;
    if (!CJK.test(text) && latinCount >= 6) suggestLang = "en";
  }
  if (suggestLang) {
    dom.langSuggestBtn.dataset.suggestLang = suggestLang;
    dom.langSuggestBtn.textContent = t("step2.langSuggestTo", {
      lang: t(`langShort.${suggestLang}`),
    });
    dom.langSuggestBtn.hidden = false;
  } else {
    dom.langSuggestBtn.hidden = true;
  }
}

function refreshPreview() {
  const message = normalizeBreaks(dom.messageInput.value);
  if (message.trim()) {
    dom.previewBody.textContent = message;
    dom.previewBody.classList.remove("is-hint");
  } else {
    dom.previewBody.textContent = t("step2.previewHint");
    dom.previewBody.classList.add("is-hint");
  }
  applyBodyFont(
    dom.previewBody,
    message.trim() ? message : t("step2.previewHint"),
    state.fontSize
  );

  dom.previewSignature.textContent =
    dom.signatureInput.value.trim() || t("card.anonSignature");
  dom.previewDate.textContent = formatImprint(new Date().toISOString());

  dom.previewTags.innerHTML = "";
  for (const key of [...state.targetRoles, ...state.targetStates]) {
    dom.previewTags.append(createTagChip(key));
  }
}

/* ------------------------------------------------------------------ *
 * Navigation
 * ------------------------------------------------------------------ */

function goToStep(step) {
  for (const n of [0, 1, 2, 3]) {
    const section = document.getElementById(`step-${n}`);
    section.hidden = n !== step;
    section.classList.toggle("is-active", n === step);
  }
  dom.flowBar.hidden = step === 0; // the landing hides the progress chrome
  document.querySelectorAll("[data-step-dot]").forEach((item) => {
    const n = Number(item.dataset.stepDot);
    item.classList.toggle("is-current", n === step);
    item.classList.toggle("is-done", n < step);
  });
  if (step === 2) {
    applyTemplate(state.templateId); // preview wears the writer's paper
    refreshPreview(); // re-measure the font once the frame is visible
  }
  fitCardFrames(); // frames may have been hidden (width 0) until now
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ------------------------------------------------------------------ *
 * Exchange (write → receive)
 * ------------------------------------------------------------------ */

async function handleSubmit() {
  if (state.busy) return;
  const message = normalizeBreaks(dom.messageInput.value.trim());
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
      target_tags: [...state.targetRoles, ...state.targetStates],
      sender_tags: [...state.vibeRoles, ...state.vibeStates],
      language: state.cardLang,
      font_size: state.fontSize,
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
      user_roles: [...state.vibeRoles],
      user_states: [...state.vibeStates],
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
    target_tags: [...state.targetRoles, ...state.targetStates],
    sender_tags: [...state.vibeRoles, ...state.vibeStates],
    language: state.cardLang,
    template_id: state.templateId,
    warmth_count: 0,
    received_count: 0,
    created_at: new Date().toISOString(),
  };
}

/** Demo twin of the tiered SQL matching (same tiers & scoring constants). */
function demoPickCard(excludeIds, writerLength) {
  const relevant = demoCards.filter(
    (card) => (card.received_count ?? 0) < MAX_RECEIVES_PER_CARD
  );
  if (!relevant.length) return null;

  // Attempt 1: exclude everything this browser wrote/received; relax if empty.
  let candidates = relevant.filter((card) => !excludeIds.includes(card.id));
  if (!candidates.length) candidates = relevant.filter((card) => card.id !== excludeIds[0]);
  if (!candidates.length) return null;

  const roleOverlap = (card) =>
    card.target_tags.filter((tag) => tag !== ANYONE_TAG && state.vibeRoles.has(tag)).length;
  const stateOverlap = (card) =>
    card.target_tags.filter((tag) => tag !== ANYONE_TAG && state.vibeStates.has(tag)).length;
  const tierOf = (card) =>
    roleOverlap(card) > 0 && stateOverlap(card) > 0
      ? 1
      : stateOverlap(card) > 0
        ? 2
        : roleOverlap(card) > 0
          ? 3
          : 4;

  const bestTier = Math.min(...candidates.map(tierOf));
  let pool = candidates.filter((card) => tierOf(card) === bestTier);

  // Prefer the reader's language when possible.
  const sameLang = pool.filter((card) => (card.language ?? "en") === getLang());
  if (sameLang.length) pool = sameLang;

  const scored = pool
    .map((card) => {
      const overlap = roleOverlap(card) + stateOverlap(card);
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
    dom.readerTools.hidden = true;
    return;
  }
  dom.flipStage.hidden = false;
  dom.receiveEmpty.hidden = true;
  dom.step3Actions.hidden = false;
  dom.warmthBtn.hidden = false;
  dom.downloadImageBtn.hidden = false;
  dom.readerTools.hidden = false;

  applyTemplate(card.template_id); // the received card wears its own paper
  renderReceivedCardFields(card);
  resetFlipAnimation();
  refreshWarmthButton();
}

function renderReceivedCardFields(card) {
  const message = normalizeBreaks(card.message);
  dom.receivedBody.textContent = message;
  const cardFontSize = FONT_SIZE_MODES.includes(card.font_size) ? card.font_size : "auto";
  state.readerFontSize = null; // each new card starts from the sender's setting
  dom.readerFontSelect.value = cardFontSize;
  applyBodyFont(dom.receivedBody, message, cardFontSize);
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
    dom.messageInput.value.length > MAX_MESSAGE_LENGTH - 25
  );
}

/* ------------------------------------------------------------------ *
 * Save card as image (Canvas → PNG download, no external libraries)
 * ------------------------------------------------------------------ */

const templateColorsCache = new Map();

/** Pull a template's real palette out of its CSS file. */
async function getTemplateColors(tpl) {
  if (!tpl)
    return {
      bg: "#fdf9ee", ink: "#33302a", signature: "#8a5a2e", sigPrefix: "",
      chipBg: "rgba(51,48,42,0.1)", chipInk: "#33302a",
      dateColor: "rgba(51,48,42,0.65)", lineHeight: 1.65, padLeft: 24,
      before: null, bgCss: "",
    };
  if (templateColorsCache.has(tpl.id)) return templateColorsCache.get(tpl.id);

  let colors = tpl.isDark
    ? {
        bg: "#1a2350", ink: "#e9edff", signature: "#ffd583", sigPrefix: "",
        chipBg: "rgba(255,255,255,0.1)", chipInk: "#e9edff",
        dateColor: "rgba(233,237,255,0.6)", lineHeight: 1.65, padLeft: 24,
        before: null, bgCss: "",
      }
    : {
        bg: "#fdf9ee", ink: "#33302a", signature: "#8a5a2e", sigPrefix: "",
        chipBg: "rgba(51,48,42,0.1)", chipInk: "#33302a",
        dateColor: "rgba(51,48,42,0.65)", lineHeight: 1.65, padLeft: 24,
        before: null, bgCss: "",
      };
  try {
    const css = await (await fetch(tpl.cssPath)).text();
    const block = css.match(/\.card-surface\s*\{([^}]*)\}/);
    if (block) {
      const bgValue = block[1].match(/background[^:;]*:\s*([^;]+);/i)?.[1];
      if (bgValue) {
        colors.bgCss = bgValue.trim(); // full value (gradients included) → swatch preview
        const bgTokens = bgValue.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g);
        if (bgTokens?.length) colors.bg = bgTokens[bgTokens.length - 1]; // solid → canvas fill
      }
      const inkValue = block[1].match(/(?:^|[;\s])color\s*:\s*([^;]+);/m)?.[1];
      const inkToken = inkValue?.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/);
      if (inkToken) colors.ink = inkToken[0];
      const padLeftValue = block[1].match(/padding-left\s*:\s*(\d+(?:\.\d+)?)px/)?.[1];
      if (padLeftValue) colors.padLeft = parseFloat(padLeftValue);
    }
    const sigBlock = css.match(/\.card-signature\s*\{([^}]*)\}/);
    const sigValue = sigBlock?.[1].match(/(?:^|[;\s])color\s*:\s*([^;]+);/m)?.[1];
    const sigToken = sigValue?.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/);
    if (sigToken) colors.signature = sigToken[0];
    const sigBefore = css.match(/\.card-signature::before\s*\{([^}]*)\}/);
    const sigPrefix = sigBefore?.[1].match(/content\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (sigPrefix) colors.sigPrefix = sigPrefix[1];

    const chipBlock = css.match(/\.card-tag-chip\s*\{([^}]*)\}/);
    if (chipBlock) {
      const chipBgValue = chipBlock[1].match(/background[^:;]*:\s*([^;]+);/i)?.[1];
      if (chipBgValue) colors.chipBg = chipBgValue.trim();
      const chipInkValue = chipBlock[1].match(/(?:^|[;\s])color\s*:\s*([^;]+);/m)?.[1];
      const chipInkToken = chipInkValue?.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/);
      if (chipInkToken) colors.chipInk = chipInkToken[0];
    }

    const dateBlock = css.match(/\.card-date\s*\{([^}]*)\}/);
    const dateColorValue = dateBlock?.[1].match(/(?:^|[;\s])color\s*:\s*([^;]+);/m)?.[1];
    const dateColorToken = dateColorValue?.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/);
    if (dateColorToken) colors.dateColor = dateColorToken[0];

    const bodyBlock = css.match(/\.card-body\s*\{([^}]*)\}/);
    const lineHeightValue = bodyBlock?.[1].match(/line-height\s*:\s*([0-9.]+)/)?.[1];
    if (lineHeightValue) colors.lineHeight = parseFloat(lineHeightValue);

    // top decoration declared by the template via .card-surface::before
    const beforeBlock = css.match(/\.card-surface::before\s*\{([^}]*)\}/);
    if (beforeBlock) {
      const contentMatch = beforeBlock[1].match(/content\s*:\s*"((?:[^"\\]|\\.)*)"/);
      const decoColorValue = beforeBlock[1].match(/(?:^|[;\s])(?:background|color)\s*:\s*([^;]+);/m)?.[1];
      const decoColorToken = decoColorValue?.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/);
      const leftValue = beforeBlock[1].match(/left\s*:\s*(\d+(?:\.\d+)?)px/)?.[1];
      colors.before = {
        content: contentMatch ? contentMatch[1] : "",
        color: decoColorToken ? decoColorToken[0] : null,
        left: leftValue ? parseFloat(leftValue) : null,
      };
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

/**
 * Word-wrap for mixed Latin/CJK text: breaks at spaces when there is one
 * (so English words stay intact), per character when there is none (CJK),
 * and preserves the writer's blank lines.
 */
function wrapCanvasText(ctx, text, maxWidth) {
  const lines = [];
  for (const paragraph of String(text).split("\n")) {
    let line = "";
    let lastSpace = -1; // index of the last breakable space within `line`
    for (const ch of paragraph) {
      const fits = ctx.measureText(line + ch).width <= maxWidth;
      if (line && !fits) {
        // overflow → break at the last space if there is one, else hard-break
        if (lastSpace > 0) {
          lines.push(line.slice(0, lastSpace).trimEnd());
          line = line.slice(lastSpace + 1) + ch;
        } else {
          lines.push(line);
          line = ch === " " ? "" : ch;
        }
        lastSpace = -1;
      } else {
        if (ch === " ") lastSpace = line.length;
        line += ch;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

const CARD_IMAGE_W = 560; // 1:1 with the on-screen design size
const CARD_IMAGE_H = 420;
const CARD_IMAGE_SCALE = 4; // exports a crisp 2240×1680 PNG

function withAlpha(color, alpha) {
  const hex = String(color).match(/^#([0-9a-fA-F]{6})$/);
  if (!hex) return color;
  const n = parseInt(hex[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function isDarkColor(color) {
  const hex = String(color).match(/^#([0-9a-fA-F]{6})$/);
  if (!hex) return false;
  const n = parseInt(hex[1], 16);
  const lum =
    (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum < 0.4;
}

/** Paint the card in 560×420 space (ctx may be pre-scaled for export). */
function drawCardCanvas(ctx, card, colors) {
  const W = CARD_IMAGE_W;
  const H = CARD_IMAGE_H;
  const padLeft = colors.padLeft ?? 24;
  const padRight = 24;
  const padTop = 26;
  const padBottom = 20;
  const fontStack = 'Inter, "Noto Sans TC", "Microsoft JhengHei", sans-serif';

  // rounded postcard background + border, everything clipped inside like the DOM
  roundedRectPath(ctx, 0, 0, W, H, 18);
  ctx.fillStyle = colors.bg;
  ctx.fill();
  ctx.strokeStyle = colors.ink;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.save();
  roundedRectPath(ctx, 0, 0, W, H, 18);
  ctx.clip();

  // subtle star field for dark gradient templates (e.g. Midnight Stars)
  if (colors.bgCss.includes("radial-gradient") && isDarkColor(colors.bg)) {
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 40; i++) {
      ctx.globalAlpha = 0.3 + Math.random() * 0.55;
      ctx.beginPath();
      ctx.arc(Math.random() * W, Math.random() * H, 0.4 + Math.random() * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // template decoration from .card-surface::before (glyph or margin line)
  const deco = colors.before;
  ctx.textBaseline = "top";
  if (deco?.content) {
    ctx.fillStyle = deco.color || colors.ink;
    ctx.font = `14px ${fontStack}`;
    ctx.textAlign = "right";
    ctx.fillText(deco.content, W - 18, 14);
    ctx.textAlign = "left";
  } else if (deco && deco.left != null && deco.color) {
    ctx.fillStyle = deco.color; // vertical margin line (e.g. Minimal Paper)
    ctx.fillRect(deco.left, 0, 1, H);
  }

  // bottom stack: tag chips → sender note → signature + time imprint
  const message = normalizeBreaks(card.message);
  const tags = card.target_tags ?? [];
  const senderTags = card.sender_tags ?? [];
  const sigTop = H - padBottom - 15;
  const noteTop = senderTags.length ? sigTop - 22 : null;
  const stackTop = noteTop ?? sigTop;

  if (tags.length) {
    ctx.font = `600 11px ${fontStack}`;
    let cx = padLeft;
    let cy = stackTop - 10 - 20;
    for (const key of tags) {
      const label = `#${t(`tag.${key}`)}`;
      const chipW = ctx.measureText(label).width + 16;
      if (cx + chipW > W - padRight) {
        cx = padLeft;
        cy += 26;
      }
      roundedRectPath(ctx, cx, cy, chipW, 20, 10);
      ctx.fillStyle = colors.chipBg;
      ctx.fill();
      ctx.fillStyle = colors.chipInk;
      ctx.fillText(label, cx + 8, cy + 5);
      cx += chipW + 6;
    }
  }

  if (senderTags.length) {
    const joiner = getLang() === "zh-TW" ? "、" : ", ";
    ctx.font = `italic 400 12px ${fontStack}`;
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = colors.ink;
    ctx.fillText(
      t("card.fromStrangerAlso", {
        tags: senderTags.map((key) => `#${t(`tag.${key}`)}`).join(joiner),
      }),
      padLeft,
      noteTop
    );
    ctx.globalAlpha = 1;
  }

  // signature + time imprint, exactly like the on-screen card
  ctx.font = `italic 600 15px ${fontStack}`;
  ctx.fillStyle = colors.signature || colors.ink;
  ctx.fillText(
    `${colors.sigPrefix ?? ""}${card.signature || t("card.anonSignature")}`,
    padLeft,
    sigTop
  );

  ctx.font = `400 11px ${fontStack}`;
  ctx.globalAlpha = 1;
  ctx.fillStyle = colors.dateColor || withAlpha(colors.ink, 0.65);
  ctx.textAlign = "right";
  ctx.fillText(formatImprint(card.created_at), W - padRight, sigTop);
  ctx.textAlign = "left";

  // message — same font-size mode the writer/receiver see on screen
  const maxTextWidth = W - padLeft - padRight;
  const stackLimit = (tags.length ? stackTop - 10 - 20 : stackTop - 10) - 14;
  const maxBlockHeight = stackLimit - padTop;
  let fontSize = resolveFontSize(message, card.font_size ?? "auto");
  let lines = [];
  for (;;) {
    ctx.font = `500 ${fontSize}px ${fontStack}`;
    const lineHeight = Math.round(fontSize * colors.lineHeight);
    lines = wrapCanvasText(ctx, message, maxTextWidth);
    if (lines.length * lineHeight <= maxBlockHeight || fontSize <= 13) break;
    fontSize -= 1;
  }
  ctx.fillStyle = colors.ink;
  let y = padTop;
  for (const line of lines) {
    ctx.fillText(line, padLeft, y);
    y += Math.round(fontSize * colors.lineHeight);
  }

  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.textAlign = "left";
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
  state.cardLang = getLang(); // follow the UI language again
  dom.cardLangSelect.value = state.cardLang;
  state.fontSize = "auto";
  dom.fontSizeSelect.value = "auto";
  state.readerFontSize = null;
  refreshLangSuggest();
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
  const canWrite = dom.messageInput.value.trim().length > 0; // audience is optional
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
  if (!state.langTouched) {
    state.cardLang = getLang(); // keep the card language in step with the UI
    dom.cardLangSelect.value = state.cardLang;
  }
  renderTagGroup(dom.vibeRoleTags, ROLE_TAGS, state.vibeRoles, toggleVibeRole);
  renderTagGroup(dom.vibeStateTags, STATE_TAGS, state.vibeStates, toggleVibeState);
  renderTagGroup(dom.targetRoleTags, ROLE_TAGS, state.targetRoles, toggleTargetRole);
  renderTagGroup(dom.targetStateTags, STATE_TAGS, state.targetStates, toggleTargetState);
  refreshAnyoneQuick();
  renderTemplateGrid();
  refreshPromptPlaceholder(); // same spark slot, translated
  refreshLangSuggest();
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
  dom.startBtn.addEventListener("click", () => goToStep(1));
  dom.backHomeBtn.addEventListener("click", () => goToStep(0));
  dom.toStep2Btn.addEventListener("click", goFromVibeToWrite);
  dom.anyoneQuickBtn.addEventListener("click", quickTargetAnyone);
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
      dom.messageInput.value.length > MAX_MESSAGE_LENGTH - 25 // fewer than 25 left
    );
    if (!state.langTouched) {
      state.cardLang = detectLanguage(dom.messageInput.value);
      dom.cardLangSelect.value = state.cardLang;
    }
    refreshLangSuggest();
    saveDraft();
    refreshPreview();
    refreshSubmitButton();
  });

  dom.signatureInput.addEventListener("input", () => {
    saveDraft();
    refreshPreview();
  });

  dom.shufflePromptBtn.addEventListener("click", shufflePrompt);

  dom.cardLangSelect.addEventListener("change", () => {
    state.cardLang = dom.cardLangSelect.value;
    state.langTouched = true; // respect the writer's manual choice
    refreshLangSuggest();
  });

  dom.langSuggestBtn.addEventListener("click", () => {
    const target = dom.langSuggestBtn.dataset.suggestLang;
    if (!target) return;
    state.cardLang = target;
    dom.cardLangSelect.value = target;
    state.langTouched = true; // the writer made a conscious choice
    refreshLangSuggest();
  });

  dom.fontSizeSelect.addEventListener("change", () => {
    state.fontSize = dom.fontSizeSelect.value;
    refreshPreview();
  });

  dom.readerFontSelect.addEventListener("change", () => {
    state.readerFontSize = dom.readerFontSelect.value;
    if (state.receivedCard) {
      applyBodyFont(
        dom.receivedBody,
        normalizeBreaks(state.receivedCard.message),
        state.readerFontSize
      );
    }
  });

  dom.downloadImageBtn.addEventListener("click", downloadCard);
}

async function init() {
  cacheDom();
  initI18n();
  state.cardLang = getLang(); // card language follows the UI until locked
  dom.cardLangSelect.value = state.cardLang;
  refreshPromptPlaceholder(); // random writing spark in the UI language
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

  renderTagGroup(dom.vibeRoleTags, ROLE_TAGS, state.vibeRoles, toggleVibeRole);
  renderTagGroup(dom.vibeStateTags, STATE_TAGS, state.vibeStates, toggleVibeState);
  renderTagGroup(dom.targetRoleTags, ROLE_TAGS, state.targetRoles, toggleTargetRole);
  renderTagGroup(dom.targetStateTags, STATE_TAGS, state.targetStates, toggleTargetState);
  refreshAnyoneQuick();
  renderTemplateGrid();
  refreshPreview();
  refreshVibeUi();
  refreshSubmitButton();
  refreshAnotherButton();

  onChange(handleLanguageChange);
  goToStep(0); // land on the intro screen
}

init();
