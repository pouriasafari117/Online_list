/* ==========================================================================
   Admin — unlock the vault, edit the shop, publish to GitHub
   ========================================================================== */

import { ApiError, createGitHub, fetchVault, isValidRepoPart, looksLikeToken, parseJsonLoose } from './api.js';
import {
  CryptoError, cryptoAvailable, estimateCrackSeconds, isVault, openVault, passwordScore, sealVault
} from './crypto.js';
import {
  CATEGORY_ICONS, CONDITION_OPTIONS, CREDENTIAL_RESET_PHRASE, FIELD_PRESETS, RESET_PHRASE, clearInventory,
  computeDiff, defaultCategory, defaultField, deviceExtraSpecs, diffHeadline, getCategory,
  makeDefaultData, normalizeStore, parseStoreJson, presetFields, serializeStore, stampMeta
} from './model.js';
import {
  clearDraft, currentNumerals, discardDraftAndReset, endAdminSession, flushDraftNow,
  isAdmin, isDemo, markPublished, mutate, persistDraft, readDraft, refreshDirty,
  replaceData, startAdminSession, state
} from './state.js';
import {
  alertDialog, confirmDialog, copyWithToast, fieldError, openMenu, openSheet,
  setButtonBusy, toast
} from './ui.js';
import {
  deepClone, download, escapeHtml, formatCrackTime, formatJalaliDateTime, formatJalaliStamp,
  formatNum, parseNumber, slugify, storageGet, storageSet, toCsv, toFaDigits, uid
} from './util.js';
import { icon } from './icons.js';
import { hydrateIcons } from './render.js';
import { recoverVault } from './vault-recovery.js';

const REQUIRED_ACTIONS = new Set([
  'login', 'logout', 'admin-menu', 'add-menu', 'manage', 'publish', 'discard', 'settings', 'security',
  'add-device', 'edit-device', 'device-menu', 'add-category', 'edit-category',
  'export-backup', 'import-backup', 'lock', 'demo-exit'
]);

const GATE_KEY = 'ol.loginGate.v1';

/* The vault file is public, so a password is always attacked offline.
   Under a week on a single GPU is refused; under a year only warns. */
const WEAK_SECONDS = 7 * 86_400;
const YEAR_SECONDS = 365 * 86_400;

/* ── Small form helpers ─────────────────────────────────────────────────── */

function fieldHtml({
  label, name, value = '', type = 'text', placeholder = '', hint = '', required = false,
  ltr = false, inputmode = '', autocomplete = 'off', maxlength = 0, rows = 0, min = null, max = null, step = null
} = {}) {
  const input = rows
    ? `<textarea class="textarea" name="${escapeHtml(name)}" rows="${rows}" placeholder="${escapeHtml(placeholder)}" ${required ? 'required' : ''}>${escapeHtml(value)}</textarea>`
    : `<input class="input" name="${escapeHtml(name)}" type="${escapeHtml(type)}" value="${escapeHtml(value)}"
        placeholder="${escapeHtml(placeholder)}" ${required ? 'required' : ''} ${ltr ? 'dir="ltr"' : ''}
        ${inputmode ? `inputmode="${escapeHtml(inputmode)}"` : ''} autocomplete="${escapeHtml(autocomplete)}"
        ${maxlength ? `maxlength="${maxlength}"` : ''} ${min != null ? `min="${min}"` : ''}
        ${max != null ? `max="${max}"` : ''} ${step != null ? `step="${step}"` : ''}>`;
  return `
    <label class="field">
      <span class="field__label">${escapeHtml(label)}${required ? '<span class="req" aria-hidden="true">*</span>' : ''}</span>
      ${input}
      ${hint ? `<span class="field__hint">${escapeHtml(hint)}</span>` : ''}
      <span class="field__error"></span>
    </label>`;
}

