// 讀取系統的按鍵狀態與剪貼簿，並在使用者按快捷鍵時向遊戲送出一次複製。不攔截按鍵，遊戲和其他程式照常收到。
import { createRequire } from 'node:module';

export interface Input {
  /** 某個虛擬鍵碼目前按著，或上次詢問後按過 */
  down(vk: number): boolean;
  /** 同 down，但只算鍵盤裝置按下的；查價器等程式模擬的按鍵不算 */
  typed(vk: number): boolean;
  /** 剪貼簿序號，每次複製都會加一，連續複製同一件物品也分得出來 */
  sequence(): number;
  read(): Promise<string>;
  /** 送出一次 Ctrl+Alt+C，讓遊戲複製游標指著的裝備 */
  copy(): void;
}

/** 接收 Windows 訊息的視窗 */
export interface MessageWindow { handle: bigint; hook(message: number, fn: (lParam: bigint) => void): void }

const load = () => {
  const koffi = createRequire(import.meta.url)('koffi') as typeof import('koffi');
  return koffi.load('user32.dll');
};

const MODS = { Ctrl: 0x11, Alt: 0x12, Shift: 0x10 } as const;
const C = 0x43;

/** SendInput 的 INPUT 結構（x64，40 bytes）。同時給虛擬鍵碼和掃描碼，遊戲讀哪一種都收得到 */
export function keyEvents(list: { vk: number; scan: number; up: boolean }[]): Buffer {
  const b = Buffer.alloc(40 * list.length);
  list.forEach(({ vk, scan, up }, i) => { b.writeUInt32LE(1, i * 40); b.writeUInt16LE(vk, i * 40 + 8); b.writeUInt16LE(scan, i * 40 + 10); b.writeUInt32LE(up ? 2 : 0, i * 40 + 12); });
  return b;
}
/** 送出 Ctrl+Alt+C 要按和放的鍵。使用者已經按著的不重複按，也不替他放開；多按的 Shift 要先放開，否則組合不對 */
export function copySteps(held: (vk: number) => boolean) {
  const own = [MODS.Ctrl, MODS.Alt].filter(k => !held(k));
  return {
    press: [...(held(MODS.Shift) ? [{ vk: MODS.Shift, up: true }] : []), ...own.map(vk => ({ vk, up: false })), { vk: C, up: false }, { vk: C, up: true }],
    release: own.map(vk => ({ vk, up: true })),
  };
}

/**
 * 用 Raw Input 分辨按鍵是不是鍵盤裝置按的：程式用 SendInput 模擬的沒有裝置代號。
 * GetAsyncKeyState 分不出來，查價器按快捷鍵後會自己送出 Ctrl+C，看起來就像使用者按的。
 */
function trackDevices(user32: ReturnType<typeof load>, win: MessageWindow): ((vk: number) => boolean) | null {
  const register = user32.func('bool __stdcall RegisterRawInputDevices(const void *devices, uint32_t n, uint32_t size)') as (d: Buffer, n: number, size: number) => boolean;
  const data = user32.func('uint32_t __stdcall GetRawInputData(intptr_t raw, uint32_t command, void *out, _Inout_ uint32_t *size, uint32_t header)') as (raw: bigint, command: number, out: Buffer, size: number[], header: number) => number;
  const fresh = new Set<number>(), held = new Set<number>(), buffer = Buffer.alloc(64);
  // 只有這一個鍵要分辨來源，其他鍵的事件直接丟掉
  win.hook(0x00ff, raw => {
    if (data(raw, 0x10000003, buffer, [buffer.length], 24) === 0xffffffff || buffer.readUInt32LE(0) !== 1) return;
    const vk = buffer.readUInt16LE(30);
    if (vk !== C || !buffer.readBigUInt64LE(8)) return;
    if (buffer.readUInt16LE(26) & 1) held.delete(vk); else { if (!held.has(vk)) fresh.add(vk); held.add(vk); }
  });
  const device = Buffer.alloc(16);
  device.writeUInt16LE(1, 0); device.writeUInt16LE(6, 2); // 鍵盤
  device.writeUInt32LE(0x100, 4); // 遊戲有焦點時也收得到
  device.writeBigUInt64LE(win.handle, 8);
  if (!register(device, 1, 16)) return null;
  return vk => fresh.delete(vk) || held.has(vk);
}

export function systemInput(read: () => Promise<string>, win?: MessageWindow): Input {
  const user32 = load();
  const state = user32.func('int16_t __stdcall GetAsyncKeyState(int vKey)') as (vk: number) => number;
  const send = user32.func('uint32_t __stdcall SendInput(uint32_t n, const void *inputs, int size)') as (n: number, b: Buffer, size: number) => number;
  const scan = user32.func('uint32_t __stdcall MapVirtualKeyW(uint32_t code, uint32_t type)') as (code: number, type: number) => number;
  const down = (vk: number) => state(vk) !== 0;
  const emit = (list: { vk: number; up: boolean }[]) => { if (list.length) send(list.length, keyEvents(list.map(k => ({ ...k, scan: scan(k.vk, 0) }))), 40); };
  const typed = win && trackDevices(user32, win);
  return {
    down, read,
    typed: typed ?? down,
    sequence: user32.func('uint32_t __stdcall GetClipboardSequenceNumber()') as () => number,
    copy() {
      const { press, release } = copySteps(vk => state(vk) < 0);
      emit(press);
      // 馬上放開的話，遊戲有時收不到
      setTimeout(() => emit(release), 10);
    },
  };
}

