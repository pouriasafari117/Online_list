/* Recover or rotate a vault without publishing the local-only setup page.
 * A valid Contents:write token is already sufficient to edit the repo; only
 * ciphertext ever goes into the public data/vault.json file.
 */
import { createGitHub, looksLikeToken, isValidRepoPart } from './api.js';
import { estimateCrackSeconds, passwordScore, sealVault } from './crypto.js';

const MIN_OFFLINE_SECONDS = 7 * 86_400;

export async function recoverVault({ token, password, confirmation, repo, hint = '', client } = {}) {
  if (!repo || !isValidRepoPart(repo.owner) || !isValidRepoPart(repo.repo) || !isValidRepoPart(repo.branch)) {
    throw new Error('مخزن یا شاخه سایت معتبر نیست؛ data/site.json را بررسی کنید.');
  }
  token = String(token || '').trim();
  if (!looksLikeToken(token)) throw new Error('توکن جدید معتبر به نظر نمی‌رسد.');
  if (typeof password !== 'string' || password !== confirmation) throw new Error('تکرار رمز مطابقت ندارد.');
  if (password.length < 10 || passwordScore(password) < 2 || estimateCrackSeconds(password) < MIN_OFFLINE_SECONDS) {
    throw new Error('رمز ضعیف است؛ یک عبارت طولانی و یکتا، مثلاً چهار کلمه بی‌ربط، انتخاب کنید.');
  }
  const api = client || createGitHub({ token, ...repo });
  const [branch, info] = await Promise.all([api.getBranch(repo.branch), api.getRepo()]);
  if (!branch.exists) throw new Error('شاخهٔ مخزن پیدا نشد.');
  if (info.canPush === false) throw new Error('توکن جدید دسترسی نوشتن ندارد؛ Contents: Read and write لازم است.');
  // Read the current SHA *before* writing. A concurrent edit must cause a
  // conflict, not silently overwrite someone else's vault.
  const previous = await api.getFile('data/vault.json');
  const vault = await sealVault({ password, token, repo, hint });
  await api.putFile({
    path: 'data/vault.json',
    content: `${JSON.stringify(vault, null, 2)}\n`,
    message: 'تنظیم مجدد رمز مدیریت و توکن',
    sha: previous?.sha || null
  });
  return { vault, api };
}
