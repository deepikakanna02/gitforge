import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import multer from 'multer';
import { env } from '@config/env';
import { ApiError } from '@utils/ApiError';
import { logger } from '@config/logger';

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const AVATAR_SIZE = 460;

const uploadRoot = () => path.resolve(process.cwd(), env.UPLOAD_DIR);
const avatarDir = () => path.join(uploadRoot(), 'avatars');

/**
 * Multer keeps the upload in memory; nothing reaches disk until it has been decoded as an
 * image. The browser-supplied filename and mimetype are ignored.
 */
export const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AVATAR_MAX_BYTES, files: 1 },
}).single('avatar');

/**
 * Decode, normalise and re-encode an avatar. Re-encoding strips metadata (EXIF, GPS) and
 * anything that is not image data, so polyglot files (HTML or SVG disguised as images) cannot
 * survive. Returns the public URL.
 */
export async function saveAvatar(buffer: Buffer): Promise<string> {
  let output: Buffer;
  try {
    const image = sharp(buffer, { failOn: 'error', limitInputPixels: 40_000_000 });
    const meta = await image.metadata();
    if (!meta.format || !['jpeg', 'png', 'webp', 'gif', 'avif'].includes(meta.format)) {
      throw new Error('unsupported');
    }
    output = await image
      .rotate()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover', position: 'attention' })
      .webp({ quality: 86 })
      .toBuffer();
  } catch {
    throw ApiError.badRequest('Upload a JPEG, PNG, WebP, GIF or AVIF image');
  }

  await fs.mkdir(avatarDir(), { recursive: true });
  const filename = `${crypto.randomUUID()}.webp`;
  await fs.writeFile(path.join(avatarDir(), filename), output);
  return `/uploads/avatars/${filename}`;
}

/** Remove a previously uploaded avatar. Ignores external URLs and anything outside the avatar folder. */
export async function removeAvatar(url?: string | null): Promise<void> {
  if (!url || !/^\/uploads\/avatars\/[0-9a-f-]+\.[a-z]+$/i.test(url)) return;
  const target = path.join(avatarDir(), path.basename(url));
  if (!target.startsWith(avatarDir())) return;
  await fs.unlink(target).catch((err) => {
    if (err.code !== 'ENOENT') logger.warn('Could not remove old avatar', err);
  });
}