function selectHtml({ label, name, value = '', options = [], hint = '', required = false }) {
  return `
    <label class="field">
      <span class="field__label">${escapeHtml(label)}${required ? '<span class="req" aria-hidden="true">*</span>' : ''}</span>
      <select class="select" name="${escapeHtml(name)}" ${required ? 'required' : ''}>
        ${options.map((o) => `<option value="${escapeHtml(o.value)}" ${String(o.value) === String(value) ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
      </select>
      ${hint ? `<span class="field__hint">${escapeHtml(hint)}</span>` : ''}
      <span class="field__error"></span>
    </label>`;
}

function switchHtml({ label, name, checked = false, hint = '' }) {
  return `
    <div class="field" style="gap:5px">
      <label class="switch">
        <input type="checkbox" name="${escapeHtml(name)}" ${checked ? 'checked' : ''}>
        <span class="switch__track" aria-hidden="true"><span class="switch__thumb"></span></span>
        <span>${escapeHtml(label)}</span>
      </label>
      ${hint ? `<span class="field__hint">${escapeHtml(hint)}</span>` : ''}
    </div>`;
}

function errorNote(message) {
  return `<div class="form-note form-note--danger" data-form-error hidden>${icon('error', { size: 18 })}<span>${escapeHtml(message)}</span></div>`;
}

function showError(sheet, message) {
  const note = sheet.el.querySelector('[data-form-error]');
  if (!note) { toast(message, { type: 'err' }); return; }
  note.hidden = false;
  note.querySelector('span')?.replaceChildren(document.createTextNode(message));
  note.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function hideError(sheet) {
  const note = sheet.el.querySelector('[data-form-error]');
  if (note) note.hidden = true;
}

const formEl = (sheet) => sheet.el.querySelector('form');
const fieldValue = (form, name) => String(form.elements.namedItem(name)?.value ?? '').trim();
const fieldChecked = (form, name) => !!form.elements.namedItem(name)?.checked;
const repoLabel = (repo) => (repo ? `${repo.owner}/${repo.repo} · ${repo.branch}` : '—');

function repoConfig(raw) {
  const branch = String(raw?.branch || 'main').trim() || 'main';
  const owner = String(raw?.owner || '').trim();
  const repo = String(raw?.repo || '').trim();
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo) || !isValidRepoPart(branch)) return null;
  return { owner, repo, branch };
}

/* ── Login gate (brute-force friction, client side) ─────────────────────── */

function readGate() {
  const gate = storageGet(GATE_KEY, null);
  return gate && typeof gate === 'object' ? { fails: Number(gate.fails) || 0, until: Number(gate.until) || 0 } : { fails: 0, until: 0 };
}

function registerFailure() {
  const gate = readGate();
  gate.fails += 1;
  if (gate.fails >= 5) gate.until = Date.now() + Math.min(5 * 60_000, 30_000 * 2 ** (gate.fails - 5));
  storageSet(GATE_KEY, gate);
  return gate;
}

function resetGate() { storageSet(GATE_KEY, { fails: 0, until: 0 }); }

/* ── Login ──────────────────────────────────────────────────────────────── */

let vaultLookup = null;

async function lookupVault() {
  if (state.vault) return { vault: state.vault, url: state.vaultUrl };
  if (!vaultLookup) vaultLookup = fetchVault(state.site || {});
  const result = await vaultLookup;
  vaultLookup = null;
  if (result?.vault && isVault(result.vault)) {
    state.vault = result.vault;
    state.vaultUrl = result.url;
    return result;
  }
  return { vault: null, url: result?.url || null };
}

async function openLogin() {
  if (isAdmin()) return;
  const button = document.getElementById('loginBtn');
  setButtonBusy(button, true, 'بررسی…');
  try {
    const { vault } = await lookupVault();
    if (vault) openPasswordSheet(vault);
    else openSetupSheet();
  } catch (err) {
    toast(err.message || 'بررسی تنظیمات ناموفق بود', { type: 'err' });
  } finally {
    setButtonBusy(button, false);
  }
}

function openSetupSheet() {
  const repo = repoConfig(state.site);
  const sheet = openSheet({
    title: 'ساخت رمز مدیریت',
    subtitle: 'توکن جدید را به یک رمز تازه وصل کنید',
    size: 'narrow',
    body: `
      <div class="stack" style="gap:16px">
        <div class="login-hero">
          <span class="login-hero__icon">${icon('key', { size: 24 })}</span>
          <div>
            <div class="login-hero__title">فایل امنیتی پیدا نشد</div>
            <div class="login-hero__sub">با یک توکن جدید دارای دسترسی Contents: Read and write، رمز تازه بسازید. فقط توکن رمزگذاری‌شده در مخزن ${escapeHtml(repoLabel(repo))} ذخیره می‌شود.</div>
          </div>
        </div>
        <div class="form-note">${icon('info', { size: 18 })}
          <span>صفحهٔ <span dir="ltr">/setup/</span> عمداً روی سایت عمومی وجود ندارد؛ این فرمِ بازیابی در همین صفحه کار می‌کند.</span>
        </div>
      </div>
    `,
    footer: `
      <button class="btn btn--text btn--sm" type="button" data-token-login>${icon('key', { size: 17 })} ورود موقت با توکن</button>
      <span class="spacer"></span>
      <button class="btn btn--outlined btn--sm" type="button" data-demo>${icon('visibility', { size: 17 })} پیش‌نمایش</button>
      <button class="btn btn--filled btn--sm" type="button" data-recover>${icon('shield', { size: 17 })} تنظیم رمز با توکن جدید</button>
    `,
    onMount: (c) => {
      c.el.querySelector('[data-token-login]')?.addEventListener('click', () => { c.close(); openDirectTokenSheet(); });
      c.el.querySelector('[data-demo]')?.addEventListener('click', () => { c.close(); enterDemo(); });
      c.el.querySelector('[data-recover]')?.addEventListener('click', () => { c.close(); openRecoverySheet(); });
    }
  });
  return sheet;
}

/** The only public recovery entry point: a write-enabled GitHub token is
 * required, and no plaintext token or password is ever committed. */
function openRecoverySheet() {
  const repo = repoConfig(state.repo || state.site);
  const sheet = openSheet({
    title: 'تنظیم رمز و توکن جدید',
    subtitle: `مخزن هدف: ${repoLabel(repo)}`,
    size: 'narrow',
    body: `
      <form id="recoveryForm" class="stack" style="gap:14px" novalidate>
        ${errorNote('')}
        <div class="form-note">${icon('security', { size: 18 })}
          <span>توکن جدید فقط برای نوشتن فایل رمزگذاری‌شده به GitHub فرستاده می‌شود. رمز شما از مرورگر خارج نمی‌شود؛ کالاها و تنظیمات فروشگاه تغییر نمی‌کنند.</span>
        </div>
        ${fieldHtml({ label: 'توکن جدید گیت‌هاب', name: 'token', type: 'password', ltr: true, required: true, autocomplete: 'off', placeholder: 'github_pat_… یا ghp_…' })}
        ${fieldHtml({ label: 'رمز مدیریت جدید', name: 'password', type: 'password', required: true, autocomplete: 'new-password', placeholder: 'یک عبارت طولانی و یکتا' })}
        ${fieldHtml({ label: 'تکرار رمز جدید', name: 'confirmation', type: 'password', required: true, autocomplete: 'new-password' })}
        ${fieldHtml({ label: 'یادآور رمز (اختیاری؛ عمومی)', name: 'hint', maxlength: 80, hint: 'خود رمز یا توکن را اینجا ننویسید.' })}
      </form>
    `,
    footer: `<span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="recoveryForm" data-save>${icon('shield', { size: 17 })} ذخیره امن و ساخت رمز</button>`,
    onMount: (c) => {
      const form = c.el.querySelector('#recoveryForm');
      const button = c.el.querySelector('[data-save]');
      form.elements.namedItem('token')?.focus();
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        hideError(c);
        if (!repo) { showError(c, 'مخزن تنظیم نشده است؛ data/site.json را بررسی کنید.'); return; }
        setButtonBusy(button, true, 'در حال بررسی و رمزگذاری…');
        try {
          const { vault, api } = await recoverVault({
            repo,
            token: fieldValue(form, 'token'),
            password: form.elements.namedItem('password').value,
            confirmation: form.elements.namedItem('confirmation').value,
            hint: fieldValue(form, 'hint')
          });
          state.vault = vault;
          state.vaultUrl = null;
          if (isAdmin()) state.api = api;
          resetGate();
          form.reset();
          c.close();
          toast('رمز و توکن جدید ذخیره شد. برای ورود، رمز تازه را وارد کنید.', { type: 'ok', duration: 7000 });
          if (!isAdmin()) openPasswordSheet(vault);
        } catch (err) {
          showError(c, err?.message || 'ساخت فایل امنیتی ناموفق بود.');
        } finally {
          setButtonBusy(button, false);
        }
      });
    }
  });
  return sheet;
}

function openPasswordSheet(vault) {
  const gate = readGate();
  const lockedFor = Math.max(0, Math.ceil((gate.until - Date.now()) / 1000));
  const repo = repoConfig(vault.repo);
  const sheet = openSheet({
    title: 'ورود مدیر',
    subtitle: repo ? repoLabel(repo) : 'مخزن تنظیم نشده',
    size: 'narrow',
    body: `
      <form id="loginForm" class="stack" style="gap:16px" novalidate>
        <div class="login-hero">
          <span class="login-hero__icon">${icon('lock', { size: 24 })}</span>
          <div>
            <div class="login-hero__title">رمز مدیریت را وارد کنید</div>
            <div class="login-hero__sub">رمز در همین مرورگر، توکن ذخیره‌شده در فایل امنیتی را باز می‌کند. رمز هیچ‌جا ارسال نمی‌شود.</div>
          </div>
        </div>
        ${errorNote('رمز یا اتصال ناموفق بود.')}
        ${vault.hint ? `<div class="form-note">${icon('info', { size: 18 })}<span>یادآور شما: ${escapeHtml(vault.hint)}</span></div>` : ''}
        <div class="field">
          <span class="field__label">رمز عبور</span>
          <div class="password-wrap">
            <input class="input" type="password" name="password" id="loginPassword" autocomplete="current-password"
                   placeholder="••••••••" required autofocus>
            <button class="icon-btn" type="button" data-toggle-password aria-label="نمایش رمز">
              ${icon('visibility', { size: 19 })}
            </button>
          </div>
          <span class="field__error"></span>
        </div>
        ${lockedFor ? `<div class="form-note form-note--danger">${icon('warning', { size: 18 })}<span data-lock-msg>تلاش‌های ناموفق زیاد بوده؛ ${formatNum(lockedFor, currentNumerals())} ثانیه صبر کنید.</span></div>` : ''}
        <div class="form-note">
          ${icon('security', { size: 18 })}
          <span>رمز را فراموش کرده‌اید؟ رمز هیچ‌جا ذخیره نمی‌شود، اما با
            <button class="linklike" type="button" data-forgot>راهنمای بازیابی</button>
            می‌توانید از نو رمز بسازید.</span>
        </div>
        <div class="form-note">
          ${icon('help', { size: 18 })}
          <span>اولین بار است؟ <a href="help/" target="_blank" rel="noopener" style="text-decoration:underline">راهنمای تصویری مدیر</a> قدم‌به‌قدم توضیح داده است.</span>
        </div>
      </form>
    `,
    footer: `
      <button class="btn btn--text btn--sm" type="button" data-recover>توکن منقضی شده؟ ساخت رمز تازه</button>
      <button class="btn btn--text btn--sm" type="button" data-token-login>ورود موقت با توکن</button>
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="loginForm" data-submit>${icon('lock_open', { size: 17 })} ورود</button>
    `,
    onMount: (c) => {
      const form = c.el.querySelector('#loginForm');
      const submit = c.el.querySelector('[data-submit]');
      c.el.querySelector('[data-toggle-password]')?.addEventListener('click', (event) => {
        const input = c.el.querySelector('#loginPassword');
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        event.currentTarget.innerHTML = icon(show ? 'visibility_off' : 'visibility', { size: 19 });
        event.currentTarget.setAttribute('aria-label', show ? 'پنهان کردن رمز' : 'نمایش رمز');
        input.focus();
      });
      c.el.querySelector('[data-recover]')?.addEventListener('click', () => { c.close(); openRecoverySheet(); });
      c.el.querySelector('[data-token-login]')?.addEventListener('click', () => { c.close(); openDirectTokenSheet(); });
      c.el.querySelector('[data-forgot]')?.addEventListener('click', () => { c.close(); openForgotPassword(); });
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        hideError(c);
        const password = form.elements.namedItem('password').value;
        const passwordField = form.elements.namedItem('password');
        fieldError(passwordField, '');
        if (!password) { fieldError(passwordField, 'رمز عبور را وارد کنید.'); passwordField.focus(); return; }
        if (!cryptoAvailable()) {
          showError(c, 'رمزنگاری مرورگر در دسترس نیست. سایت را روی HTTPS باز کنید.');
          return;
        }
        const freshGate = readGate();
        if (freshGate.until > Date.now()) {
          showError(c, `تلاش‌های ناموفق زیاد بوده؛ ${formatNum(Math.ceil((freshGate.until - Date.now()) / 1000), currentNumerals())} ثانیه دیگر تلاش کنید.`);
          return;
        }
        if (!repo) {
          showError(c, 'اطلاعات مخزن در فایل امنیتی کامل نیست. با توکن جدید رمز را دوباره تنظیم کنید.');
          return;
        }
        setButtonBusy(submit, true, 'در حال باز کردن…');
        try {
          await unlockAndEnter({ vault, password, repo });
          resetGate();
          c.close();
        } catch (err) {
          setButtonBusy(submit, false);
          if (err?.code === 'bad-password') {
            const gateNow = registerFailure();
            const wait = Math.ceil((gateNow.until - Date.now()) / 1000);
            fieldError(passwordField, 'رمز عبور نادرست است.');
            showError(c, wait > 0
              ? `رمز نادرست است. برای جلوگیری از حدس زدن، ${formatNum(wait, currentNumerals())} ثانیه صبر کنید.`
              : 'رمز عبور نادرست است. دوباره تلاش کنید.');
            passwordField.select();
          } else {
            showError(c, err?.message || 'ورود ناموفق بود.');
          }
        }
      });
    }
  });
  return sheet;
}

async function unlockAndEnter({ vault, password, repo, token: directToken = null, adminName = '' }) {
  let token = directToken;
  if (!token) {
    const opened = await openVault(vault, password);
    token = opened.token;
    if (!adminName && opened.login) adminName = '';
  }
  const api = createGitHub({ token, ...repo });
  const branchInfo = await api.getBranch(repo.branch);
  if (!branchInfo.exists) {
    throw new ApiError(`شاخه «${repo.branch}» در مخزن پیدا نشد.`, { code: 'branch' });
  }
  const repoInfo = await api.getRepo();
  if (repoInfo.canPush === false) {
    throw new ApiError('توکن فقط دسترسی خواندن دارد. در تنظیمات توکن، Contents را روی Read and write بگذارید.', { code: 'forbidden' });
  }
  const [file, user] = await Promise.all([api.getFile('data/store.json'), api.getUser()]);

  let remote = makeDefaultData();
  let sha = null;
  let legacyStore = false;
  if (file) {
    try {
      // Tolerate files written by the early setup build (base64-wrapped JSON).
      const { value, repaired } = parseJsonLoose(file.text);
      remote = parseStoreJson(repaired ? JSON.stringify(value) : file.text);
      if (repaired) legacyStore = true;
    } catch (err) {
      throw new ApiError('فایل data/store.json در مخزن معتبر نیست. لطفاً نسخه پشتیبان را بررسی کنید.', { code: 'bad-data' });
    }
    sha = file.sha;
  }

  const draft = readDraft(repo);
  let initialData = remote;
  let restored = false;
  if (draft && draft.data) {
    try {
      const draftData = normalizeStore(draft.data);
      if (serializeStore(draftData) !== serializeStore(remote)) {
        // Never apply leftovers silently: the admin confirms first.
        const restore = await confirmDialog({
          title: 'تغییرات منتشرنشده پیدا شد',
          message: 'از نشست قبلی تغییراتی مانده که روی سایت نرفته است. بازیابی شود؟',
          confirmText: 'بازیابی کن',
          cancelText: 'دور بریز',
          details: `${icon('info', { size: 18 })}<span>تا وقتی «اعمال تغییرات» را نزنید، این تغییرات روی سایت دیده نمی‌شوند.</span>`
        });
        if (restore) {
          initialData = draftData;
          restored = true;
        } else {
          clearDraft(repo);
        }
      }
    } catch { /* ignore a broken draft */ }
  }

  const displayName = adminName.trim() || state.data?.settings?.adminName || user.name || user.login || 'مدیر فروشگاه';
  startAdminSession({
    data: initialData,
    baseline: remote,
    sha,
    site: state.site,
    repo,
    api,
    user: { name: displayName, login: user.login || '', avatarUrl: user.avatarUrl || '' },
    vault: vault || null,
    vaultUrl: state.vaultUrl || null,
    mode: 'admin'
  });
  refreshDirty();
  if (restored) {
    persistDraft();
    toast('تغییرات ذخیره‌نشده‌ی قبلی بازیابی شد. برای انتشار، دکمه «انتشار» را بزنید.', { type: 'warn', duration: 6000 });
  } else {
    toast(`خوش آمدید${displayName ? `، ${displayName}` : ''}`, { type: 'ok' });
  }
  if (legacyStore) {
    // The file in the repo was double-encoded by an early build. Publishing
    // rewrites it as plain JSON, so nudge the owner once.
    toast('فایل لیست روی مخزن قالب قدیمی دارد؛ با اولین «انتشار» به‌صورت خودکار اصلاح می‌شود.', {
      type: 'info', duration: 9000
    });
  }
  if (!state.sha) {
    // The file may be brand new — remember to create it on publish.
    state.sha = null;
  }
  // The owner asked for a management screen on login: the panel is the place
  // to change stock and items, not the public list.
  openManage().catch((err) => console.error('[manage]', err));
  return true;
}

function openDirectTokenSheet() {
  if (isAdmin()) return;
  const fallback = state.repo || repoConfig(state.vault?.repo) || {};
  openSheet({
    title: 'ورود موقت با توکن',
    subtitle: 'برای عیب‌یابی یا وقتی رمز را فراموش کرده‌اید',
    size: 'narrow',
    body: `
      <form id="tokenForm" class="stack" style="gap:14px" novalidate>
        <div class="form-note">
          ${icon('warning', { size: 18 })}
          <span>توکن فقط در حافظه همین تب نگه داشته می‌شود و با بستن صفحه پاک می‌شود. برای استفاده روزمره، از «رمز و توکن» رمز تازه بسازید.</span>
        </div>
        ${fieldHtml({ label: 'توکن گیت‌هاب', name: 'token', placeholder: 'github_pat_… یا ghp_…', required: true, ltr: true, autocomplete: 'off' })}
        <div class="grid-2">
          ${fieldHtml({ label: 'مالک مخزن', name: 'owner', value: fallback.owner || '', ltr: true, required: true, placeholder: 'username' })}
          ${fieldHtml({ label: 'نام مخزن', name: 'repo', value: fallback.repo || '', ltr: true, required: true, placeholder: 'Online_list' })}
        </div>
        <div class="grid-2">
          ${fieldHtml({ label: 'شاخه', name: 'branch', value: fallback.branch || 'main', ltr: true, required: true })}
          ${fieldHtml({ label: 'نام نمایشی مدیر', name: 'adminName', value: state.data?.settings?.adminName || '', placeholder: 'مدیر فروشگاه' })}
        </div>
        ${errorNote('')}
      </form>
    `,
    footer: `
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="tokenForm" data-submit>${icon('login', { size: 17 })} اتصال</button>
    `,
    onMount: (c) => {
      const form = c.el.querySelector('#tokenForm');
      const submit = c.el.querySelector('[data-submit]');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        hideError(c);
        const values = {
          token: fieldValue(form, 'token'),
          owner: fieldValue(form, 'owner'),
          repo: fieldValue(form, 'repo'),
          branch: fieldValue(form, 'branch') || 'main',
          adminName: fieldValue(form, 'adminName')
        };
        const tokenInput = form.elements.namedItem('token');
        if (!looksLikeToken(values.token)) {
          fieldError(tokenInput, 'این مقدار شبیه توکن گیت‌هاب نیست.');
          tokenInput.focus();
          return;
        }
        const repo = repoConfig(values);
        if (!repo) { showError(c, 'نام مالک، مخزن یا شاخه معتبر نیست.'); return; }
        setButtonBusy(submit, true, 'در حال اتصال…');
        try {
          await unlockAndEnter({ vault: null, repo, token: values.token, adminName: values.adminName });
          c.close();
          toast('با توکن وارد شدید. برای ساخت رمز تازه: تنظیمات ← رمز و توکن ← ساخت رمز جدید', { type: 'info', duration: 7000 });
        } catch (err) {
          setButtonBusy(submit, false);
          showError(c, err?.message || 'اتصال ناموفق بود.');
        }
      });
    }
  });
}

/**
 * Recovery guide opened from the login sheet. Because the password is never
 * stored anywhere, "forgot my password" always means creating a new vault:
 * a write-enabled token can directly replace the old vault in the recovery
 * dialog, without deleting stock data or publishing the local setup page.
 */
function openForgotPassword() {
  openSheet({
    title: 'رمز را فراموش کرده‌اید؟',
    subtitle: 'رمز ذخیره نمی‌شود؛ پس بازیابی یعنی ساختن رمز تازه',
    size: 'narrow',
    body: `
      <div class="stack" style="gap:16px">
        <div class="form-note">
          ${icon('info', { size: 18 })}
          <span>مرورگر با PBKDF2 از رمز شما کلید می‌سازد و فقط نسخهٔ رمزگذاری‌شدهٔ توکن در مخزن می‌ماند.
          بدون رمز آن فایل باز نمی‌شود؛ پس «بازیابی رمز» وجود ندارد و باید رمز تازه بسازید.</span>
        </div>
        <div class="sheet__section">
          <div class="sheet__legend">${icon('key', { size: 18 })} راه اول — توکن گیت‌هاب را دارید</div>
          <ol class="cred-steps">
            <li><span class="cred-steps__num">۱</span><b>تنظیم رمز با توکن جدید</b> را در پایین همین پنجره بزنید.</li>
            <li><span class="cred-steps__num">۲</span>توکن دارای دسترسی نوشتن و رمز تازه را وارد کنید؛ فایل امنیتی قبلی مستقیم جایگزین می‌شود.</li>
          </ol>
        </div>
        <div class="sheet__section">
          <div class="sheet__legend">${icon('warning', { size: 18 })} راه دوم — توکن را هم ندارید</div>
          <p class="danger-zone__desc">
            یک توکن تازه در
            <a href="https://github.com/settings/tokens" target="_blank" rel="noopener" dir="ltr">github.com/settings/tokens</a>
            بسازید، بعد دکمهٔ «تنظیم رمز با توکن جدید» را در همین پنجره بزنید؛ فایل امنیتی با رمز تازه
            بازنویسی می‌شود. لیست کالاها، دسته‌ها و تنظیمات فروشگاه دست نمی‌خورد.
          </p>
        </div>
      </div>
    `,
    footer: `
      <button class="btn btn--text btn--sm" type="button" data-token>ورود موقت با توکن</button>
      <button class="btn btn--filled btn--sm" type="button" data-recover>تنظیم رمز با توکن جدید</button>
      <span class="spacer"></span>
      <button class="btn btn--filled btn--sm" type="button" data-close>فهمیدم</button>
    `,
    onMount: (c) => {
      c.el.querySelector('[data-token]')?.addEventListener('click', () => { c.close(); openDirectTokenSheet(); });
      c.el.querySelector('[data-recover]')?.addEventListener('click', () => { c.close(); openRecoverySheet(); });
    }
  });
}

function enterDemo() {
  const data = normalizeStore(state.data || makeDefaultData());
  startAdminSession({
    data,
    baseline: data,
    sha: null,
    site: state.site,
    repo: state.repo,
    api: null,
    user: { name: 'پیش‌نمایش' },
    vault: null,
    vaultUrl: null,
    mode: 'demo'
  });
  toast('حالت پیش‌نمایش فعال شد؛ تغییرات ذخیره یا منتشر نمی‌شوند.', { type: 'info', duration: 6000 });
  openManage().catch((err) => console.error('[manage]', err));
}

async function doLogout() {
  if (state.dirty) {
    const ok = await confirmDialog({
      title: 'خروج از حالت مدیریت',
      message: 'تغییرات منتشرنشده دارید. با خروج، این تغییرات از بین می‌رود.',
      confirmText: 'خروج بدون انتشار',
      danger: true
    });
    if (!ok) return;
  }
  endAdminSession();
  document.querySelectorAll('dialog.sheet[open]').forEach((d) => { try { d.close(); } catch { /* ignore */ } });
  toast('از حالت مدیریت خارج شدید', { type: 'ok' });
}

/* ── Admin menus ────────────────────────────────────────────────────────── */

function openAdminMenu(anchor) {
  const items = [
    { label: 'پنل مدیریت', icon: 'inventory_2', onSelect: openManage },
    { separator: true },
    { label: 'تنظیمات فروشگاه', icon: 'settings', onSelect: openSettings },
    { label: 'رمز و توکن', icon: 'key', onSelect: openSecurity },
    { label: 'نسخه پشتیبان', icon: 'download', onSelect: exportBackup },
    { label: 'راهنمای مدیر', icon: 'help', onSelect: openHelp },
    { label: 'تاریخچه', icon: 'history', onSelect: () => document.dispatchEvent(new CustomEvent('ol:history')) }
  ];
  if (state.dirty) {
    items.push({ separator: true });
    items.push({ label: 'بازگردانی تغییرات', icon: 'replay', onSelect: discardChanges });
  }
  items.push({ separator: true });
  items.push({ label: 'بازنشانی لیست', icon: 'delete', danger: true, onSelect: openResetSheet });
  items.push({
    label: isDemo() ? 'خروج از پیش‌نمایش' : 'قفل کردن',
    icon: isDemo() ? 'logout' : 'lock',
    danger: true,
    onSelect: doLogout
  });
  openMenu(anchor, items);
}

function openAddMenu(anchor) {
  openMenu(anchor, [
    { heading: 'افزودن' },
    { label: 'دستگاه جدید', icon: 'add', onSelect: () => openDeviceEditor({}) },
    { label: 'دسته‌بندی جدید', icon: 'category', onSelect: () => openCategoryEditor({}) },
    { separator: true },
    { label: 'تنظیمات فروشگاه', icon: 'settings', onSelect: openSettings },
    { label: 'رمز و توکن', icon: 'key', onSelect: openSecurity }
  ], { align: 'start' });
}

function openDeviceMenu(anchor, id) {
  const device = state.data?.devices.find((d) => d.id === id);
  if (!device) return;
  const siblings = state.data.devices
    .filter((d) => d.categoryId === device.categoryId)
    .sort((a, b) => a.order - b.order);
  const idx = siblings.findIndex((d) => d.id === id);
  openMenu(anchor, [
    { label: 'ویرایش دستگاه', icon: 'edit', onSelect: () => openDeviceEditor({ id }) },
    { label: 'تکثیر', icon: 'content_copy', onSelect: () => duplicateDevice(id) },
    { label: 'انتقال به بالای دسته', icon: 'arrow_upward', disabled: idx <= 0, onSelect: () => moveDevice(id, -1) },
    { label: 'انتقال به پایین دسته', icon: 'arrow_downward', disabled: idx < 0 || idx >= siblings.length - 1, onSelect: () => moveDevice(id, 1) },
    { separator: true },
    {
      label: device.hidden ? 'نمایش در سایت' : 'پنهان کردن از سایت',
      icon: device.hidden ? 'visibility' : 'visibility_off',
      onSelect: () => toggleDeviceFlag(id, 'hidden')
    },
    {
      label: device.featured ? 'حذف از پیشنهادها' : 'افزودن به پیشنهادها',
      icon: 'star',
      onSelect: () => toggleDeviceFlag(id, 'featured')
    },
    { separator: true },
    { label: 'حذف دستگاه', icon: 'delete', danger: true, onSelect: () => deleteDevice(id) }
  ], { align: 'end' });
}

/* ── Device actions ─────────────────────────────────────────────────────── */

function toggleDeviceFlag(id, flag) {
  mutate((d) => {
    const device = d.devices.find((x) => x.id === id);
    if (!device) return;
    device[flag] = !device[flag];
    device.updatedAt = new Date().toISOString();
  }, 'data');
  toast('ذخیره شد؛ برای اعمال روی سایت منتشر کنید.', { type: 'ok' });
}

function moveDevice(id, dir) {
  mutate((d) => {
    const device = d.devices.find((x) => x.id === id);
    if (!device) return;
    const siblings = d.devices.filter((x) => x.categoryId === device.categoryId).sort((a, b) => a.order - b.order);
    const idx = siblings.findIndex((x) => x.id === id);
    const other = siblings[idx + dir];
    if (!other) return;
    const a = siblings[idx];
    const b = other;
    const tmp = a.order;
    a.order = b.order;
    b.order = tmp;
    if (a.order === b.order) {
      siblings.forEach((x, i) => { x.order = i; });
    }
    a.updatedAt = new Date().toISOString();
  }, 'data');
}

function duplicateDevice(id) {
  const source = state.data?.devices.find((d) => d.id === id);
  if (!source) return;
  mutate((d) => {
    const now = new Date().toISOString();
    const maxOrder = d.devices.reduce((m, x) => Math.max(m, x.order), 0);
    d.devices.push({
      ...deepClone(source),
      id: uid('dev'),
      name: `${source.name} (کپی)`,
      featured: false,
      hidden: true,
      order: maxOrder + 1,
      createdAt: now,
      updatedAt: now
    });
  }, 'data');
  toast('یک نسخه کپی ساخته شد (پنهان). برای ویرایش، آن را باز کنید.', { type: 'ok', duration: 4200 });
}

async function deleteDevice(id) {
  const device = state.data?.devices.find((d) => d.id === id);
  if (!device) return;
  const ok = await confirmDialog({
    title: 'حذف دستگاه',
    message: `«${device.name}» از لیست حذف می‌شود. این تغییر بعد از انتشار روی سایت اعمال می‌شود.`,
    confirmText: 'حذف کن',
    danger: true
  });
  if (!ok) return;
  mutate((d) => {
    d.devices = d.devices.filter((x) => x.id !== id);
  }, 'data');
  toast('دستگاه حذف شد. برای اعمال، منتشر کنید.', { type: 'ok' });
}

function openDeviceEditor({ id = null, categoryId = '' } = {}) {
  if (!isAdmin()) { openLogin(); return; }
  if (!state.data.categories.length) {
    openSheet({
      title: 'اول یک دسته بسازید',
      size: 'narrow',
      body: `<p class="t-sm" style="color:var(--text-2);line-height:1.9">دستگاه‌ها داخل دسته‌بندی‌ها قرار می‌گیرند. قبل از افزودن دستگاه، حداقل یک دسته بسازید.</p>`,
      footer: `<span class="spacer"></span><button class="btn btn--filled btn--sm" type="button" data-new-cat>${icon('category', { size: 17 })} ساخت دسته</button>`,
      onMount: (c) => c.el.querySelector('[data-new-cat]')?.addEventListener('click', () => { c.close(); openCategoryEditor({}); })
    });
    return;
  }
  const device = id ? state.data.devices.find((d) => d.id === id) : null;
  if (id && !device) { toast('دستگاه پیدا نشد', { type: 'err' }); return; }
  const isNew = !device;
  const draft = device || {
    name: '', brand: '', categoryId: categoryId || state.data.categories[0]?.id || '',
    price: 0, priceOnRequest: false, stock: 1, condition: 'نو', warranty: '',
    specs: {}, note: '', image: '', featured: false, hidden: false
  };
  const categoryOptions = [
    ...state.data.categories.map((c) => ({ value: c.id, label: c.title })),
    { value: '', label: 'بدون دسته' }
  ];
  const conditionOptions = CONDITION_OPTIONS.map((c) => ({ value: c, label: c }));

  const sheet = openSheet({
    title: isNew ? 'افزودن دستگاه' : 'ویرایش دستگاه',
    subtitle: isNew ? 'اطلاعات دستگاه را کامل کنید' : draft.name,
    size: 'wide',
    body: `
      <form id="deviceForm" class="sheet__section" novalidate>
        ${errorNote('')}
        <div class="grid-2">
          ${fieldHtml({ label: 'نام دستگاه', name: 'name', value: draft.name, required: true, maxlength: 120, placeholder: 'مثلاً آیفون ۱۶ پرو مکس ۲۵۶ گیگ' })}
          ${fieldHtml({ label: 'برند', name: 'brand', value: draft.brand, maxlength: 60, placeholder: 'Apple' })}
        </div>
        <div class="grid-2">
          ${selectHtml({ label: 'دسته‌بندی', name: 'categoryId', value: draft.categoryId, options: categoryOptions, required: false })}
          ${selectHtml({ label: 'وضعیت کالا', name: 'condition', value: draft.condition, options: conditionOptions })}
        </div>
        <div class="grid-2">
          ${fieldHtml({ label: 'قیمت', name: 'price', value: draft.price ? String(draft.price) : '', type: 'text', inputmode: 'numeric', ltr: true, hint: `به ${state.data.settings.currency || 'تومان'} — خالی یا صفر یعنی «استعلام قیمت»` })}
          ${fieldHtml({ label: 'موجودی', name: 'stock', value: String(draft.stock), type: 'number', min: 0, max: 9999, step: 1, ltr: true, hint: 'تعداد دستگاه موجود در انبار' })}
        </div>
        <label class="check check--card">
          <input type="checkbox" name="priceOnRequest" ${draft.priceOnRequest ? 'checked' : ''}>
          <span>قیمت را اعلام نکنید و به‌جای آن «استعلام قیمت» نمایش داده شود.</span>
        </label>
        <div class="grid-2">
          ${fieldHtml({ label: 'گارانتی', name: 'warranty', value: draft.warranty, maxlength: 80, placeholder: '۱۸ ماه گارانتی شرکتی' })}
          ${fieldHtml({ label: 'آدرس تصویر (اختیاری)', name: 'image', value: draft.image, ltr: true, autocomplete: 'off', placeholder: 'https://…', hint: 'اگر خالی باشد، آیکون دسته نمایش داده می‌شود.' })}
        </div>

        <fieldset class="sheet__section spec-section">
          <legend class="sheet__legend">${icon('tune', { size: 18 })} مشخصات کالا</legend>
          <p class="spec-section__hint">فقط همین چند فیلد را پر کنید؛ عنوان‌ها از دستهٔ انتخاب‌شده می‌آیند.</p>
          <div id="specsHost" class="grid-2"></div>
        </fieldset>

        <fieldset class="sheet__section spec-section">
          <legend class="sheet__legend">${icon('edit_note', { size: 18 })} مشخصات اضافه (اختیاری)</legend>
          <p class="spec-section__hint">اگر این کالا چیز خاصی دارد که در فیلدهای دسته نیست، همین‌جا برای همین آگهی اضافه کنید.</p>
          <div id="extraSpecsHost" class="extra-specs"></div>
          <div>
            <button class="btn btn--text btn--sm" type="button" data-add-extra>${icon('add', { size: 17 })} افزودن مشخصهٔ دلخواه</button>
          </div>
        </fieldset>

        <div class="sheet__section">
          <div class="sheet__legend">${icon('edit_note', { size: 18 })} توضیح و نمایش</div>
          ${fieldHtml({ label: 'توضیح کوتاه', name: 'note', value: draft.note, rows: 2, maxlength: 400, placeholder: 'مثلاً: تک‌سیم، باتری ۱۰۰٪، همراه با جعبه' })}
          <div class="grid-2">
            ${switchHtml({ label: 'نمایش در پیشنهادهای ویژه', name: 'featured', checked: draft.featured })}
            ${switchHtml({ label: 'پنهان کردن از سایت', name: 'hidden', checked: draft.hidden, hint: 'برای آماده‌سازی قبل از انتشار' })}
          </div>
        </div>
      </form>
    `,
    footer: `
      ${!isNew ? `<button class="btn btn--text btn--sm" type="button" data-delete style="color:var(--danger)">${icon('delete', { size: 17 })} حذف</button>` : ''}
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="deviceForm" data-save>${icon('check', { size: 17 })} ${isNew ? 'افزودن' : 'ذخیره'}</button>
    `,
    onMount: (c) => {
      const form = c.el.querySelector('#deviceForm');
      const specsHost = c.el.querySelector('#specsHost');
      const extraHost = c.el.querySelector('#extraSpecsHost');
      const categorySelect = form.elements.namedItem('categoryId');
      const saveBtn = c.el.querySelector('[data-save]');

      const addExtraRow = (row = {}) => {
        if (extraHost.querySelectorAll('[data-extra-row]').length >= 8) {
          toast('حداکثر ۸ مشخصهٔ اضافه برای هر کالا.', { type: 'warn' });
          return;
        }
        const el = extraSpecRow(row);
        extraHost.append(el);
        hydrateIcons(el);
        return el;
      };
      (deviceExtraSpecs(draft)).forEach((row) => addExtraRow(row));
      c.el.querySelector('[data-add-extra]')?.addEventListener('click', () => {
        addExtraRow()?.querySelector('[data-extra-label]')?.focus();
      });
      extraHost.addEventListener('click', (event) => {
        if (event.target.closest('[data-remove-extra]')) event.target.closest('[data-extra-row]')?.remove();
      });

      const renderSpecs = () => {
        const typed = {};
        specsHost.querySelectorAll('[data-spec-key]').forEach((input) => {
          typed[input.dataset.specKey] = input.value;
        });
        const values = { ...(draft.specs || {}), ...typed };
        const cat = getCategory(state.data, categorySelect.value);
        if (!cat) {
          specsHost.innerHTML = `<div class="form-note" style="grid-column:1/-1">${icon('info', { size: 18 })}<span>این دستگاه بدون دسته است؛ مشخصات اختصاصی ندارد.</span></div>`;
          return;
        }
        if (!cat.fields.length) {
          specsHost.innerHTML = `<div class="form-note" style="grid-column:1/-1">${icon('info', { size: 18 })}<span>برای دسته «${escapeHtml(cat.title)}» هنوز مشخصه‌ای تعریف نشده است. از ویرایش دسته می‌توانید اضافه کنید.</span></div>`;
          return;
        }
        specsHost.innerHTML = cat.fields.map((f) => fieldHtml({
          label: f.unit ? `${f.label} (${f.unit})` : f.label,
          name: `spec_${f.key}`,
          value: values[f.key] || '',
          maxlength: 300,
          placeholder: '—'
        }).replace('<input class="input"', `<input data-spec-key="${escapeHtml(f.key)}" class="input"`)).join('');
      };

      categorySelect.addEventListener('change', renderSpecs);
      renderSpecs();

      form.addEventListener('submit', (event) => {
        event.preventDefault();
        hideError(c);
        const nameInput = form.elements.namedItem('name');
        const name = fieldValue(form, 'name');
        let valid = true;
        if (!name) { fieldError(nameInput, 'نام دستگاه را وارد کنید.'); valid = false; }
        const priceInput = form.elements.namedItem('price');
        const priceOnRequest = fieldChecked(form, 'priceOnRequest');
        const priceRaw = parseNumber(fieldValue(form, 'price'));
        const price = Number.isFinite(priceRaw) ? Math.max(0, Math.round(priceRaw)) : 0;
        if (!priceOnRequest && fieldValue(form, 'price') && !Number.isFinite(priceRaw)) {
          fieldError(priceInput, 'قیمت باید عدد باشد.');
          valid = false;
        }
        const stockInput = form.elements.namedItem('stock');
        const stockRaw = parseNumber(fieldValue(form, 'stock'));
        if (!Number.isFinite(stockRaw) || stockRaw < 0) {
          fieldError(stockInput, 'موجودی باید عددی صفر یا بیشتر باشد.');
          valid = false;
        }
        const image = fieldValue(form, 'image');
        if (image && !/^(https?:\/\/|data:image\/)/i.test(image)) {
          fieldError(form.elements.namedItem('image'), 'آدرس تصویر باید با https:// شروع شود.');
          valid = false;
        }
        if (!valid) {
          form.querySelector('.field.is-invalid .input, .field.is-invalid .select')?.focus();
          showError(c, 'چند مورد نیاز به اصلاح دارد؛ فیلدهای مشخص‌شده را بررسی کنید.');
          return;
        }
        const categoryId = fieldValue(form, 'categoryId');
        const specs = {};
        const cat = getCategory(state.data, categoryId);
        for (const f of cat?.fields || []) {
          const input = specsHost.querySelector(`[data-spec-key="${CSS.escape(f.key)}"]`);
          const value = input ? input.value.trim() : '';
          if (value) specs[f.key] = value;
        }
        const preserved = { ...(draft.specs || {}) };
        for (const key of Object.keys(preserved)) {
          if (!(key in specs) && !(cat?.fields || []).some((f) => f.key === key)) {
            specs[key] = preserved[key];
          }
        }
        const extraSpecs = [];
        const seenExtra = new Set();
        for (const row of extraHost.querySelectorAll('[data-extra-row]')) {
          const label = row.querySelector('[data-extra-label]').value.trim();
          const value = row.querySelector('[data-extra-value]').value.trim();
          if (!label && !value) continue;
          if (!label || !value) {
            row.classList.add('is-invalid');
            row.querySelector(label ? '[data-extra-value]' : '[data-extra-label]')?.focus();
            showError(c, 'برای هر مشخصهٔ اضافه، هم عنوان و هم مقدار را بنویسید.');
            return;
          }
          const key = label.toLowerCase();
          if (seenExtra.has(key)) continue;
          seenExtra.add(key);
          extraSpecs.push({ label, value });
        }
        const patch = {
          name,
          brand: fieldValue(form, 'brand'),
          categoryId,
          condition: fieldValue(form, 'condition') || CONDITION_OPTIONS[0],
          price,
          priceOnRequest,
          stock: Math.round(stockRaw),
          warranty: fieldValue(form, 'warranty'),
          image,
          note: fieldValue(form, 'note'),
          featured: fieldChecked(form, 'featured'),
          hidden: fieldChecked(form, 'hidden'),
          specs,
          extraSpecs
        };
        setButtonBusy(saveBtn, true, 'ذخیره…');
        try {
          mutate((d) => {
            const now = new Date().toISOString();
            if (isNew) {
              const maxOrder = d.devices.reduce((m, x) => Math.max(m, x.order), 0);
              d.devices.push({
                ...patch,
                id: uid('dev'),
                order: maxOrder + 1,
                createdAt: now,
                updatedAt: now
              });
            } else {
              const target = d.devices.find((x) => x.id === device.id);
              if (!target) return;
              Object.assign(target, patch, { updatedAt: now });
            }
          }, 'data');
          c.close();
          toast(isNew ? 'دستگاه اضافه شد؛ برای دیدن روی سایت منتشر کنید.' : 'تغییرات دستگاه ذخیره شد.', { type: 'ok' });
        } catch (err) {
          setButtonBusy(saveBtn, false);
          showError(c, err.message || 'ذخیره ناموفق بود.');
        }
      });

      c.el.querySelector('[data-delete]')?.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'حذف دستگاه',
          message: `«${device.name}» حذف شود؟`,
          confirmText: 'حذف',
          danger: true
        });
        if (!ok) return;
        mutate((d) => { d.devices = d.devices.filter((x) => x.id !== device.id); }, 'data');
        c.close();
        toast('دستگاه حذف شد.', { type: 'ok' });
      });
    }
  });
  return sheet;
}

/* ── Category editor ────────────────────────────────────────────────────── */

function catFieldRow(field) {
  const row = document.createElement('div');
  row.className = 'cat-field';
  row.dataset.fieldRow = '1';
  row.dataset.key = field.key;
  row.innerHTML = `
    <input class="input" data-field-label value="${escapeHtml(field.label)}" placeholder="عنوان مشخصه" maxlength="40" aria-label="عنوان مشخصه">
    <input class="input" data-field-unit value="${escapeHtml(field.unit || '')}" placeholder="واحد" maxlength="18" aria-label="واحد">
    <label class="cat-field__show" title="نمایش در ردیف">
      <input type="checkbox" data-field-show ${field.showInRow ? 'checked' : ''} aria-label="نمایش در ردیف دستگاه">
    </label>
    <button class="icon-btn" type="button" data-move="up" aria-label="بالا">${icon('arrow_upward', { size: 16 })}</button>
    <button class="icon-btn" type="button" data-move="down" aria-label="پایین">${icon('arrow_downward', { size: 16 })}</button>
    <button class="icon-btn" type="button" data-remove-field aria-label="حذف مشخصه" style="color:var(--danger)">${icon('close', { size: 16 })}</button>
  `;
  return row;
}

function extraSpecRow({ label = '', value = '' } = {}) {
  const row = document.createElement('div');
  row.className = 'extra-spec';
  row.dataset.extraRow = '1';
  row.innerHTML = `
    <input class="input" data-extra-label value="${escapeHtml(label)}" placeholder="عنوان (مثلاً ایراد فنی)" maxlength="40" aria-label="عنوان مشخصهٔ اضافه">
    <input class="input" data-extra-value value="${escapeHtml(value)}" placeholder="مقدار" maxlength="300" aria-label="مقدار مشخصهٔ اضافه">
    <button class="icon-btn" type="button" data-remove-extra aria-label="حذف مشخصه" style="color:var(--danger)">${icon('close', { size: 16 })}</button>
  `;
  row.addEventListener('input', () => row.classList.remove('is-invalid'));
  return row;
}

function openCategoryEditor({ id = null } = {}) {
  if (!isAdmin()) { openLogin(); return; }
  const category = id ? state.data.categories.find((c) => c.id === id) : null;
  const isNew = !category;
  const draft = category || { ...defaultCategory('', 'category'), fields: [] };
  const icons = [...new Set(CATEGORY_ICONS)];
  const sheet = openSheet({
    title: isNew ? 'دسته‌بندی جدید' : 'ویرایش دسته',
    subtitle: isNew ? 'هر دسته، عنوان‌های مشخصات خودش را دارد' : draft.title,
    size: 'wide',
    body: `
      <form id="categoryForm" class="sheet__section" novalidate>
        ${errorNote('')}
        <div class="grid-2">
          ${fieldHtml({ label: 'نام دسته', name: 'title', value: draft.title, required: true, maxlength: 60, placeholder: 'مثلاً لپ‌تاپ' })}
          ${fieldHtml({ label: 'توضیح کوتاه', name: 'description', value: draft.description, maxlength: 120, placeholder: 'برای بازدیدکننده نمایش داده می‌شود' })}
        </div>
        <div class="field">
          <span class="field__label">آیکون دسته</span>
          <input type="hidden" name="icon" value="${escapeHtml(draft.icon || 'category')}" id="catIconValue">
          <div class="icon-picker" id="iconPicker" role="group" aria-label="انتخاب آیکون">
            ${icons.map((name) => `
              <button class="icon-picker__opt" type="button" data-icon-opt="${name}"
                aria-pressed="${name === (draft.icon || 'category')}" aria-label="${name}" title="${name}">
                ${icon(name, { size: 19 })}
              </button>`).join('')}
          </div>
        </div>
        <div class="sheet__section">
          <div class="row">
            <div class="sheet__legend">${icon('tune', { size: 18 })} مشخصات این دسته</div>
            <span class="spacer"></span>
            <button class="btn btn--tonal btn--sm" type="button" data-add-field>${icon('add', { size: 17 })} افزودن مشخصه</button>
          </div>
          <div class="cat-presets" role="group" aria-label="قالب آمادهٔ مشخصات">
            <span class="cat-presets__label">شروع با قالب آماده:</span>
            ${FIELD_PRESETS.map((preset) => `
              <button class="cat-preset" type="button" data-preset="${preset.id}">
                ${icon(preset.icon, { size: 15 })} ${escapeHtml(preset.title)}
              </button>`).join('')}
          </div>
          <div class="cat-fields" id="catFields"></div>
          <div class="form-note">
            ${icon('info', { size: 18 })}
            <span>این عنوان‌ها هنگام افزودن کالا در همین دسته، از قبل آماده‌اند؛ مدیر فقط مقدارها را پر می‌کند.
            تیک «نمایش در ردیف» باعث می‌شود مقدار آن مشخصه کنار نام کالا در لیست دیده شود.</span>
          </div>
        </div>
        <div data-delete-zone></div>
      </form>
    `,
    footer: `
      ${!isNew ? `<button class="btn btn--text btn--sm" type="button" data-delete-cat style="color:var(--danger)">${icon('delete', { size: 17 })} حذف دسته</button>` : ''}
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="categoryForm" data-save>${icon('check', { size: 17 })} ${isNew ? 'ساخت دسته' : 'ذخیره'}</button>
    `,
    onMount: (c) => {
      const form = c.el.querySelector('#categoryForm');
      const host = c.el.querySelector('#catFields');
      const picker = c.el.querySelector('#iconPicker');
      const iconValue = c.el.querySelector('#catIconValue');
      const saveBtn = c.el.querySelector('[data-save]');

      // The picker is a short scrolling window; bring the pressed icon into
      // view and then snap to a whole row, so the window never opens (or ends
      // up) on a half-cut icon at its top or bottom edge.
      const revealIcon = (btn) => {
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const styles = getComputedStyle(picker);
        const gap = parseFloat(styles.rowGap) || 0;
        const rowHeight = parseFloat(String(styles.gridTemplateRows).split(' ')[0]) || 0;
        const step = rowHeight + gap;
        if (!step) return;
        picker.scrollTop = Math.round(picker.scrollTop / step) * step;
        const win = picker.getBoundingClientRect();
        const box = btn.getBoundingClientRect();
        if (box.top < win.top - 1) picker.scrollTop -= step;
        else if (box.bottom > win.bottom + 1) picker.scrollTop += step;
      };

      const pressedIcon = picker.querySelector('[aria-pressed="true"]');
      if (pressedIcon) revealIcon(pressedIcon);

      (draft.fields || []).forEach((f) => host.append(catFieldRow(f)));
      if (!(draft.fields || []).length) {
        host.append(catFieldRow(defaultField({ label: '', key: uid('f'), showInRow: true })));
      }

      picker.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-icon-opt]');
        if (!btn) return;
        picker.querySelectorAll('[data-icon-opt]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        btn.setAttribute('aria-pressed', 'true');
        iconValue.value = btn.dataset.iconOpt;
        // Scrolling to the pressed option keeps it whole instead of leaving a
        // half-cut icon at the edge of the 4-row window.
        revealIcon(btn);
      });

      host.addEventListener('click', (event) => {
        const row = event.target.closest('[data-field-row]');
        if (!row) return;
        if (event.target.closest('[data-remove-field]')) { row.remove(); return; }
        const move = event.target.closest('[data-move]');
        if (!move) return;
        if (move.dataset.move === 'up' && row.previousElementSibling) {
          row.parentElement.insertBefore(row, row.previousElementSibling);
        } else if (move.dataset.move === 'down' && row.nextElementSibling) {
          row.parentElement.insertBefore(row.nextElementSibling, row);
        }
        row.querySelector('[data-field-label]')?.focus();
      });

      c.el.querySelectorAll('[data-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const rows = [...host.querySelectorAll('[data-field-row]')];
          const taken = new Set(rows
            .map((row) => row.querySelector('[data-field-label]').value.trim().toLowerCase())
            .filter(Boolean));
          const emptyRow = rows.find((row) => !row.querySelector('[data-field-label]').value.trim());
          let added = 0;
          for (const field of presetFields(btn.dataset.preset)) {
            if (taken.has(field.label.toLowerCase())) continue;
            const row = catFieldRow(field);
            if (emptyRow && !added) {
              emptyRow.replaceWith(row);
            } else {
              host.append(row);
            }
            added += 1;
            if (rows.length + added >= 12) break;
          }
          if (!added) {
            toast('همهٔ مشخصه‌های این قالب از قبل هست.', { type: 'info' });
            return;
          }
          toast(`${formatNum(added, currentNumerals())} مشخصه از قالب «${btn.textContent.trim()}» اضافه شد.`, { type: 'ok' });
        });
      });

      c.el.querySelector('[data-add-field]')?.addEventListener('click', () => {
        if (host.querySelectorAll('[data-field-row]').length >= 12) {
          toast('حداکثر ۱۲ مشخصه برای هر دسته مجاز است.', { type: 'warn' });
          return;
        }
        const row = catFieldRow(defaultField({ label: '', key: uid('f'), showInRow: true }));
        host.append(row);
        row.querySelector('[data-field-label]')?.focus();
      });

      form.addEventListener('submit', (event) => {
        event.preventDefault();
        hideError(c);
        const titleInput = form.elements.namedItem('title');
        const title = fieldValue(form, 'title');
        let valid = true;
        if (!title) { fieldError(titleInput, 'نام دسته را وارد کنید.'); valid = false; }
        const rows = [...host.querySelectorAll('[data-field-row]')];
        const fields = [];
        for (const row of rows) {
          const labelInput = row.querySelector('[data-field-label]');
          const label = labelInput.value.trim();
          const unit = row.querySelector('[data-field-unit]').value.trim();
          const showInRow = row.querySelector('[data-field-show]').checked;
          if (!label) {
            if (unit) {
              row.style.borderColor = 'var(--danger)';
              labelInput.focus();
              valid = false;
              break;
            }
            row.style.borderColor = '';
            continue;
          }
          row.style.borderColor = '';
          fields.push({ key: row.dataset.key, label, unit, type: 'text', showInRow });
        }
        if (!valid) {
          showError(c, 'برای هر مشخصه یک عنوان بنویسید یا ردیف خالی را حذف کنید.');
          return;
        }
        const patch = {
          title,
          description: fieldValue(form, 'description'),
          icon: iconValue.value || 'category',
          fields
        };
        setButtonBusy(saveBtn, true, 'ذخیره…');
        try {
          mutate((d) => {
            if (isNew) {
              d.categories.push({ ...patch, id: uid('cat') });
            } else {
              const target = d.categories.find((x) => x.id === draft.id);
              if (target) Object.assign(target, patch);
            }
          }, 'data');
          c.close();
          toast(isNew ? 'دسته ساخته شد.' : 'دسته ذخیره شد.', { type: 'ok' });
        } catch (err) {
          setButtonBusy(saveBtn, false);
          showError(c, err.message || 'ذخیره ناموفق بود.');
        }
      });

      c.el.querySelector('[data-delete-cat]')?.addEventListener('click', async () => {
        c.close();
        await deleteCategory(draft.id);
      });
    }
  });
  return sheet;
}

async function deleteCategory(id) {
  const category = state.data?.categories.find((c) => c.id === id);
  if (!category) return;
  const devices = state.data.devices.filter((d) => d.categoryId === id);
  const others = state.data.categories.filter((c) => c.id !== id);
  if (!devices.length) {
    const ok = await confirmDialog({
      title: 'حذف دسته',
      message: `دسته «${category.title}» حذف شود؟ هیچ دستگاهی در آن نیست.`,
      confirmText: 'حذف',
      danger: true
    });
    if (!ok) return;
    mutate((d) => { d.categories = d.categories.filter((c) => c.id !== id); }, 'data');
    toast('دسته حذف شد.', { type: 'ok' });
    return;
  }
  const options = [
    ...others.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.title)}</option>`),
    '<option value="">بدون دسته</option>'
  ].join('');
  const sheet = openSheet({
    title: 'حذف دسته',
    subtitle: `${devices.length} دستگاه در «${category.title}»`,
    size: 'narrow',
    body: `
      <form id="deleteCatForm" class="stack" style="gap:14px">
        <p class="t-sm" style="color:var(--text-2);line-height:1.9">این دسته حذف می‌شود، اما دستگاه‌های آن حذف نمی‌شوند. انتخاب کنید به کدام دسته منتقل شوند:</p>
        <label class="field">
          <span class="field__label">دسته مقصد</span>
          <select class="select" name="target">${options}</select>
        </label>
      </form>
    `,
    footer: `
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--danger btn--sm" type="button" data-confirm>${icon('delete', { size: 17 })} حذف و انتقال</button>
    `
  });
  sheet.el.querySelector('[data-confirm]')?.addEventListener('click', () => {
    const target = sheet.el.querySelector('select[name="target"]').value;
    mutate((d) => {
      d.devices.forEach((device) => {
        if (device.categoryId === id) {
          device.categoryId = target;
          device.updatedAt = new Date().toISOString();
        }
      });
      d.categories = d.categories.filter((c) => c.id !== id);
    }, 'data');
    sheet.close();
    toast('دسته حذف شد و دستگاه‌ها منتقل شدند.', { type: 'ok' });
  });
}

