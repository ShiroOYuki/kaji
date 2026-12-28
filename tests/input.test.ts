import { describe, expect, it } from 'vitest';
import { copySteps, createReturner, createCloser, createWatcher, keyEvents, parseCombo, systemInput } from '../src/main/input';

const [CTRL, ALT, SHIFT, C, D] = [0x11, 0x12, 0x10, 0x43, 0x44];
function setup() {
  const w = { keys: [] as number[], fake: [] as number[], seq: 1, text: 'A', got: [] as string[], missed: 0, reads: 0, copies: 0, now: 0, key: 'Ctrl+C' };
  const watcher = createWatcher({
    input: { down: k => w.keys.includes(k) || w.fake.includes(k), typed: k => w.keys.includes(k), sequence: () => w.seq, read: async () => { w.reads++; return w.text; }, copy: () => { w.copies++; } },
    watching: () => w.key, onText: t => { w.got.push(t); },
  });
  const run = async (ms: number) => { for (const end = w.now + ms; w.now < end;) { w.now += 25; await watcher.check(w.now); } };
  const copy = (t: string) => { w.text = t; w.seq++; };
  const grab = () => watcher.grab(w.now, t => { w.got.push('grab ' + t); }, () => { w.missed++; });
  return { w, run, copy, grab };
}

describe('浮窗觸發', () => {
  it('隱藏時只有剪貼簿變動不觸發', async () => {
    const { w, run, copy } = setup();
    copy('B'); await run(2000);
    w.keys = [CTRL, C]; await run(1000);
    expect(w.got).toEqual([]); // 早就複製好的內容不算這次按鍵的結果
  });
  it.each([['Ctrl+C', [CTRL, C]], ['Ctrl+Alt+C', [CTRL, ALT, C]]])('快捷鍵 %s 加上新的剪貼簿內容才觸發，按住不重複', async (key, keys) => {
    const { w, run, copy } = setup(); w.key = key;
    w.keys = keys; await run(50);
    copy('B'); await run(1500);
    expect(w.got).toEqual(['B']);
  });
  it('剪貼簿比按鍵先被看到也算', async () => {
    const { w, run, copy } = setup();
    copy('B'); await run(25);
    w.keys = [CTRL, C]; await run(100);
    expect(w.got).toEqual(['B']);
  });
  it('只有設定的那一組會觸發', async () => {
    const { w, run, copy } = setup();
    for (const keys of [[C], [CTRL, SHIFT, C], [CTRL, ALT, C]]) { w.keys = keys; copy('B'); await run(1000); w.keys = []; await run(100); }
    for (const key of ['Ctrl+Alt+C', 'Alt+K']) { w.key = key; w.keys = [CTRL, C]; copy('B'); await run(1000); w.keys = []; await run(100); }
    expect([w.got, w.reads]).toEqual([[], 0]);
  });
  it('查價器模擬的 Ctrl+C 不觸發，使用者正按著 Ctrl 也一樣', async () => {
    const { w, run, copy } = setup();
    for (const keys of [[], [CTRL, D], [CTRL, ALT, D]]) {
      w.keys = keys; await run(50);
      w.fake = [CTRL, C]; copy('B'); await run(50);
      w.fake = []; await run(1000);
    }
    expect([w.got, w.reads]).toEqual([[], 0]);
    w.keys = [CTRL, C]; copy('C'); await run(100);
    expect(w.got).toEqual(['C']); // 自己按的照常
  });
  // GGG 開發者規範：每次手動按鍵最多讀一次剪貼簿
  it('沒按複製鍵就不讀剪貼簿，按一次最多讀一次', async () => {
    const { w, run, copy } = setup();
    copy('B'); await run(2000);
    expect(w.reads).toBe(0);
    w.keys = [CTRL, C]; await run(50); copy('C'); await run(50); copy('D'); await run(2000);
    w.keys = []; copy('E'); await run(2000);
    expect(w.reads).toBe(1);
    expect(w.got).toEqual(['C']);
  });
});

