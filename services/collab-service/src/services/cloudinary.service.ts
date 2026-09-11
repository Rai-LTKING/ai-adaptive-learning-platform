import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import dotenv from 'dotenv';

dotenv.config();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || 'dftw9picq',
  api_key: process.env.CLOUDINARY_API_KEY || '549165327651421',
  api_secret: process.env.CLOUDINARY_API_SECRET || 'GXLsGtor7k1JyBZ3trDAlI0fKUo',
  secure: true,
});

export class CloudinaryService {
  static async uploadBuffer(
    buffer: Buffer,
    options: {
      folder?: string;
      resource_type?: 'image' | 'video' | 'raw' | 'auto';
      filename?: string;
    } = {}
  ): Promise<{
    url: string;
    secure_url: string;
    public_id: string;
    bytes: number;
    format?: string;
    resource_type: string;
  }> {
    const folder = `${process.env.CLOUDINARY_FOLDER || 'khoaluanlms'}/collab/${options.folder || 'media'}`;

    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: options.resource_type || 'auto',
          public_id: options.filename,
        },
        (error, result?: UploadApiResponse) => {
          if (error || !result) {
            return reject(error || new Error('Upload to Cloudinary failed'));
          }
          resolve({
            url: result.url,
            secure_url: result.secure_url,
            public_id: result.public_id,
            bytes: result.bytes,
            format: result.format,
            resource_type: result.resource_type,
          });
        }
      );
      uploadStream.end(buffer);
    });
  }
}
