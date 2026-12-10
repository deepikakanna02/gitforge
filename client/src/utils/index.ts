import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { formatDistanceToNow, format, parseISO } from 'date-fns';

/** Merge Tailwind classes safely */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

/** Format bytes to human-readable size */
export const formatBytes = (bytes: number, decimals = 1): string => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`;
};

/** Format relative time (e.g., "3 days ago") */
export const timeAgo = (dateString: string): string => {
  try {
    return formatDistanceToNow(parseISO(dateString), { addSuffix: true });
  } catch {
    return dateString;
  }
};

/** Format date in GitHub style (e.g., "Jul 10, 2026") */
export const formatDate = (dateString: string): string => {
  try {
    return format(parseISO(dateString), 'MMM d, yyyy');
  } catch {
    return dateString;
  }
};

/** Truncate text with ellipsis */
export const truncate = (text: string, maxLength: number): string => {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}...`;
};

/** Get language color for badges */
export const getLanguageColor = (language: string): string => {
  const colors: Record<string, string> = {
    JavaScript: '#f1e05a',
    TypeScript: '#3178c6',
    Python: '#3572A5',
    Java: '#b07219',
    'C++': '#f34b7d',
    C: '#555555',
    'C#': '#239120',
    Go: '#00ADD8',
    Rust: '#dea584',
    Ruby: '#701516',
    PHP: '#4F5D95',
    Swift: '#FA7343',
    Kotlin: '#A97BFF',
    HTML: '#e34c26',
    CSS: '#563d7c',
    SCSS: '#c6538c',
    Shell: '#89e051',
    Vue: '#41b883',
    Dart: '#00B4AB',
    Scala: '#c22d40',
    R: '#198CE7',
    Markdown: '#083fa1',
  };
  return colors[language] || '#8b949e';
};

/** Pluralize a word */
export const pluralize = (count: number, word: string, plural?: string): string => {
  if (count === 1) return `${count} ${word}`;
  return `${count} ${plural || `${word}s`}`;
};

/** Format large numbers (e.g., 1200 -> "1.2k") */
export const formatCount = (count: number): string => {
  if (count < 1000) return String(count);
  if (count < 1000000) return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${(count / 1000000).toFixed(1).replace(/\.0$/, '')}m`;
};

/** Generate a random hex color */
export const randomHexColor = (): string => {
  const hue = Math.floor(Math.random() * 360);
  return hslToHex(hue, 70, 60);
};

const hslToHex = (h: number, s: number, l: number): string => {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
};

/** Get contrast color for text on colored background */
export const getContrastColor = (hexColor: string): string => {
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.5 ? '#000000' : '#ffffff';
};

/** Get avatar URL with fallback */
// Monogram hues stay in the cool blue-green family: jade, teal, slate, leaf, indigo, cyan.
const MONOGRAM_HUES = [165, 200, 235, 150, 265, 185];
const monogramCache = new Map<string, string>();

/**
 * A user's avatar, or a local initials monogram. Generated in the browser so usernames
 * are never sent to a third-party avatar service. L=0.48 keeps white text above 4.5:1.
 */
export const getAvatarUrl = (avatar?: string, username?: string): string => {
  if (avatar && (avatar.startsWith('http') || avatar.startsWith('/uploads'))) return avatar;
  const key = username || '?';
  const cached = monogramCache.get(key);
  if (cached) return cached;
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  const hue = MONOGRAM_HUES[Math.abs(hash) % MONOGRAM_HUES.length];
  const letters = key.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="oklch(0.48 0.09 ${hue})"/><text x="32" y="32" dy=".35em" text-anchor="middle" font-family="Plus Jakarta Sans Variable, system-ui, sans-serif" font-weight="600" font-size="26" fill="#fff">${letters}</text></svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  monogramCache.set(key, url);
  return url;
};

/** Build file tree from flat file list */
export interface TreeNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  children?: TreeNode[];
}

/** Detect if file is an image */
export const isImageFile = (name: string): boolean => {
  return /\.(jpg|jpeg|png|gif|svg|webp|ico|bmp)$/i.test(name);
};

/** Detect if file is binary */
export const isBinaryFile = (name: string): boolean => {
  return /\.(pdf|exe|dll|so|bin|zip|tar|gz|7z|rar|dmg|pkg)$/i.test(name);
};

/** Get file icon name based on extension */
export const getFileIcon = (name: string, type: 'file' | 'directory'): string => {
  if (type === 'directory') return 'folder';
  const ext = name.split('.').pop()?.toLowerCase();
  const iconMap: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
    py: 'python', rb: 'ruby', java: 'java', go: 'go', rs: 'rust',
    md: 'markdown', json: 'json', yml: 'yaml', yaml: 'yaml',
    html: 'html', css: 'css', scss: 'scss', sql: 'database',
    sh: 'terminal', dockerfile: 'docker', gitignore: 'git',
  };
  return iconMap[ext || ''] || 'file';
};

/** Parse line diff from diff string */
export interface DiffLine {
  type: 'context' | 'added' | 'removed' | 'header';
  content: string;
  lineNumber?: { old?: number; new?: number };
}

export const parseDiff = (oldContent: string, newContent: string): DiffLine[] => {
  const oldLines = oldContent.split('\n');
  const newLines = newContent.split('\n');
  const result: DiffLine[] = [];

  let oldIdx = 0;
  let newIdx = 0;

  while (oldIdx < oldLines.length || newIdx < newLines.length) {
    const oldLine = oldLines[oldIdx];
    const newLine = newLines[newIdx];

    if (oldIdx < oldLines.length && newIdx < newLines.length && oldLine === newLine) {
      result.push({ type: 'context', content: oldLine, lineNumber: { old: oldIdx + 1, new: newIdx + 1 } });
      oldIdx++;
      newIdx++;
    } else {
      if (oldIdx < oldLines.length) {
        result.push({ type: 'removed', content: oldLine, lineNumber: { old: oldIdx + 1 } });
        oldIdx++;
      }
      if (newIdx < newLines.length) {
        result.push({ type: 'added', content: newLine, lineNumber: { new: newIdx + 1 } });
        newIdx++;
      }
    }
  }

  return result;
};