describe('快捷鍵讓遊戲複製', () => {
  it('按一次送出一次、讀一次；等待中再按不重送，也不會和自己送出的按鍵重複計算', async () => {
    const { w, run, copy, grab } = setup();
    copy('舊的'); await run(25);
    grab(); grab(); w.fake = [CTRL, ALT, C]; await run(25);
    copy('B'); await run(1000);
    expect([w.got, w.copies, w.reads, w.missed]).toEqual([['grab B'], 1, 1, 0]);
  });
  it('遊戲沒有複製時回報，不讀也不重試', async () => {
    const { w, run, copy, grab } = setup();
    copy('舊的'); grab(); await run(1000);
    copy('太晚了'); await run(1000);
    expect([w.got, w.copies, w.reads, w.missed]).toEqual([[], 1, 0, 1]);
  });
  it('已經按著的修飾鍵不重複按也不代為放開，多按的 Shift 先放開', () => {
    const steps = (...held: number[]) => { const { press, release } = copySteps(k => held.includes(k)); return [press, release].map(l => l.map(k => (k.up ? '-' : '+') + k.vk.toString(16)).join(' ')); };
    expect(steps()).toEqual(['+11 +12 +43 -43', '-11 -12']);
    expect(steps(ALT)).toEqual(['+11 +43 -43', '-11']);
    expect(steps(CTRL, SHIFT)).toEqual(['-10 +12 +43 -43', '-12']);
  });
  it('INPUT 結構的欄位位置', () => {
    const b = keyEvents([{ vk: C, scan: 0x2e, up: false }, { vk: C, scan: 0x2e, up: true }]);
    expect([b.length, b.readUInt32LE(0), b.readUInt16LE(8), b.readUInt16LE(10), b.readUInt32LE(12), b.readUInt32LE(40), b.readUInt32LE(52)]).toEqual([80, 1, C, 0x2e, 0, 1, 2]);
  });
  it('解析組合鍵', () => {
    expect(parseCombo('Ctrl+Alt+C')).toMatchObject({ vk: C, mods: { Ctrl: true, Alt: true, Shift: false } });
    expect(parseCombo('F9')).toMatchObject({ vk: 0x78 });
    for (const bad of ['C', 'Meta+C', 'Ctrl+', '']) expect(parseCombo(bad), bad).toBeNull();
  });
  it.runIf(process.platform === 'win32')('Windows 的按鍵與剪貼簿序號讀得到', () => {
    const input = systemInput(async () => '');
    expect(typeof input.down(0x87)).toBe('boolean');
    expect(input.sequence()).toBeGreaterThanOrEqual(0);
  });
});

describe('自動關閉', () => {
  const [LEFT, ESC, I] = [0x01, 0x1b, 0x49];
  function make() {
    const w = { keys: [] as number[], visible: true, outside: true, focused: false, pinned: false, closed: [] as string[] };
    const tick = createCloser({ input: { down: k => w.keys.includes(k), typed: () => false, copy: () => {}, sequence: () => 0, read: async () => '' }, visible: () => w.visible, pinned: () => w.pinned, bagKey: () => 'I', outside: () => w.outside, focused: () => w.focused, onClose: by => w.closed.push(by) });
    tick();
    const press = (...keys: number[]) => { w.keys = keys; tick(); tick(); w.keys = []; tick(); };
    return { w, tick, press };
  }
  it('點範圍外、背包鍵、Esc 各關一次', () => {
    const { w, press } = make();
    press(LEFT); press(I); press(ESC);
    expect(w.closed).toEqual(['click', 'key', 'key']);
  });
  it('點浮窗裡面、按住 Shift 或 Ctrl 點擊、在 Kaji 裡打字都不關', () => {
    const { w, press } = make();
    w.outside = false; press(LEFT);
    w.outside = true; press(LEFT, SHIFT); press(LEFT, CTRL); press(CTRL, I);
    w.focused = true; press(I);
    expect(w.closed).toEqual([]);
  });
  it('釘選時點擊不關，背包鍵和 Esc 照樣關', () => {
    const { w, press } = make();
    w.pinned = true; press(LEFT); press(I); press(ESC);
    expect(w.closed).toEqual(['key', 'key']);
  });
  it('顯示前就按著的滑鼠不算', () => {
    const { w, tick } = make();
    w.visible = false; tick();
    w.keys = [LEFT]; w.visible = true; tick(); tick();
    expect(w.closed).toEqual([]);
  });
});

describe('把焦點還給遊戲', () => {
  const setup = () => {
    const w = { now: { id: 7, own: false } as { id: number; own: boolean } | null, focused: false, given: [] as number[] };
    return { w, r: createReturner({ current: () => w.now, activate: id => { w.given.push(id); }, game: () => false }, () => w.focused) };
  };
  it('點過浮窗後還給原本的視窗；浮窗沒拿走焦點就不動', () => {
    const { w, r } = setup();
    r.note(); r.give();
    expect(w.given).toEqual([]);
    w.now = { id: 1, own: true }; w.focused = true;
    r.note(); r.give(500);
    expect([w.given, r.at]).toEqual([[7], 500]);
  });
  it('原本在用的是 Kaji 主視窗，或查不到時，不搶焦點', () => {
    const { w, r } = setup();
    r.note(); w.now = { id: 2, own: true }; r.note();
    w.focused = true; r.give();
    expect(w.given).toEqual([]);
  });
});
