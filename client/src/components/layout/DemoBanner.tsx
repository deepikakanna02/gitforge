import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Users } from 'lucide-react';
import { authApi } from '@services/api';
import { useAuthStore } from '@store/authStore';

/**
 * Everyone who clicks "Try the demo" shares one account, so say so: what they add is visible
 * to the next visitor and is wiped when the demo is reset.
 */
const DemoBanner: React.FC = () => {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  if (!user?.isDemo) return null;

  const signUp = async () => {
    try { await authApi.logout(); } catch { /* the local session ends either way */ }
    logout();
    navigate('/signup');
  };

  return (
    <div role="status" className="border-b border-accent-fg/30 bg-accent-subtle text-sm">
      <div className="page-container py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Users className="w-4 h-4 text-accent-fg shrink-0" aria-hidden />
        <p className="flex-1 min-w-[16rem] text-fg">
          You're in the shared demo. Look around and try anything: other visitors see what you add, and the demo is reset regularly.
        </p>
        <button type="button" className="btn-secondary btn-sm" onClick={signUp}>
          Create your own account
        </button>
      </div>
    </div>
  );
};

export default DemoBanner;
