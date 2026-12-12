import React from 'react';
import { WifiOff } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { isAuthenticated } = useApp();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-4 z-40 flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0F2744] px-3.5 py-2 text-xs font-medium text-white shadow-lg no-print ${
        isAuthenticated ? 'bottom-18 lg:bottom-16 lg:left-68' : 'bottom-4'
      }`}
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#93C5FD]" />
      <span>Mode offline — data tetap tersimpan di perangkat ini.</span>
    </div>
  );
};