/* ── Settings ───────────────────────────────────────────────────────────── */

function openSettings(tab = 'store') {
  if (!isAdmin()) { openLogin(); return; }
  const { store, settings } = state.data;
  const sheet = openSheet({
    title: 'تنظیمات فروشگاه',
    subtitle: 'این اطلاعات بلافاصله در سایت استفاده می‌شوند',
    size: 'wide',
    body: `
      <form id="settingsForm" class="sheet__section" novalidate>
        ${errorNote('')}
        <div class="sheet__section">
          <div class="sheet__legend">${icon('storefront', { size: 18 })} هویت فروشگاه</div>
          <div class="grid-2">
            ${fieldHtml({ label: 'نام فروشگاه', name: 'name', value: store.name, required: true, maxlength: 60 })}
            ${fieldHtml({ label: 'شعار کوتاه', name: 'tagline', value: store.tagline, maxlength: 100, hint: 'زیر نام فروشگاه در صفحه اول' })}
          </div>
          ${fieldHtml({ label: 'توضیح فروشگاه', name: 'description', value: store.description, rows: 2, maxlength: 300 })}
          <div class="grid-2">
            ${fieldHtml({ label: 'تلفن', name: 'phone', value: store.phone, ltr: true, inputmode: 'tel', placeholder: '۰۹۱۲۱۲۳۴۵۶۷' })}
            ${fieldHtml({ label: 'واتساپ', name: 'whatsapp', value: store.whatsapp, ltr: true, inputmode: 'tel', hint: 'با کد کشور، مثلاً 989121234567' })}
          </div>
          <div class="grid-2">
            ${fieldHtml({ label: 'اینستاگرام', name: 'instagram', value: store.instagram, ltr: true, placeholder: 'shop_name', hint: 'بدون @ یا آدرس کامل' })}
            ${fieldHtml({ label: 'ساعات کاری', name: 'hours', value: store.hours, maxlength: 100 })}
          </div>
          ${fieldHtml({ label: 'آدرس', name: 'address', value: store.address, maxlength: 160 })}
        </div>

        <div class="sheet__section">
          <div class="sheet__legend">${icon('palette', { size: 18 })} نمایش لیست</div>
          <div class="grid-3">
            ${selectHtml({ label: 'پوسته پیش‌فرض', name: 'theme', value: settings.theme, options: [
              { value: 'auto', label: 'خودکار (سیستم)' },
              { value: 'light', label: 'روشن' },
              { value: 'dark', label: 'تاریک' }
            ] })}
            ${fieldHtml({ label: 'واحد پول', name: 'currency', value: settings.currency, maxlength: 20 })}
            ${selectHtml({ label: 'اعداد', name: 'numerals', value: settings.numerals, options: [
              { value: 'fa', label: 'فارسی (۱۲۳)' },
              { value: 'en', label: 'لاتین (123)' }
            ] })}
          </div>
          <div class="grid-2">
            ${fieldHtml({ label: 'آستانه «کمیاب»', name: 'lowStockThreshold', type: 'number', value: String(settings.lowStockThreshold), min: 0, max: 99, ltr: true, hint: 'اگر موجودی از این عدد کمتر یا مساوی بود، «کمیاب» نمایش داده شود.' })}
            ${fieldHtml({ label: 'نام نمایشی مدیر', name: 'adminName', value: settings.adminName, maxlength: 60, hint: 'در «آخرین به‌روزرسانی» دیده می‌شود.' })}
          </div>
          <div class="grid-2">
            ${switchHtml({ label: 'نمایش قیمت‌ها', name: 'showPrices', checked: settings.showPrices, hint: 'در صورت خاموش بودن، «استعلام قیمت» نمایش داده می‌شود.' })}
            ${switchHtml({ label: 'نمایش تعداد دقیق موجودی', name: 'showExactStock', checked: settings.showExactStock, hint: 'در صورت خاموش بودن فقط «موجود / ناموجود» دیده می‌شود.' })}
          </div>
        </div>

        <div class="sheet__section">
          <div class="sheet__legend">${icon('security', { size: 18 })} امنیت و اتصال</div>
          <div class="form-note">
            ${icon('key', { size: 18 })}
            <span>مخزن: <span dir="ltr" style="font-family:monospace">${escapeHtml(repoLabel(state.repo))}</span><br>
            ${state.vault ? 'توکن شما رمزگذاری‌شده در فایل vault.json ذخیره شده است.' : 'این نشست با توکن موقت باز شده؛ تغییر رمز در دسترس نیست.'}</span>
          </div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn btn--outlined btn--sm" type="button" data-inline-action="security">${icon('key', { size: 17 })} تغییر رمز / توکن</button>
            <button class="btn btn--text btn--sm" type="button" data-inline-action="logout">${icon('lock', { size: 17 })} قفل کردن</button>
          </div>
        </div>

        <div class="sheet__section">
          <div class="sheet__legend">${icon('download', { size: 18 })} نسخه پشتیبان</div>
          <p class="t-xs" style="color:var(--text-3);line-height:1.9">فایل JSON دوره‌ای از لیست بگیرید؛ برای بازیابی یا انتقال به مخزن دیگر لازم است.</p>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn btn--outlined btn--sm" type="button" data-inline-action="export-backup">${icon('download', { size: 17 })} دریافت نسخه پشتیبان</button>
            <button class="btn btn--text btn--sm" type="button" data-inline-action="export-csv">${icon('table_rows', { size: 17 })} خروجی CSV (اکسل)</button>
            <button class="btn btn--text btn--sm" type="button" data-inline-action="import-backup">${icon('cloud_upload', { size: 17 })} بازیابی از فایل</button>
            ${state.dirty ? `<button class="btn btn--text btn--sm" type="button" data-inline-action="discard">${icon('replay', { size: 17 })} بازگشت به نسخه منتشرشده</button>` : ''}
          </div>
        </div>

        <div class="sheet__section danger-zone">
          <div class="sheet__legend">${icon('warning', { size: 18 })} منطقه خطر</div>
          <p class="t-xs" style="color:var(--text-3);line-height:1.9">
            همه دستگاه‌ها و دسته‌بندی‌ها یک‌جا پاک می‌شوند. اطلاعات فروشگاه، تنظیمات و رمز دست‌نخورده می‌مانند.
            قبل از اجرا می‌توانید نسخه پشتیبان بگیرید.
          </p>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn btn--danger btn--sm" type="button" data-inline-action="reset">
              ${icon('delete_forever', { size: 17 })} بازنشانی همه داده‌های لیست
            </button>
          </div>
        </div>
      </form>
    `,
    footer: `
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="settingsForm" data-save>${icon('check', { size: 17 })} ذخیره تنظیمات</button>
    `,
    onMount: (c) => {
      const form = c.el.querySelector('#settingsForm');
      const saveBtn = c.el.querySelector('[data-save]');
      c.el.querySelectorAll('[data-inline-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const kind = btn.dataset.inlineAction;
          c.close();
          if (kind === 'security') openSecurity();
          else if (kind === 'logout') doLogout();
          else if (kind === 'discard') discardChanges();
          else if (kind === 'export-backup') exportBackup();
          else if (kind === 'export-csv') exportCsv();
          else if (kind === 'import-backup') importBackup();
          else if (kind === 'reset') openResetSheet();
        });
      });
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        hideError(c);
        const name = fieldValue(form, 'name');
        if (!name) {
          fieldError(form.elements.namedItem('name'), 'نام فروشگاه را وارد کنید.');
          showError(c, 'نام فروشگاه نمی‌تواند خالی باشد.');
          return;
        }
        const lowRaw = parseNumber(fieldValue(form, 'lowStockThreshold'));
        const low = Number.isFinite(lowRaw) ? Math.min(99, Math.max(0, Math.round(lowRaw))) : 2;
        setButtonBusy(saveBtn, true, 'ذخیره…');
        try {
          mutate((d) => {
            Object.assign(d.store, {
              name,
              tagline: fieldValue(form, 'tagline'),
              description: fieldValue(form, 'description'),
              phone: fieldValue(form, 'phone'),
              whatsapp: fieldValue(form, 'whatsapp'),
              instagram: fieldValue(form, 'instagram'),
              address: fieldValue(form, 'address'),
              hours: fieldValue(form, 'hours')
            });
            Object.assign(d.settings, {
              theme: fieldValue(form, 'theme'),
              currency: fieldValue(form, 'currency') || 'تومان',
              numerals: fieldValue(form, 'numerals') === 'en' ? 'en' : 'fa',
              lowStockThreshold: low,
              adminName: fieldValue(form, 'adminName') || 'مدیر فروشگاه',
              showPrices: fieldChecked(form, 'showPrices'),
              showExactStock: fieldChecked(form, 'showExactStock')
            });
          }, 'settings');
          c.close();
          toast('تنظیمات ذخیره شد؛ برای اعمال روی سایت منتشر کنید.', { type: 'ok' });
        } catch (err) {
          setButtonBusy(saveBtn, false);
          showError(c, err.message || 'ذخیره ناموفق بود.');
        }
      });
    }
  });
  return sheet;
}

