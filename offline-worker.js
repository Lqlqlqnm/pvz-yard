const files = ["armor-fb0c2071582dccbe.bin", "garden-0318d7a6432c8b3c.bin", "garden-65e72a4d0c4d6559.ttf", "icon-192.png", "icon-512.png", "index.html", "music-7517d1e7cbaad1f6.mp3", "siege-f8cafd1ecd3ab7bc.bin", "summit-8c87364ea9c0fd63.bin", "voyage-5d574a971c0aab47.bin", "writer-7db65db3144bb181.webp", "offline.webmanifest"];
const version = "1c9e8c6cbab38bba6f4d0deadce2688e056370364d427cce69da652d5ebaabce";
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
        const batch = files.slice(i, i + 6).map(path => new Request(new URL(path, scope), { cache: /-[a-f0-9]{16}\./.test(path) ? 'force-cache' : 'reload', redirect: 'error' }));
        await cache.addAll(batch);
        for (const request of batch) {
            const id = /-([a-f0-9]{16})\.[^.]+$/.exec(request.url);
            if (!id)
                continue;
            const response = await cache.match(request);
            if (!response)
                throw new Error('Missing resource');
            const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
            const prefix = Array.from(new Uint8Array(digest, 0, 8), v => v.toString(16).padStart(2, '0')).join('');
            if (prefix !== id[1])
                throw new Error('Incomplete resource');
        }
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
