import { useStoreSettings } from '../../context/StoreSettingsContext';
export default function BrandLogo({ className = '' }) {
  const settings = useStoreSettings()?.settings;
  if (settings?.logo_url) return <img src={settings.logo_url} className={`object-contain ${className}`} width="85" height="88" alt={settings.name} />;
  return (
    <svg viewBox="200 155 850 880" width="85" height="88" className={className} role="img" aria-label={settings?.name || 'إلكترو آدم'} focusable="false">
      <image href="/assets/logo-transparent.png" width="1254" height="1254" />
    </svg>
  );
}