export interface Foreground {
  /** 目前有焦點的視窗；own 代表是 Kaji 自己的 */
  current(): { id: number; own: boolean } | null;
  activate(id: number): void;
  /** 目前有焦點的是遊戲視窗；只看視窗類別，不讀標題 */
  game(): boolean;
}

export function systemForeground(): Foreground {
  const user32 = load();
  const get = user32.func('intptr_t __stdcall GetForegroundWindow()') as () => number;
  const owner = user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hWnd, _Out_ uint32_t *pid)') as (id: number, pid: number[]) => number;
  const className = user32.func('int __stdcall GetClassNameW(intptr_t hWnd, _Out_ void *name, int n)') as (id: number, name: Buffer, n: number) => number;
  const set = user32.func('bool __stdcall SetForegroundWindow(intptr_t hWnd)') as (id: number) => boolean;
  return {
    current: () => { const id = Number(get()), pid = [0]; if (!id) return null; owner(id, pid); return { id, own: pid[0] === process.pid }; },
    activate: id => { set(id); }, // 視窗已經關掉時系統會回傳失敗，不必處理
    game: () => { const name = Buffer.alloc(128), n = className(Number(get()), name, 64); return name.toString('utf16le', 0, n * 2) === 'POEWindowClass'; },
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

const NAMED: Record<string, number> = { Space: 0x20, Left: 0x25, Up: 0x26, Right: 0x27, Down: 0x28, PageUp: 0x21, PageDown: 0x22, End: 0x23, Home: 0x24, Insert: 0x2d, Delete: 0x2e, '`': 0xc0 };

interface Combo { mods: Record<keyof typeof MODS, boolean>; vk: number }

/** 把 "Ctrl+Alt+C" 換成虛擬鍵碼；認不得就回傳 null。bare 允許不含 Ctrl、Alt、Shift 的單鍵 */
export function parseCombo(text: string, bare = false): Combo | null {
  const parts = text.split('+'), key = parts.pop()!;
  if (parts.some(p => !(p in MODS))) return null;
  const vk = /^[A-Z0-9]$/.test(key) ? key.charCodeAt(0) : /^F([1-9]|1\d|2[0-4])$/.test(key) ? 0x6f + Number(key.slice(1)) : NAMED[key];
  if (!vk || (!bare && !parts.length && !/^F\d/.test(key))) return null;
  const has = (m: string) => parts.includes(m);
  return { mods: { Ctrl: has('Ctrl'), Alt: has('Alt'), Shift: has('Shift') }, vk };
}

/** 遊戲本身的複製鍵：一般複製，和附上前後綴、階級的進階複製 */
export const GAME_COPY = ['Ctrl+C', 'Ctrl+Alt+C'];

interface Options {
  input: Input;
  /** 快捷鍵；只有設成遊戲自己的複製鍵時才在這裡處理，遊戲會自己複製，Kaji 不送出按鍵 */
  watching: () => string | null;
  onText: (text: string) => void;
}

/** 按下複製鍵後，等遊戲把物品放進剪貼簿的時間 */
export const WAIT = 800;
/** 由 Kaji 送出複製時等得短一點：沒有指著裝備時，不會讓人等太久 */
export const GRAB_WAIT = 500;
/** 剪貼簿有時比按鍵先被看到，按下前這段時間內的變動也算 */
const EARLY = 150;

/** GGG 規定每次手動按鍵最多讀一次剪貼簿，所以只在按下按鍵後讀；序號只用來判斷遊戲寫進去了沒，不含內容。 */
export function createWatcher({ input, watching, onText }: Options) {
  let seq = input.sequence();
  let held = false;
  let press: { from: number; until: number; done(text: string): void; /** 遊戲沒有複製 */ miss?(): void } | null = null;
  let changedAt = -Infinity;
  return {
    /** 每次呼叫檢查一輪 */
    async check(now: number) {
      const mods = { Ctrl: input.down(MODS.Ctrl), Alt: input.down(MODS.Alt), Shift: input.down(MODS.Shift) };
      const on = input.typed(C);
      const key = watching(), want = key && GAME_COPY.includes(key) ? parseCombo(key)!.mods : null;
      const hit = want && on && !held && (Object.keys(MODS) as (keyof typeof MODS)[]).every(k => want[k] === mods[k]);
      held = on;
      // 正在等自己送出的複製時不另外算一次
      if (hit && !press?.miss) press = { from: now - EARLY, until: now + WAIT, done: onText };

      const next = input.sequence();
      if (next !== seq) { seq = next; changedAt = now; }
      if (!press) return;
      const { from, until, done, miss } = press;
      if (changedAt >= from) {
        press = null;
        changedAt = -Infinity;
        done(await input.read());
      } else if (now > until) { press = null; miss?.(); }
    },
    /** 使用者按了 Kaji 的快捷鍵：向遊戲送出一次複製，等結果 */
    grab(now: number, done: (text: string) => void, miss: () => void) {
      if (press?.miss) return;
      seq = input.sequence();
      changedAt = -Infinity;
      press = { from: now, until: now + GRAB_WAIT, done, miss };
      input.copy();
    },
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

export function startWatching(options: Options, close: () => void, every = 25) {
  const watcher = createWatcher(options);
  let busy = false;
  const timer = setInterval(() => {
    close();
    if (busy) return;
    busy = true;
    // 其他程式正占用剪貼簿時會讀取失敗，下次再讀
    watcher.check(Date.now()).catch(() => {}).finally(() => { busy = false; });
  }, every);
  return { stop: () => clearInterval(timer), grab: (done: (text: string) => void, miss: () => void) => watcher.grab(Date.now(), done, miss) };
}
