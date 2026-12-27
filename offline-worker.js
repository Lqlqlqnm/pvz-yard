const files = ["icon-192.png", "icon-512.png", "index.html", "offline.webmanifest"];
const version = "caabffa2b8d1da618350c3985ca18a57bf2102b6757b5b3bf6418f767544a0b9";
"use strict";
const sw = self;
const scope = sw.registration.scope;
const prefix = `offline:${scope}:`;
const cacheName = prefix + version;
const assets = new Set(files.map(path => new URL(path, scope).href));
async function install() {
    const cache = await caches.open(cacheName);
    // Limit concurrent downloads; a failed install leaves the active version intact.
    for (let i = 0; i < files.length; i += 6) {
        const batch = files.slice(i, i + 6).map(path => new Request(new URL(path, scope), { cache: 'reload', redirect: 'error' }));
        await cache.addAll(batch);
    }
}
sw.addEventListener('install', event => event.waitUntil(install()));
sw.addEventListener('activate', event => event.waitUntil((async () => {
    for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== cacheName)
            await caches.delete(key);
    }
    await sw.clients.claim();
})()));
async function partial(response, range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || !(match[1] || match[2]))
        return response;
    const data = await response.blob();
    const size = data.size;
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
    if (start > end) {
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    }
    return new Response(data.slice(start, end + 1, data.type), { status: 206, headers: {
            'Content-Range': `bytes ${start}-${end}/${size}`,
            'Content-Length': String(end - start + 1),
            'Accept-Ranges': 'bytes',
        } });
}
sw.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET')
        return;
    const url = new URL(request.url);
    url.search = url.hash = '';
    if (url.href === scope)
        url.pathname += 'index.html';
    if (!assets.has(url.href))
        return;
    event.respondWith((async () => {
        const cached = await (await caches.open(cacheName)).match(url.href);
        if (!cached)
            return fetch(request);
        const range = request.headers.get('Range');
        return range ? partial(cached, range) : cached;
    })());
});
