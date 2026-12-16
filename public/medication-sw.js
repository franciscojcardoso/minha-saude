/* No health data is cached. Notification clicks only open the authenticated agenda. */
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const scope = new URL(self.registration.scope);
    let target = scope.href;
    try {
      const candidate = new URL(event.notification.data?.url || scope.href, scope);
      if (candidate.origin === scope.origin && candidate.pathname.startsWith(scope.pathname)) target = candidate.href;
    } catch { /* fall back to the application scope */ }
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    const existing = windows.find(client => client.url.startsWith(scope.href));
    if (existing) { await existing.navigate(target); return existing.focus(); }
    return self.clients.openWindow(target);
  })());
});
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let data = {};
    try { data = event.data ? event.data.json() : {}; } catch { /* generic notification */ }
    const target = new URL(self.registration.scope);
    target.searchParams.set('view', 'medication');
    let tag = 'med-test';
    if (typeof data.routineId === 'string' && /^[0-9a-f-]{36}$/i.test(data.routineId) && typeof data.scheduledAt === 'string' && Number.isFinite(Date.parse(data.scheduledAt))) {
      const scheduled = new Date(data.scheduledAt).toISOString();
      target.searchParams.set('dose', `${data.routineId}@${scheduled}`);
      tag = `med-${data.routineId}@${scheduled}`;
    }
    await self.registration.showNotification('Minha Saúde · Lembrete de medicamento', {
      body: 'Há um horário na sua agenda. Clique para conferir e confirmar.',
      tag,
      data: {url:target.href},
    });
  })());
});
