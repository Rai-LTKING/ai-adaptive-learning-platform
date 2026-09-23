import 'dotenv/config';
import { v2 as cloudinary } from 'cloudinary';

const required = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) throw new Error(`Missing Cloudinary configuration: ${missing.join(', ')}.`);

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const folder = `${process.env.CLOUDINARY_FOLDER || 'khoaluanlms'}/smoke-tests`;
const publicId = `quiz-smoke-${Date.now()}`;
const transparentGif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
let uploadedPublicId;

try {
  const uploaded = await cloudinary.uploader.upload(transparentGif, {
    folder,
    public_id: publicId,
    overwrite: false,
    resource_type: 'image',
  });
  uploadedPublicId = uploaded.public_id;
  if (!uploaded.secure_url || uploaded.bytes <= 0) throw new Error('Cloudinary returned an incomplete upload result.');
  console.log('Cloudinary upload smoke test passed.');
} finally {
  if (uploadedPublicId) {
    const removed = await cloudinary.uploader.destroy(uploadedPublicId, { resource_type: 'image' });
    if (removed.result !== 'ok') throw new Error(`Cloudinary cleanup failed with result: ${removed.result}.`);
    console.log('Cloudinary smoke-test asset was removed.');
  }
}
