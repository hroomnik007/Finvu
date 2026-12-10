/* Notification tap handler, pulled into the generated service worker with
 * workbox importScripts (see vite.config.ts). Notifications shown through
 * registration.showNotification do nothing on tap unless the worker handles
 * it: this focuses an open Finvu window (or opens one) on data.url. */
;(() => {
  self.addEventListener('notificationclick', event => {
    event.notification.close()
    const scope = self.registration.scope
    const raw = (event.notification.data && event.notification.data.url) || './'
    const target = new URL(raw, scope)
    // Only our own pages
    const url = target.origin === new URL(scope).origin ? target.href : scope

    event.waitUntil((async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const win = wins.find(c => c.url.startsWith(scope))
      if (win) {
        await win.focus()
        if ('navigate' in win) {
          try { await win.navigate(url) } catch { /* not controlled yet: stays where it is */ }
        }
        return
      }
      await self.clients.openWindow(url)
    })())
  })
})()
