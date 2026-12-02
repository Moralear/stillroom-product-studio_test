import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export const base = 'https://api.dify.ai/v1';
export const ratios = ['1:1','3:4','4:3','2:3','3:2','16:9','9:16'];
export const scenes = ['两种都要','纯商品展示场景','人机交互场景'];
export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

function secret() {
  if (!process.env.DIFY_API_KEY) throw new Error('服务器尚未配置 Dify 密钥。');
  return process.env.DIFY_API_KEY;
}
export function signature(value) {
  return createHmac('sha256', secret()).update(value).digest('base64url');
}
export function valid(value, mac = '') {
  const expected = Buffer.from(signature(value));
  const received = Buffer.from(mac || '');
  return expected.length === received.length && timingSafeEqual(expected, received);
}
export function visitor(req) {
  const raw = (req.headers.get('cookie') || '').match(/(?:^|;\s*)stillroom=([^;]+)/)?.[1] || '';
  const [id, mac] = raw.split('.');
  if (uuid.test(id) && valid('visitor:' + id, mac)) return { id };
  const next = randomUUID();
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return { id: next, cookie: 'stillroom=' + next + '.' + signature('visitor:' + next) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000' + secure };
}
export function fail(message, status = 400) {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}
export function sameOrigin(req) {
  const origin = req.headers.get('origin');
  return !origin || origin === new URL(req.url).origin;
}
export async function call(path, init) {
  const response = await fetch(base + path, { ...init, headers: { ...init.headers, Authorization: 'Bearer ' + secret() }, redirect: 'error' });
  if (response.ok) return response;
  const messages = { 401:'Dify 密钥无效，请检查服务端配置。', 403:'Dify 拒绝了请求，请检查应用权限或额度。', 413:'图片超过了上传上限。', 429:'Dify 当前请求较多或额度不足，请稍后再试。' };
  const body = await response.json().catch(() => ({}));
  console.error('Dify request failed', path, response.status, String(body.code || '').slice(0,80));
  throw new Error(messages[response.status] || ('Dify 请求失败（HTTP ' + response.status + '）。请检查应用配置后重试。'));
}
export async function* events(body) {
  let buffer = '';
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trimEnd();
      buffer = buffer.slice(index + 1);
      if (line.startsWith('data:') && line.slice(5).trim()) yield JSON.parse(line.slice(5));
    }
  }
  if (buffer.trim().startsWith('data:')) yield JSON.parse(buffer.trim().slice(5));
}
