import fs from 'fs/promises';
import path from 'path';
import mongoose from 'mongoose';
import sharp from 'sharp';
import multer from 'multer';
import { env } from '@config/env';
import { ApiError } from '@utils/ApiError';
import { logger } from '@config/logger';
import { Avatar } from '@models/Avatar.model';
import { User } from '@models/User.model';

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
 * survive. Stored in the database (see Avatar.model). Returns the public URL.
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

  const avatar = await Avatar.create({ data: output, contentType: 'image/webp' });
  return `/uploads/avatars/${avatar._id}.webp`;
}

const AVATAR_URL = /^\/uploads\/avatars\/([0-9a-f-]+)\.[a-z]+$/i;

/**
 * Remove a previously uploaded avatar: the database copy, or the file that older versions
 * wrote to disk. Ignores external URLs and anything outside the avatar folder.
 */
export async function removeAvatar(url?: string | null): Promise<void> {
  const id = url ? AVATAR_URL.exec(url)?.[1] : undefined;
  if (!id) return;
  if (mongoose.isValidObjectId(id) && id.length === 24) {
    await Avatar.deleteOne({ _id: id }).catch((err) => logger.warn('Could not remove old avatar', err));
    return;
  }
  const target = path.join(avatarDir(), path.basename(url!));
  if (!target.startsWith(avatarDir())) return;
  await fs.unlink(target).catch((err) => {
    if (err.code !== 'ENOENT') logger.warn('Could not remove old avatar', err);
  });
}

/**
 * Look up an avatar for GET /uploads/avatars/:file. Returns the image, or null after
 * forgetting the URL on any account still pointing at it: pictures saved to disk by older
 * versions vanish on hosts with a temporary disk, and those accounts then show their monogram.
 */
export async function findAvatar(file: string): Promise<{ data: Buffer; contentType: string } | null> {
  const url = `/uploads/avatars/${file}`;
  const id = AVATAR_URL.exec(url)?.[1];
  if (!id) return null;
  if (mongoose.isValidObjectId(id) && id.length === 24) {
    const avatar = await Avatar.findById(id).lean();
    if (avatar) return { data: Buffer.from(avatar.data.buffer ?? avatar.data), contentType: avatar.contentType };
  } else {
    const onDisk = await fs.readFile(path.join(avatarDir(), path.basename(file))).catch(() => null);
    if (onDisk) return { data: onDisk, contentType: 'image/webp' };
  }
  await User.updateMany({ avatar: url }, { $set: { avatar: '' } });
  return null;
}