/* ── Security (password / token rotation) ───────────────────────────────── */

function openSecurity() {
  if (!isAdmin()) { openLogin(); return; }
  if (!state.vault || !state.api) {
    openSheet({
      title: 'رمز و توکن',
      size: 'narrow',
      body: `
        <div class="form-note">
          ${icon('info', { size: 18 })}
          <span>این نشست با «توکن موقت» باز شده است. می‌توانید همین‌جا با توکن دارای دسترسی نوشتن، رمز تازه بسازید.</span>
        </div>
        <p class="t-xs" style="margin-top:12px;color:var(--text-3);line-height:1.9">بعد از ذخیرهٔ فایل امنیتی، از این پس با رمز تازه وارد شوید.</p>
      `,
      footer: `<span class="spacer"></span>
        <button class="btn btn--text btn--sm btn--danger" type="button" data-reset-credential>${icon('refresh', { size: 17 })} حذف فایل امنیتی</button>
        <button class="btn btn--filled btn--sm" type="button" data-recover>${icon('shield', { size: 17 })} ساخت رمز جدید</button>`
    });
    document.querySelector('dialog.sheet[open] [data-recover]')?.addEventListener('click', () => {
      document.querySelectorAll('dialog.sheet[open]').forEach((d) => { try { d.close(); } catch { /* ignore */ } });
      openRecoverySheet();
    });
    document.querySelector('dialog.sheet[open] [data-reset-credential]')?.addEventListener('click', () => {
      document.querySelectorAll('dialog.sheet[open]').forEach((d) => { try { d.close(); } catch { /* ignore */ } });
      openCredentialReset();
    });
    return;
  }
  const sheet = openSheet({
    title: 'رمز و توکن',
    subtitle: 'ریست رمز با رمز فعلی، یا جایگزینی توکن گیت‌هاب',
    size: 'narrow',
    body: `
      <form id="securityForm" class="stack" style="gap:14px" novalidate>
        ${errorNote('')}
        <div class="form-note">
          ${icon('security', { size: 18 })}
          <span>برای عوض کردن رمز، <b>رمز فعلی</b> را هم می‌پرسیم تا فقط خودتان بتوانید این کار را بکنید.
          توکن دست‌نخورده می‌ماند و فایل رمزگذاری‌شده در <span dir="ltr">data/vault.json</span> بازنویسی می‌شود.</span>
        </div>
        <div class="field">
          <span class="field__label">رمز فعلی<span class="req">*</span></span>
          <div class="password-wrap">
            <input class="input" type="password" name="currentPassword" id="currentPassword" autocomplete="current-password" placeholder="همان رمزی که با آن وارد شدید">
            <button class="icon-btn" type="button" data-toggle-current aria-label="نمایش رمز فعلی">${icon('visibility', { size: 19 })}</button>
          </div>
          <span class="field__hint">فقط برای تأیید هویت؛ نه ذخیره می‌شود و نه جایی فرستاده می‌شود.</span>
          <span class="field__error"></span>
        </div>
        <div class="sheet__section">
          <div class="sheet__legend">${icon('lock', { size: 18 })} ریست رمز عبور</div>
        <div class="field">
          <span class="field__label">رمز عبور جدید<span class="req">*</span></span>
          <div class="password-wrap">
            <input class="input" type="password" name="password" id="newPassword" autocomplete="new-password" placeholder="حداقل ۱۰ کاراکتر">
            <button class="icon-btn" type="button" data-toggle-password aria-label="نمایش رمز">${icon('visibility', { size: 19 })}</button>
          </div>
          <div class="pw-meter" data-pw-meter data-score="0" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
          <div class="pw-estimate" data-pw-estimate data-level="weak" role="status" hidden></div>
          <span class="field__hint">پیشنهاد: چهار کلمهٔ بی‌ربط با خط تیره؛ مثل «کتاب-پرنده-آبی-ماه».</span>
          <span class="field__error"></span>
        </div>
        ${fieldHtml({ label: 'تکرار رمز جدید', name: 'password2', type: 'password', autocomplete: 'new-password', required: true })}
        </div>
        ${fieldHtml({ label: 'یادآور رمز (اختیاری)', name: 'hint', value: state.vault.hint || '', maxlength: 80, hint: 'مثلاً «شماره پلاک + اسم فروشگاه» — خود رمز را ننویسید.' })}
        <div class="sheet__section">
          <div class="sheet__legend">${icon('key', { size: 18 })} توکن گیت‌هاب</div>
          ${fieldHtml({ label: 'توکن جدید (اختیاری)', name: 'token', ltr: true, autocomplete: 'off', placeholder: 'برای تغییر، توکن تازه را اینجا بگذارید', hint: 'اگر خالی بماند، توکن فعلی دوباره رمزگذاری می‌شود.' })}
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn btn--outlined btn--sm" type="button" data-download-vault>${icon('download', { size: 17 })} دریافت فایل پشتیبان امنیتی</button>
        </div>
        <div class="sheet__section danger-zone" style="margin-top:4px">
          <div class="sheet__legend">${icon('refresh', { size: 18 })} ریست کلی رمزها</div>
          <p class="danger-zone__desc">
            فایل امنیتی (رمز و توکنِ رمزگذاری‌شده) از مخزن حذف می‌شود. بعد از آن ورود با رمز ممکن نیست
            تا با یک <b>توکن تازه + رمز تازه</b> در پنجرهٔ بازیابی همین سایت، فایل جدید بسازید.
            لیست کالاها، دسته‌ها و تنظیمات فروشگاه پاک نمی‌شود.
            <br>
            اگر فقط می‌خواهید رمز را عوض کنید و توکن بماند، از بخش <b>ریست رمز عبور</b> بالا استفاده کنید.
          </p>
          <button class="btn btn--sm btn--danger" type="button" data-reset-credential>
            ${icon('refresh', { size: 17 })} ریست کلی رمز و توکن
          </button>
        </div>
      </form>
    `,
    footer: `
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="securityForm" data-save>${icon('shield', { size: 17 })} ذخیره امن</button>
    `,
    onMount: (c) => {
      const form = c.el.querySelector('#securityForm');
      const pw = form.elements.namedItem('password');
      const currentPw = form.elements.namedItem('currentPassword');
      const meter = c.el.querySelector('[data-pw-meter]');
      const saveBtn = c.el.querySelector('[data-save]');
      const estimate = c.el.querySelector('[data-pw-estimate]');
      c.el.querySelector('[data-toggle-current]')?.addEventListener('click', (event) => {
        const show = currentPw.type === 'password';
        currentPw.type = show ? 'text' : 'password';
        event.currentTarget.innerHTML = icon(show ? 'visibility_off' : 'visibility', { size: 19 });
        currentPw.focus();
      });
      const renderEstimate = () => {
        const value = pw.value;
        meter.dataset.score = String(passwordScore(value));
        if (!estimate) return;
        if (!value) { estimate.hidden = true; estimate.textContent = ''; return; }
        const seconds = estimateCrackSeconds(value);
        estimate.hidden = false;
        estimate.dataset.level = seconds < WEAK_SECONDS ? 'weak' : seconds < YEAR_SECONDS ? 'ok' : 'strong';
        estimate.textContent = seconds < WEAK_SECONDS
          ? `در برابر حملهٔ آفلاین ${formatCrackTime(seconds)} دوام می‌آورد — کافی نیست.`
          : `تخمین در برابر حملهٔ آفلاین (${formatCrackTime(seconds)}) با فرض واژه‌نامه و یک کارت گرافیک.`;
      };
      pw.addEventListener('input', renderEstimate);
      c.el.querySelector('[data-toggle-password]')?.addEventListener('click', (event) => {
        const show = pw.type === 'password';
        pw.type = show ? 'text' : 'password';
        event.currentTarget.innerHTML = icon(show ? 'visibility_off' : 'visibility', { size: 19 });
        pw.focus();
      });
      c.el.querySelector('[data-reset-credential]')?.addEventListener('click', () => {
        c.close();
        openCredentialReset();
      });
      c.el.querySelector('[data-download-vault]')?.addEventListener('click', () => {
        if (!state.vault) return;
        download('vault.json', `${JSON.stringify(state.vault, null, 2)}\n`);
        toast('فایل امنیتی دانلود شد؛ آن را در جای مطمئن نگه دارید.', { type: 'ok' });
      });
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        hideError(c);
        const current = fieldValue(form, 'currentPassword');
        const password = pw.value;
        const password2 = fieldValue(form, 'password2');
        const hint = fieldValue(form, 'hint');
        const newToken = fieldValue(form, 'token');
        if (!current) {
          fieldError(currentPw, 'برای تأیید، رمز فعلی را وارد کنید.');
          currentPw.focus();
          return;
        }
        if (!password && !newToken) {
          fieldError(pw, 'رمز جدید را وارد کنید (یا برای تغییر فقط توکن، توکن تازه را بگذارید).');
          pw.focus();
          return;
        }
        if (password) {
          if (password.length < 10) {
            fieldError(pw, 'رمز جدید باید حداقل ۱۰ کاراکتر باشد.');
            pw.focus();
            return;
          }
          if (password !== password2) {
            fieldError(form.elements.namedItem('password2'), 'تکرار رمز مطابقت ندارد.');
            return;
          }
          if (passwordScore(password) < 2) {
            showError(c, 'رمز ضعیف است؛ از حروف و عدد یا یک عبارت بلندتر استفاده کنید.');
            return;
          }
          if (estimateCrackSeconds(password) < WEAK_SECONDS) {
            fieldError(pw, `این رمز در برابر حملهٔ آفلاین فقط ${formatCrackTime(estimateCrackSeconds(password))} دوام می‌آورد؛ چهار کلمهٔ بی‌ربط بگذارید.`);
            pw.focus();
            return;
          }
        }
        if (newToken && !looksLikeToken(newToken)) {
          showError(c, 'مقدار توکن جدید معتبر به نظر نمی‌رسد.');
          return;
        }
        setButtonBusy(saveBtn, true, 'ذخیره امن…');
        try {
          // The vault is already open in this tab, but re-deriving the key from
          // the typed password proves that the person at the keyboard owns it.
          let opened;
          try {
            opened = await openVault(state.vault, current);
          } catch (err) {
            setButtonBusy(saveBtn, false);
            if (err?.code === 'bad-password' || err?.code === 'crypto') {
              fieldError(currentPw, 'رمز فعلی نادرست است.');
              currentPw.select();
              return;
            }
            throw err;
          }
          let token = opened.token || state.api.token;
          if (newToken) {
            const probe = createGitHub({ token: newToken, ...state.repo });
            const info = await probe.getRepo();
            if (info.canPush === false) throw new ApiError('توکن جدید دسترسی نوشتن ندارد.');
            token = newToken;
          }
          // Empty password + new token = keep the current password, rotate only
          // the token. Otherwise the typed password becomes the new one.
          const sealed = await sealVault({
            password: password || current,
            token,
            login: state.user?.login || '',
            repo: state.repo,
            hint
          });
          const content = `${JSON.stringify(sealed, null, 2)}\n`;
          const existing = await state.api.getFile('data/vault.json');
          const res = await state.api.putFile({
            path: 'data/vault.json',
            content,
            message: `به‌روزرسانی رمز مدیریت — ${formatJalaliStamp()}`,
            sha: existing?.sha || null
          });
          state.vault = sealed;
          if (newToken) {
            state.api = createGitHub({ token, ...state.repo });
          }
          resetGate();
          c.close();
          const what = password && newToken
            ? 'رمز و توکن با موفقیت به‌روزرسانی شد.'
            : password
              ? 'رمز با موفقیت تغییر کرد؛ از این به بعد با رمز جدید وارد شوید.'
              : 'توکن با موفقیت جایگزین شد؛ رمز فعلی دست‌نخورده ماند.';
          toast(what, { type: 'ok' });
          if (res?.commitUrl) {
            console.info('[vault] updated:', res.commitUrl);
          }
        } catch (err) {
          setButtonBusy(saveBtn, false);
          showError(c, err?.message || 'ذخیره امن ناموفق بود.');
        }
      });
    }
  });
  return sheet;
}

