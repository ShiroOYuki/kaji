// 讀取系統的按鍵狀態與剪貼簿。只問指定的幾個鍵和滑鼠左鍵有沒有按著，不攔截也不送出，遊戲和其他程式照常收到。
import { createRequire } from 'node:module';

export interface Input {
  /** 某個虛擬鍵碼目前按著，或上次詢問後按過 */
  down(vk: number): boolean;
  /** 剪貼簿序號，每次複製都會加一，連續複製同一件物品也分得出來 */
  sequence(): number;
  read(): Promise<string>;
}

export function systemInput(read: () => Promise<string>): Input {
  const koffi = createRequire(import.meta.url)('koffi') as typeof import('koffi');
  const user32 = koffi.load('user32.dll');
  const state = user32.func('int16_t __stdcall GetAsyncKeyState(int vKey)') as (vk: number) => number;
  return { down: vk => state(vk) !== 0, sequence: user32.func('uint32_t __stdcall GetClipboardSequenceNumber()') as () => number, read };
}

export interface Foreground {
  /** 目前有焦點的視窗；own 代表是 Kaji 自己的 */
  current(): { id: number; own: boolean } | null;
  activate(id: number): void;
}

export function systemForeground(): Foreground {
  const koffi = createRequire(import.meta.url)('koffi') as typeof import('koffi');
  const user32 = koffi.load('user32.dll');
  const get = user32.func('intptr_t __stdcall GetForegroundWindow()') as () => number;
  const owner = user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hWnd, _Out_ uint32_t *pid)') as (id: number, pid: number[]) => number;
  const set = user32.func('bool __stdcall SetForegroundWindow(intptr_t hWnd)') as (id: number) => boolean;
  return {
    current: () => { const id = Number(get()), pid = [0]; if (!id) return null; owner(id, pid); return { id, own: pid[0] === process.pid }; },
    activate: id => { set(id); }, // 視窗已經關掉時系統會回傳失敗，不必處理
  };
}

/** 記住浮窗拿走焦點之前是哪個視窗，用完還回去。 */
export function createReturner(fg: Foreground, overlayFocused: () => boolean) {
  let target: number | null = null, at = -Infinity;
  return {
    /** 浮窗顯示中持續呼叫 */
    note() {
      const now = fg.current();
      if (now && !overlayFocused()) target = now.own ? null : now.id;
    },
    give(time = Date.now()) {
      if (target == null || !overlayFocused()) return;
      at = time;
      fg.activate(target);
    },
    /** 上次歸還的時間，用來分辨浮窗失去焦點是自己還的，還是使用者點了別處 */
    get at() { return at; },
  };
}

const MODS = { Ctrl: 0x11, Alt: 0x12, Shift: 0x10 } as const;
const NAMED: Record<string, number> = { Space: 0x20, Left: 0x25, Up: 0x26, Right: 0x27, Down: 0x28 };

interface Combo { mods: Record<keyof typeof MODS, boolean>; vk: number; copies: boolean }

/** 把 "Ctrl+Alt+C" 換成虛擬鍵碼；認不得就回傳 null。bare 允許不含 Ctrl、Alt、Shift 的單鍵 */
export function parseCombo(text: string, bare = false): Combo | null {
  const parts = text.split('+'), key = parts.pop()!;
  if (parts.some(p => !(p in MODS))) return null;
  const vk = /^[A-Z0-9]$/.test(key) ? key.charCodeAt(0) : /^F([1-9]|1\d|2[0-4])$/.test(key) ? 0x6f + Number(key.slice(1)) : NAMED[key];
  if (!vk || (!bare && !parts.length && !/^F\d/.test(key))) return null;
  const has = (m: string) => parts.includes(m);
  return { mods: { Ctrl: has('Ctrl'), Alt: has('Alt'), Shift: has('Shift') }, vk, copies: key === 'C' && has('Ctrl') };
}

interface Options {
  input: Input;
  combos: () => string[];
  onText: (text: string) => void;
}

