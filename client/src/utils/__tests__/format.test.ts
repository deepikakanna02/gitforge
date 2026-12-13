import { describe, it, expect } from 'vitest';
import { formatBytes, formatCount, pluralize, truncate, getContrastColor, getAvatarUrl } from '../index';

describe('number and text formatting', () => {
  it('shortens large counts', () => {
    expect(formatCount(999)).toBe('999');
    expect(formatCount(1000)).toBe('1k');
    expect(formatCount(1250)).toBe('1.3k');
    expect(formatCount(2_000_000)).toBe('2m');
  });

  it('formats file sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5 MB');
  });

  it('pluralizes', () => {
    expect(pluralize(1, 'star')).toBe('1 star');
    expect(pluralize(0, 'star')).toBe('0 stars');
    expect(pluralize(2, 'branch', 'branches')).toBe('2 branches');
  });

  it('truncates only long text', () => {
    expect(truncate('short', 10)).toBe('short');
    expect(truncate('a long description', 6)).toBe('a long...');
  });

  it('picks readable label text for a background colour', () => {
    expect(getContrastColor('#ffffff')).toBe('#000000');
    expect(getContrastColor('#fbca04')).toBe('#000000');
    expect(getContrastColor('#1d76db')).toBe('#ffffff');
  });
});

describe('getAvatarUrl', () => {
  it('uses uploaded and external pictures as they are', () => {
    expect(getAvatarUrl('/uploads/avatars/abc.webp', 'mira')).toBe('/uploads/avatars/abc.webp');
    expect(getAvatarUrl('https://example.com/a.png', 'mira')).toBe('https://example.com/a.png');
  });

  it('draws a monogram locally, so usernames never go to a third party', () => {
    const url = getAvatarUrl('', 'lena-park');
    expect(url.startsWith('data:image/svg+xml')).toBe(true);
    expect(decodeURIComponent(url)).toContain('>LE</text>');
    expect(getAvatarUrl(undefined, 'lena-park')).toBe(url); // same person, same picture
  });

  it('ignores anything that is not an upload or a web address', () => {
    expect(getAvatarUrl('javascript:alert(1)', 'x').startsWith('data:image/svg+xml')).toBe(true);
  });
});