/* ── Credential reset: delete the vault, start over with a fresh token ───── */

/**
 * Removes data/vault.json from the repository. Afterwards the site has no
 * password and no token at all, so the owner must fetch a new GitHub token and
 * create a new vault with a write-enabled token in the recovery dialog. The inventory
 * file is untouched. Works from a temporary-token session too, which is the
 * way out when the password is forgotten.
 */
function openCredentialReset() {
  if (!isAdmin()) { openLogin(); return; }
  if (isDemo() || !state.api) {
    alertDialog({
      title: 'در پیش‌نمایش ممکن نیست',
      message: 'حالت پیش‌نمایش توکنی ندارد، پس نمی‌تواند فایل امنیتی را از مخزن حذف کند.',
      iconName: 'info'
    });
    return;
  }
  const hasVault = !!state.vault;
  const sheet = openSheet({
    title: 'ریست کلی رمز و توکن',
    subtitle: 'بعد از این کار باید توکن تازه و رمز تازه بسازید',
    size: 'narrow',
    body: `
      <form id="credentialResetForm" class="stack" style="gap:16px" novalidate>
        ${errorNote('')}
        <div class="danger-card">
          ${icon('warning', { size: 22 })}
          <div>
            <b>بعد از این کار، ورود با رمز ممکن نیست</b>
            <p>فایل <span dir="ltr">data/vault.json</span> حذف می‌شود؛ یعنی هیچ رمز و هیچ توکنی روی سایت نمی‌ماند.
            برای برگشتن باید با توکن تازه، در همین سایت یک رمز تازه بسازید.</p>
          </div>
        </div>
        <div class="reset-summary">
          <div class="reset-summary__row is-removed">
            ${icon('delete', { size: 18 })}
            <span>حذف می‌شود: فایل امنیتی، یعنی توکنِ رمزگذاری‌شده و رمزِ مربوط به آن</span>
          </div>
          <div class="reset-summary__row">
            ${icon('check', { size: 18 })}
            <span>می‌ماند: لیست کالاها، دسته‌بندی‌ها، تنظیمات فروشگاه و تاریخچه</span>
          </div>
        </div>
        <div class="form-note">
          ${icon('info', { size: 18 })}
          <span>این دکمه توکن را در گیت‌هاب باطل نمی‌کند. بعد از بازنشانی، توکن قدیمی را در
          <a href="https://github.com/settings/tokens" target="_blank" rel="noopener" dir="ltr">github.com/settings/tokens</a>
          حذف (Revoke) کنید و یک توکن تازه بگیرید.</span>
        </div>
        ${state.dirty ? `<div class="form-note form-note--danger">
          ${icon('warning', { size: 18 })}
          <span>تغییرات منتشرنشدهٔ لیست دارید؛ با بازنشانی از بین می‌رود. اول «انتشار» بزنید یا نسخه پشتیبان بگیرید.</span>
        </div>` : ''}
        ${hasVault ? `<label class="check">
          <input type="checkbox" name="backup" checked>
          <span>قبل از حذف، نسخهٔ پشتیبان فایل امنیتی را دانلود کن</span>
        </label>` : ''}
        <label class="field">
          <span class="field__label">برای تأیید، عبارت <b>${escapeHtml(CREDENTIAL_RESET_PHRASE)}</b> را بنویسید<span class="req">*</span></span>
          <input class="input" name="phrase" autocomplete="off" placeholder="${escapeHtml(CREDENTIAL_RESET_PHRASE)}" required>
          <span class="field__hint">این عبارت جلوی بازنشانی اتفاقی را می‌گیرد.</span>
          <span class="field__error"></span>
        </label>
      </form>
    `,
    footer: `
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm btn--danger" type="submit" form="credentialResetForm" data-submit>
        ${icon('refresh', { size: 17 })} حذف رمز و توکن
      </button>
    `,
    onMount: (c) => {
      const form = c.el.querySelector('#credentialResetForm');
      const submit = c.el.querySelector('[data-submit]');
      const phrase = form.elements.namedItem('phrase');
      phrase.focus();
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        hideError(c);
        const typed = String(phrase.value || '').replace(/\s+/g, ' ').trim();
        if (typed !== CREDENTIAL_RESET_PHRASE) {
          fieldError(phrase, `برای تأیید، دقیقاً «${CREDENTIAL_RESET_PHRASE}» را بنویسید.`);
          phrase.select();
          return;
        }
        const wantsBackup = hasVault && form.elements.namedItem('backup')?.checked;
        if (wantsBackup && state.vault) {
          download('vault-backup.json', `${JSON.stringify(state.vault, null, 2)}\n`);
        }
        setButtonBusy(submit, true, 'در حال حذف…');
        c.setBusy(true);
        try {
          const file = await state.api.getFile('data/vault.json');
          const res = file?.sha
            ? await state.api.deleteFile({
              path: 'data/vault.json',
              sha: file.sha,
              message: `بازنشانی رمز و توکن (حذف فایل امنیتی) — ${formatJalaliStamp()}`
            })
            : { missing: true, commitUrl: null };
          resetGate();
          endAdminSession();
          document.querySelectorAll('dialog.sheet[open]').forEach((d) => { try { d.close(); } catch { /* ignore */ } });
          openCredentialResetDone({ commitUrl: res?.commitUrl || null, already: !!res?.missing });
        } catch (err) {
          setButtonBusy(submit, false);
          c.setBusy(false);
          showError(c, err?.message || 'حذف فایل امنیتی ناموفق بود.');
        }
      });
    }
  });
  return sheet;
}

