// 向 GitHub Releases 詢問有沒有新版。只通知，不自動下載或安裝。
import { UPDATE_REPO, type UpdateState } from '../shared';

const parts = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
/** a 比 b 新；格式不是 x.y.z 的一律不算 */
export function newer(a: string, b: string): boolean {
  const x = parts(a), y = parts(b);
  if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i]! > y[i]!;
}

/** latest 不含草稿和預先發行版 */
export async function checkUpdate(current: string, get: (url: string, init: RequestInit) => Promise<Response>): Promise<UpdateState> {
  try {
    const r = await get(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, credentials: 'omit', signal: AbortSignal.timeout(15000) });
    if (r.status === 404) return { status: 'none' }; // 還沒有發布過
    if (!r.ok) return { status: 'failed' };
    const { tag_name: tag } = await r.json() as { tag_name?: unknown };
    if (typeof tag !== 'string' || !parts(tag)) return { status: 'failed' };
    // 網址自己組，不用回應裡的
    return newer(tag, current) ? { status: 'new', version: tag.replace(/^v/, ''), url: `https://github.com/${UPDATE_REPO}/releases/tag/${tag}` } : { status: 'latest' };
  } catch { return { status: 'failed' }; }
}