/** 按下組合鍵後，等遊戲把物品放進剪貼簿的時間 */
export const WAIT = 800;
/** 自訂的組合鍵不會讓遊戲複製，稍等一下就直接讀現有的剪貼簿 */
export const FALLBACK = 150;

/** 每次呼叫檢查一輪。GGG 規定每次手動按鍵最多讀一次剪貼簿，所以只在按下組合鍵後讀；序號只用來判斷遊戲寫進去了沒，不含內容。 */
export function createWatcher({ input, combos, onText }: Options): (now: number) => Promise<void> {
  let seq = input.sequence();
  const held = new Map<number, boolean>();
  let press: { at: number; copies: boolean } | null = null;
  let changedAt = -Infinity;
  return async now => {
    const mods = { Ctrl: input.down(MODS.Ctrl), Alt: input.down(MODS.Alt), Shift: input.down(MODS.Shift) };
    const list = combos().map(c => parseCombo(c)).filter(c => c !== null);
    for (const vk of new Set(list.map(c => c.vk))) {
      const on = input.down(vk);
      if (on && !held.get(vk)) {
        const hit = list.find(c => c.vk === vk && (Object.keys(MODS) as (keyof typeof MODS)[]).every(m => c.mods[m] === mods[m]));
        if (hit) press = { at: now, copies: hit.copies };
      }
      held.set(vk, on);
    }

    const next = input.sequence();
    if (next !== seq) { seq = next; changedAt = now; }
    if (!press) return;
    // 剪貼簿有時比按鍵先被看到，所以按下前一瞬間的變動也算
    if (changedAt >= press.at - FALLBACK || (!press.copies && now - press.at >= FALLBACK)) {
      press = null;
      changedAt = -Infinity;
      onText(await input.read());
    } else if (now - press.at > WAIT) press = null;
  };
}

interface CloseOptions {
  input: Input;
  visible: () => boolean;
  /** 釘選中，點擊不關閉 */
  pinned?: () => boolean;
  /** 背包鍵，例如 "I" */
  bagKey: () => string;
  /** 游標在浮窗範圍外 */
  outside: () => boolean;
  /** Kaji 自己的視窗有焦點，這時按鍵是在操作 Kaji，不是遊戲 */
  focused: () => boolean;
  onClose: (by: 'click' | 'key') => void;
}

const LEFT_BUTTON = 0x01, ESC = 0x1b;

/** 浮窗顯示中，點範圍外、按背包鍵或 Esc 就關閉。 */
export function createCloser({ input, visible, pinned, bagKey, outside, focused, onClose }: CloseOptions): () => void {
  let held: Map<number, boolean> | null = null;
  return () => {
    if (!visible()) { held = null; return; }
    const bag = parseCombo(bagKey(), true)?.vk;
    const keys = [LEFT_BUTTON, ESC, ...(bag ? [bag] : [])];
    const now = new Map(keys.map(k => [k, input.down(k)]));
    const before = held;
    held = now;
    // 剛顯示的第一輪只記下狀態，避免把顯示之前的點擊算進來
    if (!before) return;
    const hit = (k: number) => now.get(k) && before.get(k) === false;
    const mod = input.down(MODS.Ctrl) || input.down(MODS.Alt);
    // 按住 Shift 或 Ctrl 點擊是在連續用通貨或移動物品，不是點空白處
    if (hit(LEFT_BUTTON) && !mod && !input.down(MODS.Shift) && !pinned?.() && outside()) onClose('click');
    else if (!mod && !focused() && (hit(ESC) || (bag && hit(bag)))) onClose('key');
  };
}

export function startWatching(options: Options, close: () => void, every = 25): () => void {
  const check = createWatcher(options);
  let busy = false;
  const timer = setInterval(() => {
    close();
    if (busy) return;
    busy = true;
    // 其他程式正占用剪貼簿時會讀取失敗，下次再讀
    check(Date.now()).catch(() => {}).finally(() => { busy = false; });
  }, every);
  return () => clearInterval(timer);
}