function openCredentialResetDone({ commitUrl = null, already = false } = {}) {
  openSheet({
    title: 'رمز و توکن پاک شد',
    size: 'narrow',
    body: `
      <div class="stack" style="gap:16px">
        <div class="login-hero">
          <span class="login-hero__icon">${icon('lock_open', { size: 24 })}</span>
          <div>
            <div class="login-hero__title">${already ? 'فایل امنیتی از قبل وجود نداشت' : 'از این لحظه هیچ رمزی روی سایت نیست'}</div>
            <div class="login-hero__sub">
              لیست کالاها، دسته‌ها و تنظیمات دست‌نخورده ماند. برای ورود مدیر باید یک توکن تازه و یک رمز تازه بسازید.
            </div>
          </div>
        </div>
        <ol class="cred-steps">
          <li>
            <span class="cred-steps__num">۱</span>
            <b>توکن قدیمی را باطل کنید.</b>
            در <a href="https://github.com/settings/tokens" target="_blank" rel="noopener" dir="ltr">github.com/settings/tokens</a>
            توکن قبلی را Revoke کنید و یک توکن تازه بسازید (Contents: Read and write).
          </li>
          <li>
            <span class="cred-steps__num">۲</span>
            <b>از همین سایت رمز تازه بسازید:</b> دکمهٔ «تنظیم رمز با توکن جدید» را بزنید.
          </li>
          <li>
            <span class="cred-steps__num">۳</span>
            توکن و رمز قوی را وارد و ذخیره کنید. فقط فایل امنیتی رمزگذاری‌شده در مخزن نوشته می‌شود.
          </li>
          <li><span class="cred-steps__num">۴</span>به سایت برگردید و با رمز تازه وارد شوید.</li>
        </ol>
        <div class="form-note">
          ${icon('info', { size: 18 })}
          <span>برای تعویض توکن منقضی‌شده لازم نیست فایل امنیتی را پاک کنید؛ پنجرهٔ بازیابی آن را مستقیم جایگزین می‌کند.</span>
        </div>
      </div>
    `,
    footer: `
      <span class="spacer"></span>
      ${commitUrl ? `<a class="btn btn--text btn--sm" href="${escapeHtml(commitUrl)}" target="_blank" rel="noopener">${icon('open_in_new', { size: 17 })} کامیت حذف</a>` : ''}
      <a class="btn btn--text btn--sm" href="help/#security">${icon('help', { size: 17 })} راهنما</a>
      <button class="btn btn--filled btn--sm" type="button" data-recover>تنظیم رمز با توکن جدید</button>
    `,
    onMount: (c) => {
      c.el.querySelector('[data-recover]')?.addEventListener('click', () => { c.close(); openRecoverySheet(); });
    }
  });
}

