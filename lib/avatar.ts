'use client';

/**
 * Avatar upload.
 *
 * The file is resized ON THE DEVICE before it leaves. A phone photo is 3-5 MB
 * and is displayed at 36 CSS pixels; uploading the original would cost the
 * user their data, cost the bucket its quota, and make every page load slower
 * for a picture nobody can see the detail of.
 */

import { createClient } from '@/lib/supabase/client';

/** 256 covers a 44px avatar at 3x, with room for a larger one later. */
const SIZE = 256;
const QUALITY = 0.85;
const BUCKET = 'avatars';

export type AvatarResult =
  | { ok: true; url: string }
  | { ok: false; message: string };

/**
 * Square-crop from the centre and scale to SIZE, then encode as WebP.
 *
 * Centre-crop rather than letterbox: an avatar is always displayed in a circle,
 * so bars would be cropped off anyway, just at a worse size.
 */
async function toSquareWebp(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;

  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', QUALITY),
  );
  if (!blob) throw new Error('could not encode the image');
  return blob;
}

export async function uploadAvatar(file: File, userId: string): Promise<AvatarResult> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, message: 'That file is not an image.' };
  }
  // The bucket caps at 2 MB, but a 40 MB raw photo should fail here rather
  // than after the user has waited for it to upload.
  if (file.size > 25 * 1024 * 1024) {
    return { ok: false, message: 'That image is too large. Try one under 25 MB.' };
  }

  let blob: Blob;
  try {
    blob = await toSquareWebp(file);
  } catch {
    // HEIC from an iPhone is the usual cause: Chrome cannot decode it.
    return {
      ok: false,
      message: 'That image could not be read. A JPEG or PNG will work.',
    };
  }

  const supabase = createClient();
  const path = `${userId}/avatar.webp`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    contentType: 'image/webp',
    // The path is fixed per user, so this replaces rather than accumulating.
    upsert: true,
    cacheControl: '3600',
  });

  if (error) return { ok: false, message: error.message };

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  // The path never changes, so without a cache-buster the old picture would
  // keep showing until the CDN entry expired.
  return { ok: true, url: `${data.publicUrl}?v=${Date.now()}` };
}

export async function removeAvatar(userId: string): Promise<AvatarResult> {
  const supabase = createClient();
  const { error } = await supabase.storage.from(BUCKET).remove([`${userId}/avatar.webp`]);
  // A missing object is the state we wanted anyway.
  if (error && !/not found/i.test(error.message)) {
    return { ok: false, message: error.message };
  }
  return { ok: true, url: '' };
}
