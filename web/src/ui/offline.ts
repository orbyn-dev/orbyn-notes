import { isTauri } from "@tauri-apps/api/core";

export function serviceWorkerSource(
  cacheName: string,
  assets: string[],
  root: string,
  lazy: string[] = [],
): string {
  return `const CACHE=${JSON.stringify(cacheName)};const PREFIX=${JSON.stringify(cacheName.slice(0, cacheName.lastIndexOf("-") + 1))};const ASSETS=${JSON.stringify(assets)};const LAZY=${JSON.stringify(lazy)};const ROOT=${JSON.stringify(root)};
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key)))));});
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||url.search)return;
  const path=url.pathname;
  const navigation=request.mode==='navigate'&&(path===ROOT||path===ROOT+'index.html');
  const lazy=LAZY.includes(path);
  if(!navigation&&!ASSETS.includes(path)&&!lazy)return;
  event.respondWith(caches.open(CACHE).then(async cache=>{
    const cached=await cache.match(navigation?ROOT+'index.html':path);
    if(cached)return cached;
    const response=await fetch(request);
    if(lazy&&response.status===200&&!response.redirected&&response.url===url.href&&
       !response.headers.get('content-type')?.toLowerCase().includes('text/html')){
      event.waitUntil(cache.put(path,response.clone()).catch(()=>{}));
    }
    return response;
  }));
});
`;
}
export function registerOfflineShell() {
  if (import.meta.env.PROD && !isTauri() && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      void navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`, {
          scope: import.meta.env.BASE_URL,
        })
        .catch(() => {
          window.dispatchEvent(new CustomEvent("notes-offline-unavailable"));
        });
    });
  }
}