/* ── Management panel ───────────────────────────────────────────────────── */

let manageModule = null;
let managePromise = null;

/**
 * Opens the full-screen admin panel. manage.js is loaded on demand so the
 * editor bundle stays small until an admin actually needs it.
 */
async function openManage() {
  if (!isAdmin()) { openLogin(); return null; }
  if (!manageModule) {
    managePromise = managePromise || import('./manage.js')
      .then((mod) => { manageModule = mod; return mod; })
      .catch((err) => { managePromise = null; throw err; });
    await managePromise;
  }
  return manageModule.openManagePanel({
    edit: (id) => openDeviceEditor({ id }),
    add: (categoryId) => openDeviceEditor({ categoryId }),
    addCategory: () => openCategoryEditor({}),
    settings: () => openSettings(),
    security: () => openSecurity(),
    backup: () => exportBackup(),
    history: () => document.dispatchEvent(new CustomEvent('ol:history')),
    help: () => openHelp(),
    discard: () => discardChanges(),
    reset: () => openResetSheet(),
    logout: () => doLogout(),
    apply: (message) => publishPending(message)
  });
}

/**
 * Commits the staged document — the "confirm" step of the panel. Returns true
 * when the commit succeeded so the panel can reset its confirmation state.
 */
/** History lines are read in Persian; Latin counters («1 دستگاه جدید») look off. */
function historySummary(text) {
  const numerals = state.data?.settings?.numerals === 'en' ? 'en' : 'fa';
  return numerals === 'fa' ? toFaDigits(String(text || '')) : String(text || '');
}

async function publishPending(message = '') {
  if (isDemo()) {
    await alertDialog({
      title: 'در پیش‌نمایش ممکن نیست',
      message: 'حالت پیش‌نمایش توکن ندارد؛ برای ثبت تغییرات، با رمز مدیریت وارد شوید.',
      iconName: 'info'
    });
    return false;
  }
  if (!state.api) { await openLogin(); return false; }
  if (!state.dirty) { toast('تغییری برای اعمال نیست.', { type: 'info' }); return true; }
  const finalMessage = message || defaultCommitMessage();
  const diff = computeDiff(state.baseline, state.data);
  try {
    // Same bookkeeping as the publish sheet: without it the public
    // «آخرین به‌روزرسانی مدیر» card kept showing the previous commit.
    const next = stampMeta(deepClone(state.data), {
      by: state.data?.settings?.adminName || state.user?.name || 'مدیر فروشگاه',
      action: 'publish',
      summary: historySummary(diff?.stockOnly ? 'به‌روزرسانی موجودی' : diffHeadline(diff, finalMessage)),
      stats: {
        added: diff?.added.length || 0,
        updated: diff?.updated.length || 0,
        removed: diff?.removed.length || 0
      }
    });
    const res = await commitStore(next, finalMessage);
    // The panel already carries its own confirmation; a toast is enough
    // feedback and does not stack a third dialog on top of it.
    const short = res?.commitSha ? res.commitSha.slice(0, 7) : '';
    toast(short ? `تغییرات روی سایت اعمال شد (کامیت ${short}).` : 'تغییرات روی سایت اعمال شد.', { type: 'ok', duration: 6000 });
    return true;
  } catch (err) {
    toast(err?.message || 'انتشار ناموفق بود.', { type: 'err' });
    return false;
  }
}

function defaultCommitMessage() {
  const diff = computeDiff(state.baseline, state.data);
  const summary = diff?.stockOnly ? 'به‌روزرسانی موجودی' : 'به‌روزرسانی لیست موجودی';
  return `${summary} — ${formatJalaliStamp()}`;
}

/* ── Publish ────────────────────────────────────────────────────────────── */

/**
 * Writes the current draft to data/store.json and marks the session as clean.
 * Used by the publish sheet and by destructive actions (reset) that commit
 * immediately.
 */
async function commitStore(next, message) {
  let sha = state.sha;
  if (!sha) {
    const existing = await state.api.getFile('data/store.json');
    sha = existing?.sha || null;
  }
  const res = await state.api.putFile({
    path: 'data/store.json',
    content: serializeStore(next),
    message,
    sha
  });
  markPublished({ data: next, sha: res.sha, commit: res });
  return res;
}

/* ── Danger zone: reset the whole inventory ─────────────────────────────── */

function openResetSheet() {
  if (!isAdmin()) { openLogin(); return; }
  const data = state.data;
  const devices = data?.devices?.length || 0;
  const categories = data?.categories?.length || 0;
  const numbers = (n) => formatNum(n, currentNumerals());
  const sheet = openSheet({
    title: 'بازنشانی لیست موجودی',
    subtitle: 'همه دستگاه‌ها و دسته‌بندی‌ها حذف می‌شوند',
    size: 'narrow',
    body: `
      <form id="resetForm" class="stack" style="gap:16px" novalidate>
        ${errorNote('')}
        <div class="danger-card">
          ${icon('warning', { size: 22 })}
          <div>
            <b>این کار قابل بازگشت نیست</b>
            <p>با تأیید، ${numbers(devices)} دستگاه و ${numbers(categories)} دسته‌بندی پاک می‌شوند و تغییر
            <b>بلافاصله</b> روی سایت منتشر می‌شود. بازدیدکننده‌ها از آن لحظه لیست خالی می‌بینند.</p>
          </div>
        </div>
        <div class="reset-summary">
          <div class="reset-summary__row is-removed">
            ${icon('delete', { size: 18 })}
            <span>حذف می‌شود: دستگاه‌ها، دسته‌بندی‌ها و مشخصات آن‌ها</span>
          </div>
          <div class="reset-summary__row">
            ${icon('check', { size: 18 })}
            <span>می‌ماند: نام فروشگاه، تماس و آدرس، تنظیمات نمایش، رمز و توکن، تاریخچه</span>
          </div>
        </div>
        <label class="check">
          <input type="checkbox" name="backup" checked>
          <span>قبل از حذف، یک نسخه پشتیبان (فایل JSON) دانلود کن</span>
        </label>
        <label class="field">
          <span class="field__label">برای تأیید، عبارت <b dir="rtl">${escapeHtml(RESET_PHRASE)}</b> را بنویسید<span class="req">*</span></span>
          <input class="input" name="phrase" autocomplete="off" placeholder="${escapeHtml(RESET_PHRASE)}" required>
          <span class="field__hint">این عبارت جلوی حذف اتفاقی را می‌گیرد.</span>
          <span class="field__error"></span>
        </label>
      </form>
    `,
    footer: `
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm btn--danger" type="submit" form="resetForm" data-submit>
        ${icon('delete_forever', { size: 17 })} حذف همه و انتشار
      </button>
    `,
    onMount: (c) => {
      const form = c.el.querySelector('#resetForm');
      const submit = c.el.querySelector('[data-submit]');
      const phrase = form.elements.namedItem('phrase');
      phrase.focus();
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        hideError(c);
        const typed = String(phrase.value || '').replace(/\s+/g, ' ').trim();
        if (typed !== RESET_PHRASE) {
          fieldError(phrase, `برای تأیید، دقیقاً «${RESET_PHRASE}» را بنویسید.`);
          phrase.select();
          return;
        }
        if (form.elements.namedItem('backup').checked && state.data) exportBackup();
        setButtonBusy(submit, true, 'در حال حذف…');
        c.setBusy(true);
        try {
          const by = state.user?.name || state.data?.settings?.adminName || 'مدیر فروشگاه';
          const { data: next, removedDevices, removedCategories } = clearInventory(state.data, { by });
          let res = null;
          if (isDemo()) {
            replaceData(next, { baseline: next });
          } else {
            res = await commitStore(next, `بازنشانی لیست موجودی — ${formatJalaliStamp()}`);
          }
          c.close();
          document.querySelectorAll('dialog.sheet[open]').forEach((d) => { try { d.close(); } catch { /* ignore */ } });
          openResetSuccess({ removedDevices, removedCategories, res, demo: isDemo() });
        } catch (err) {
          setButtonBusy(submit, false);
          c.setBusy(false);
          showError(c, err?.message || 'بازنشانی ناموفق بود.');
        }
      });
    }
  });
  return sheet;
}

