import { signature } from './dify.js';
const filePath = /^\/(?:files|console\/api\/files)\//;
export function normalizeImage(value) {
  if (typeof value !== 'string') return null;
  if (!/^https:\/\//i.test(value) && !filePath.test(value)) return null;
  try {
    const url = new URL(value.replaceAll('&amp;','&'),'https://api.dify.ai');
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    return url.href;
  } catch { return null; }
}
// Only URLs from recognized image hosts may pass through the download endpoint.
export function allowedHost(host) {
  return host === 'api.dify.ai' || host === 'upload.dify.ai' || host === 'files.dify.ai';
}
export function imageUrls(value, referenceId) {
  const found = new Set();
  function add(raw) {
    const url = normalizeImage(raw);
    if (url && !url.includes(referenceId)) found.add(url);
  }
  function visit(item) {
    if (Array.isArray(item)) { item.forEach(visit); return; }
    if (item && typeof item === 'object') {
      if (item.belongs_to === 'user' || item.upload_file_id === referenceId || item.id === referenceId) return;
      if (item.type === 'image' || item.mime_type?.startsWith?.('image/')) add(item.url || item.remote_url);
      Object.values(item).forEach(visit);
    } else if (typeof item === 'string') {
      for (const match of item.matchAll(/!\[[^\]]*\]\(\s*<?([^\s)>]+)>?(?:\s+["'][^)]*["'])?\s*\)/g)) add(match[1]);
      for (const match of item.matchAll(/(?:https:\/\/|\/files\/)[^\s<>()[\]"'\\]+/g)) {
        const url = normalizeImage(match[0]);
        if (url && (/\.(?:jpe?g|png|webp|avif|gif)(?:$|[?#])/i.test(url) || filePath.test(new URL(url).pathname))) add(url);
      }
    }
  }
  visit(value);
  return [...found];
}
export function presentImage(url, user) {
  if (!allowedHost(new URL(url).hostname)) return { src:url, download:url };
  const params = new URLSearchParams({ url, sig:signature('image:' + user + ':' + url) });
  const src = '/api/image?' + params;
  return { src, download:src + '&download=1' };
}
