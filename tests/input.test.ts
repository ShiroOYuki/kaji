import { describe, expect, it } from 'vitest';
import { createReturner, createCloser, createWatcher, parseCombo, systemInput } from '../src/main/input';

const [CTRL, ALT, C, D] = [0x11, 0x12, 0x43, 0x44];
function setup(combos = ['Ctrl+C', 'Ctrl+Alt+C']) {
  const w = { keys: [] as number[], seq: 1, text: 'A', got: [] as string[], reads: 0, now: 0 };
  const check = createWatcher({ input: { down: k => w.keys.includes(k), sequence: () => w.seq, read: async () => { w.reads++; return w.text; } }, combos: () => combos, onText: t => { w.got.push(t); } });
  const run = async (ms: number) => { for (const end = w.now + ms; w.now < end;) { w.now += 25; await check(w.now); } };
  const copy = (t: string) => { w.text = t; w.seq++; };
  return { w, run, copy };
}

describe('浮窗觸發', () => {
  it('隱藏時只有剪貼簿變動不觸發', async () => {
    const { w, run, copy } = setup();
    copy('B'); await run(2000);
    w.keys = [CTRL, C]; await run(1000);
    expect(w.got).toEqual([]); // 早就複製好的內容不算這次按鍵的結果
  });
  it.each([[[CTRL, C]], [[CTRL, ALT, C]]])('組合鍵加上新的剪貼簿內容才觸發，按住不重複', async keys => {
    const { w, run, copy } = setup();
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
  it('單按 C 或多按 Alt 以外的組合不觸發', async () => {
    const { w, run, copy } = setup(['Ctrl+C']);
    for (const keys of [[C], [CTRL, ALT, C]]) { w.keys = keys; copy('B'); await run(1000); w.keys = []; await run(100); }
    expect(w.got).toEqual([]);
  });
  // GGG 開發者規範：每次手動按鍵最多讀一次剪貼簿
  it('沒按組合鍵就不讀剪貼簿，按一次最多讀一次', async () => {
    const { w, run, copy } = setup();
    copy('B'); await run(2000);
    expect(w.reads).toBe(0);
    w.keys = [CTRL, C]; await run(50); copy('C'); await run(50); copy('D'); await run(2000);
    w.keys = []; copy('E'); await run(2000);
    expect(w.reads).toBe(1);
    expect(w.got).toEqual(['C']);
  });
  it('自訂組合鍵不靠遊戲複製，直接讀現有內容', async () => {
    const { w, run } = setup(['Ctrl+D']);
    w.keys = [CTRL, D]; await run(400);
    expect(w.got).toEqual(['A']);
  });
  it('解析組合鍵', () => {
    expect(parseCombo('Ctrl+Alt+C')).toMatchObject({ vk: C, copies: true });
    expect(parseCombo('F9')).toMatchObject({ vk: 0x78, copies: false });
    for (const bad of ['C', 'Meta+C', 'Ctrl+', '']) expect(parseCombo(bad), bad).toBeNull();
  });
  it.runIf(process.platform === 'win32')('Windows 的按鍵與剪貼簿序號讀得到', () => {
    const input = systemInput(async () => '');
    expect(typeof input.down(0x87)).toBe('boolean');
    expect(input.sequence()).toBeGreaterThanOrEqual(0);
  });
});

describe('自動關閉', () => {
  const [LEFT, SHIFT, ESC, I] = [0x01, 0x10, 0x1b, 0x49];
  function make() {
    const w = { keys: [] as number[], visible: true, outside: true, focused: false, pinned: false, closed: [] as string[] };
    const tick = createCloser({ input: { down: k => w.keys.includes(k), sequence: () => 0, read: async () => '' }, visible: () => w.visible, pinned: () => w.pinned, bagKey: () => 'I', outside: () => w.outside, focused: () => w.focused, onClose: by => w.closed.push(by) });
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
    return { w, r: createReturner({ current: () => w.now, activate: id => { w.given.push(id); } }, () => w.focused) };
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
