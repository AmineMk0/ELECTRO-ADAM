const loopbackHosts = new Set(['localhost', '127.0.0.1']);

export function resolveAdminApiOrigin(configuredBase, {
  development = import.meta.env?.DEV,
  hostname = typeof window === 'undefined' ? '' : window.location.hostname,
} = {}) {
  const url = new URL(configuredBase);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Invalid Admin API origin');
  }

  // Host-only session and XSRF cookies must share the SPA's hostname.
  // Only interchangeable loopback names are adjusted, and only in development.
  if (development && loopbackHosts.has(url.hostname) && loopbackHosts.has(hostname)) {
    url.hostname = hostname;
  }
  return url.origin;
}
