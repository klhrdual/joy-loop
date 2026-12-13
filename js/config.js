/**
 * Stranger Card Exchange — global configuration
 * ---------------------------------------------
 * Everything specific to *your* deployment lives in this file.
 * Contributors normally never need to touch it (see CONTRIBUTING.md).
 */

/* ------------------------------------------------------------------ *
 * 1. Supabase connection
 * ------------------------------------------------------------------ */
/**
 * 1. Create a free project at https://supabase.com
 * 2. Run `supabase_setup.sql` in the Supabase SQL Editor
 * 3. Paste your Project URL and anon public key below.
 *
 * Leave BOTH empty to run the site in offline "demo mode"
 * (cards only live in the visitor's browser).
 * Never put the service_role key here — anon key only!
 */
export const SUPABASE_URL = "https://uumnarrncpyyeaacatqu.supabase.co";
// Supabase publishable key (new sb_publishable_… format — safe for browsers).
export const SUPABASE_ANON_KEY = "sb_publishable_NaTxBDLpKKJXZdQWE3aDTg_ilh4l6Qn";

/* ------------------------------------------------------------------ *
 * 2. Tags — single source of truth
 * ------------------------------------------------------------------ */
/**
 * All tag keys used across the app AND the database.
 * Tags are stored in the database as these English codes and shown in the
 * visitor's language via js/i18n.js (`tag.<key>` entries).
 *
 * ➜ To add / remove a tag:
 *   1. edit this array,
 *   2. add a matching `tag.<key>` label to every language in js/i18n.js,
 *   3. add the key to `is_valid_tag_set()` in supabase_setup.sql and re-run it.
 */
export const AVAILABLE_TAGS = [
  "exam_prep",
  "late_night_study",
  "college_life",
  "future_anxiety",
  "friendship_crush",
  "need_courage",
  "anyone", // special tag: a card for anyone
];

/** The tag that matches every visitor. */
export const ANYONE_TAG = "anyone";

/* ------------------------------------------------------------------ *
 * 3. Exchange rules
 * ------------------------------------------------------------------ */
export const MAX_SELECTED_TAGS = 3; // max tags per picker (Step 1 & Step 2)
export const MAX_MESSAGE_LENGTH = 250; // card message character limit
export const MIN_MESSAGE_LENGTH = 15; // anti-fluff minimum (trimmed, counted in code points)
export const MAX_SIGNATURE_LENGTH = 40; // signature character limit
/** Stored fallback when a writer leaves the signature empty. */
export const DEFAULT_SIGNATURE = "A Kind Stranger";
/** A card can be received at most this many times (keep in sync with v_max_receives in supabase_setup.sql). */
export const MAX_RECEIVES_PER_CARD = 10;
/** Minimum seconds between two exchanges per browser. */
export const EXCHANGE_COOLDOWN_SECONDS = 30;
