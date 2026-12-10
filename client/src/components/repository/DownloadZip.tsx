import React, { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { reposApi } from '@services/api';
import { useToast } from '@components/ui/Toast';
import { cn } from '@utils/index';

/**
 * Download a branch or tag as a zip. The file is fetched through the API client (not a plain link)
 * so the session's token goes with it and private repositories work.
 */
const DownloadZip: React.FC<{ owner: string; repo: string; refName: string; className?: string; label?: string }> = ({
  owner, repo, refName, className, label = 'Download ZIP',
}) => {
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const download = async () => {
    setBusy(true);
    try {
      const res = await reposApi.downloadArchive(owner, repo, refName);
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${repo}-${refName.replace(/\//g, '-')}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      toast.error(`Couldn't download ${refName}. Try again.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" className={cn('btn-secondary', className)} onClick={download} disabled={busy} aria-busy={busy}>
      {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Download className="w-4 h-4" aria-hidden />}
      {label}
    </button>
  );
};

export default DownloadZip;
