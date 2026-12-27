import { expect, it } from 'vitest';
import { checkUpdate, newer } from '../src/main/updates';
import { UPDATE_REPO } from '../src/shared';

const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

it('版本逐段比大小', () => {
  expect([newer('v1.10.0', '1.9.9'), newer('2.0.0', '1.99.99'), newer('1.5.0', '1.5.0'), newer('1.4.9', '1.5.0'), newer('1.6.0-beta', '1.5.0'), newer('abc', '1.0.0')]).toEqual([true, true, false, false, false, false]);
});
it('有新版時給版本和發布頁，網址不採用回應裡的', async () => {
  expect(await checkUpdate('1.5.0', reply({ tag_name: 'v1.6.0', html_url: 'https://example.com/' }))).toEqual({ status: 'new', version: '1.6.0', url: `https://github.com/${UPDATE_REPO}/releases/tag/v1.6.0` });
  expect(await checkUpdate('1.6.0', reply({ tag_name: 'v1.6.0' }))).toEqual({ status: 'latest' });
});
it('沒發布過、連不上、回應不對都不會出錯', async () => {
  expect(await checkUpdate('1.5.0', reply({}, 404))).toEqual({ status: 'none' });
  expect(await checkUpdate('1.5.0', reply({}, 403))).toEqual({ status: 'failed' });
  expect(await checkUpdate('1.5.0', reply({ tag_name: '../../x' }))).toEqual({ status: 'failed' });
  expect(await checkUpdate('1.5.0', async () => { throw new Error('offline'); })).toEqual({ status: 'failed' });
});
