export function trackEvent(event: string, parameters: Record<string, string | number | boolean | undefined> = {}) {
  if (typeof window === 'undefined') return;

  const safeParameters = Object.fromEntries(
    Object.entries(parameters).filter(([, value]) => value !== undefined),
  );

  // Mantém compatibilidade com triggers do GTM.
  if (window.dataLayer) {
    window.dataLayer.push({ event, ...safeParameters });
  }

  // Envia o evento diretamente ao GA4 (só existe após o consentimento ser aceito).
  if (typeof window.gtag === 'function') {
    window.gtag('event', event, safeParameters);
  }
}