function openResetSuccess({ removedDevices, removedCategories, res, demo }) {
  const numbers = (n) => formatNum(n, currentNumerals());
  const url = res?.commitUrl || (state.repo ? `https://github.com/${state.repo.owner}/${state.repo.repo}/commits/${state.repo.branch}` : '');
  openSheet({
    title: 'لیست بازنشانی شد',
    size: 'narrow',
    body: `
      <div class="stack" style="gap:16px">
        <div class="login-hero">
          <span class="login-hero__icon">${icon('delete_sweep', { size: 24 })}</span>
          <div>
            <div class="login-hero__title">${numbers(removedDevices)} دستگاه و ${numbers(removedCategories)} دسته حذف شد</div>
            <div class="login-hero__sub">
              ${demo
                ? 'این تغییر فقط در پیش‌نمایش اعمال شد؛ چون توکنی وجود ندارد، چیزی روی مخزن نوشته نشد.'
                : 'فایل data/store.json بازنویسی شد. لیست عمومی تا یک دقیقه خالی می‌شود.'}
            </div>
          </div>
        </div>
        ${demo ? '' : `<div class="form-note">
          ${icon('info', { size: 18 })}
          <span>نسخه پشتیبان در پوشه دانلودهای شماست. برای بازگردانی کامل: تنظیمات → بازیابی از فایل.
          همچنین می‌توانید همان کامیت را در گیت‌هاب Revert کنید.</span>
        </div>`}
      </div>
    `,
    footer: `
      <span class="spacer"></span>
      ${url ? `<a class="btn btn--text btn--sm" href="${escapeHtml(url)}" target="_blank" rel="noopener">${icon('open_in_new', { size: 17 })} تاریخچه گیت‌هاب</a>` : ''}
      <button class="btn btn--filled btn--sm" type="button" data-close>باشه</button>
    `
  });
}

async function openPublish() {
  if (isDemo()) {
    await alertDialog({
      title: 'انتشار در پیش‌نمایش ممکن نیست',
      message: 'در حالت پیش‌نمایش توکنی وجود ندارد. برای انتشار واقعی، با توکن دارای دسترسی نوشتن یک رمز تازه بسازید.',
      iconName: 'info'
    });
    return;
  }
  if (!isAdmin() || !state.api) { openLogin(); return; }
  if (!state.dirty) {
    toast('تغییری برای انتشار وجود ندارد.', { type: 'info' });
    return;
  }
  const diff = computeDiff(state.baseline, state.data);
  const defaultMessage = `به‌روزرسانی لیست موجودی — ${formatJalaliStamp()} · ${new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}`;
  const changedDevices = [...diff.added, ...diff.updated, ...diff.removed].slice(0, 6);
  const sheet = openSheet({
    title: 'انتشار تغییرات',
    subtitle: `${repoLabel(state.repo)}`,
    body: `
      <form id="publishForm" class="stack" style="gap:16px" novalidate>
        ${errorNote('')}
        <div class="publish-summary">
          <div class="publish-stat"><b>${formatNum(diff.added.length, currentNumerals())}</b><span>دستگاه جدید</span></div>
          <div class="publish-stat"><b>${formatNum(diff.updated.length, currentNumerals())}</b><span>ویرایش دستگاه</span></div>
          <div class="publish-stat"><b>${formatNum(diff.removed.length, currentNumerals())}</b><span>حذف‌شده</span></div>
        </div>
        ${diff.total ? `<div class="diff-list">
          ${[
            ...diff.added.map((d) => ({ tag: '+', cls: '', label: d.name })),
            ...diff.updated.map((d) => ({ tag: '~', cls: 'tag--mod', label: d.name })),
            ...diff.removed.map((d) => ({ tag: '−', cls: 'tag--del', label: d.name })),
            ...diff.catAdded.map((c) => ({ tag: '+', cls: '', label: `دسته: ${c.title}` })),
            ...diff.catUpdated.map((c) => ({ tag: '~', cls: 'tag--mod', label: `دسته: ${c.title}` })),
            ...diff.catRemoved.map((c) => ({ tag: '−', cls: 'tag--del', label: `دسته: ${c.title}` }))
          ].slice(0, 7).map((item) => `
            <div class="diff-item"><span class="tag ${item.cls}">${item.tag}</span><span>${escapeHtml(item.label)}</span></div>
          `).join('')}
          ${diff.total > 7 ? `<div class="diff-item"><span class="tag">…</span><span>و ${formatNum(diff.total - 7, currentNumerals())} تغییر دیگر</span></div>` : ''}
        </div>` : '<div class="form-note">' + icon('info', { size: 18 }) + '<span>تغییری در دستگاه‌ها نیست؛ فقط اطلاعات فروشگاه یا تنظیمات به‌روزرسانی می‌شود.</span></div>'}
        <label class="field">
          <span class="field__label">پیام کامیت<span class="req">*</span></span>
          <input class="input" name="message" value="${escapeHtml(defaultMessage)}" maxlength="160" dir="ltr" style="text-align:left">
          <span class="field__hint">این پیام در تاریخچه گیت‌هاب ثبت می‌شود.</span>
          <span class="field__error"></span>
        </label>
        <div class="form-note">
          ${icon('cloud_upload', { size: 18 })}
          <span>با تأیید، فایل <span dir="ltr">data/store.json</span> در مخزن ذخیره می‌شود. انتشار روی GitHub Pages معمولاً کمتر از یک دقیقه طول می‌کشد.</span>
        </div>
        <div class="commit-row">
          ${icon('cloud_done', { size: 17 })}
          <span>آخرین انتشار ثبت‌شده: ${formatJalaliDateTime(state.baseline.meta.updatedAt)}</span>
          <span class="spacer"></span>
          <span>${formatNum(diff.total, currentNumerals())} تغییر</span>
        </div>
      </form>
    `,
    footer: `
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="publishForm" data-submit>${icon('cloud_upload', { size: 17 })} انتشار روی گیت‌هاب</button>
    `,
    onMount: (c) => {
      const form = c.el.querySelector('#publishForm');
      const submit = c.el.querySelector('[data-submit]');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        hideError(c);
        const messageInput = form.elements.namedItem('message');
        const message = fieldValue(form, 'message');
        if (!message) { fieldError(messageInput, 'پیام کامیت خالی است.'); messageInput.focus(); return; }
        setButtonBusy(submit, true, 'در حال انتشار…');
        c.setBusy(true);
        try {
          const next = stampMeta(deepClone(state.data), {
            by: state.data?.settings?.adminName || state.user?.name || 'مدیر فروشگاه',
            action: 'publish',
            summary: historySummary(diff.stockOnly ? 'به‌روزرسانی موجودی' : diffHeadline(diff, message)),
            stats: { added: diff.added.length, updated: diff.updated.length, removed: diff.removed.length }
          });
          const res = await commitStore(next, message);
          c.close();
          openPublishSuccess(res);
        } catch (err) {
          setButtonBusy(submit, false);
          c.setBusy(false);
          showError(c, err?.message || 'انتشار ناموفق بود.');
        }
      });
    }
  });
  return sheet;
}

function openPublishSuccess(result) {
  const url = result?.commitUrl || (state.repo ? `https://github.com/${state.repo.owner}/${state.repo.repo}/commits/${state.repo.branch}` : '');
  openSheet({
    title: 'تغییرات منتشر شد',
    size: 'narrow',
    body: `
      <div class="stack" style="gap:16px">
        <div class="login-hero">
          <span class="login-hero__icon">${icon('check', { size: 24 })}</span>
          <div>
            <div class="login-hero__title">لیست جدید در مخزن ثبت شد</div>
            <div class="login-hero__sub">سایت عمومی معمولاً تا یک دقیقه بعد نسخه تازه را نشان می‌دهد. صفحه‌ای که همین حالا می‌بینید، از قبل به‌روز شده است.</div>
          </div>
        </div>
        ${result?.commitSha ? `<div class="commit-row">${icon('cloud_done', { size: 17 })}<span dir="ltr" style="font-family:monospace">${escapeHtml(result.commitSha.slice(0, 7))}</span><span class="spacer"></span><span>کامیت ثبت شد</span></div>` : ''}
      </div>
    `,
    footer: `
      <span class="spacer"></span>
      ${url ? `<a class="btn btn--text btn--sm" href="${escapeHtml(url)}" target="_blank" rel="noopener">${icon('open_in_new', { size: 17 })} مشاهده در گیت‌هاب</a>` : ''}
      <button class="btn btn--filled btn--sm" type="button" data-close>باشه</button>
    `
  });
}

/* ── Backups ────────────────────────────────────────────────────────────── */

function exportBackup() {
  if (!state.data) return;
  const stamp = new Date().toISOString().slice(0, 10);
  download(`${slugify(state.data.store.name)}-store-${stamp}.json`, serializeStore(state.data));
  toast('نسخه پشتیبان دانلود شد.', { type: 'ok' });
}

function exportCsv() {
  if (!state.data) return;
  const { data } = state;
  const catTitle = (id) => data.categories.find((c) => c.id === id)?.title || '';
  const fieldKeys = [];
  const fieldLabels = [];
  for (const cat of data.categories) {
    for (const field of cat.fields) {
      const key = `${cat.id}:${field.key}`;
      if (!fieldKeys.includes(key)) {
        fieldKeys.push(key);
        fieldLabels.push(`${cat.title} — ${field.label}${field.unit ? ` (${field.unit})` : ''}`);
      }
    }
  }
  const meta = [
    ['نام فروشگاه', data.store.name],
    ['تلفن', data.store.phone],
    ['آدرس', data.store.address],
    ['آخرین به‌روزرسانی', formatJalaliDateTime(data.meta.updatedAt)],
    ['توسط', data.meta.updatedBy],
    []
  ];
  const header = ['نام دستگاه', 'دسته', 'برند', 'وضعیت', 'موجودی', `قیمت (${data.settings.currency})`, 'گارانتی', ...fieldLabels, 'مشخصات اضافه', 'توضیح'];
  const rows = data.devices.map((device) => {
    const cat = data.categories.find((c) => c.id === device.categoryId);
    return [
      device.name,
      cat?.title || '',
      device.brand,
      device.condition,
      device.stock,
      device.priceOnRequest || !device.price ? 'استعلام' : device.price,
      device.warranty,
      ...fieldKeys.map((key) => {
        const [catId, fieldKey] = key.split(':');
        if (catId !== device.categoryId) return '';
        return device.specs?.[fieldKey] || '';
      }),
      deviceExtraSpecs(device).map((row) => `${row.label}: ${row.value}`).join(' | '),
      device.note
    ];
  });
  const csv = toCsv([...meta, header, ...rows]);
  download(`${slugify(data.store.name)}-inventory-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv');
  toast('خروجی CSV آماده شد؛ در اکسل قابل باز کردن است.', { type: 'ok' });
}

function importBackup() {
  if (!isAdmin()) return;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.style.display = 'none';
  document.body.append(input);
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.remove();
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseStoreJson(text);
      const ok = await confirmDialog({
        title: 'بازیابی نسخه پشتیبان',
        message: 'لیست فعلی با محتوای این فایل جایگزین می‌شود. تغییرات فعلی منتشرنشده از بین می‌رود.',
        confirmText: 'بازیابی کن'
      });
      if (!ok) return;
      replaceData(parsed);
      refreshDirty();
      toast('فایل بازیابی شد؛ برای اعمال روی سایت منتشر کنید.', { type: 'ok' });
    } catch (err) {
      toast(err.message || 'فایل معتبر نیست.', { type: 'err' });
    }
  });
  input.click();
}

/* ── Wiring ─────────────────────────────────────────────────────────────── */

export function initAdmin() {
  document.addEventListener('click', async (event) => {
    const el = event.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (!REQUIRED_ACTIONS.has(action)) return;
    event.preventDefault();
    try {
      switch (action) {
        case 'login':
          // Once the admin is signed in, the same button is the way back into
          // the management page (the floating dock no longer exists).
          if (isAdmin()) await openManage();
          else await openLogin();
          break;
        case 'logout':
        case 'lock':
        case 'demo-exit':
          await doLogout();
          break;
        case 'admin-menu':
          openAdminMenu(el);
          break;
        case 'add-menu':
          openAddMenu(el);
          break;
        case 'manage':
          await openManage();
          break;
        case 'publish':
          await openPublish();
          break;
        case 'discard':
          await discardChanges();
          break;
        case 'settings':
          openSettings();
          break;
        case 'security':
          openSecurity();
          break;
        case 'add-device':
          openDeviceEditor({ categoryId: el.dataset.cat || '' });
          break;
        case 'edit-device':
          openDeviceEditor({ id: el.dataset.deviceId });
          break;
        case 'device-menu':
          openDeviceMenu(el, el.dataset.deviceId);
          break;
        case 'add-category':
          openCategoryEditor({});
          break;
        case 'edit-category':
          openCategoryEditor({ id: el.dataset.cat });
          break;
        case 'export-backup':
          exportBackup();
          break;
        case 'import-backup':
          importBackup();
          break;
        default:
          break;
      }
    } catch (err) {
      console.error('[admin]', err);
      toast(err?.message || 'عملیات ناموفق بود.', { type: 'err' });
    }
  });

  document.addEventListener('ol:edit-device', (event) => {
    openDeviceEditor({ id: event.detail?.id });
  });
  document.addEventListener('ol:login', () => { openLogin(); });
  document.addEventListener('ol:history', () => {
    // handled by app.js which owns the public history sheet
  });

  window.addEventListener('beforeunload', (event) => {
    if (isAdmin() && state.dirty) {
      flushDraftNow();
      event.preventDefault();
      event.returnValue = '';
    }
  });
  window.addEventListener('pagehide', () => { if (isAdmin() && state.dirty) flushDraftNow(); });

  document.addEventListener('keydown', (event) => {
    if (!isAdmin()) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      if (!state.dirty) { toast('تغییری برای اعمال نیست.', { type: 'info' }); return; }
      // Publishing always happens through the panel's explicit confirmation.
      openManage()
        .then(() => document.dispatchEvent(new CustomEvent('ol:apply-request')))
        .catch((err) => console.error('[manage]', err));
    }
  });
}

async function discardChanges() {
  if (!state.dirty) { toast('تغییری برای بازگردانی نیست.', { type: 'info' }); return; }
  const ok = await confirmDialog({
    title: 'بازگردانی تغییرات',
    message: 'همه تغییرات منتشرنشده پاک می‌شود و لیست به نسخه‌ی روی مخزن برمی‌گردد.',
    confirmText: 'بازگردانی',
    danger: true
  });
  if (!ok) return;
  discardDraftAndReset();
  clearDraft();
  toast('تغییرات بازگردانی شد.', { type: 'ok' });
}

function openHelp() {
  const url = new URL('help/', document.baseURI).href;
  window.open(url, '_blank', 'noopener');
}

export {
  openLogin, openManage, openPublish, openSettings, openDeviceEditor, openCategoryEditor,
  openSecurity, openResetSheet, openHelp
};
