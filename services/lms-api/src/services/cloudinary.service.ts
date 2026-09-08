import { v2 as cloudinary, UploadApiResponse, UploadApiErrorResponse } from 'cloudinary';

// Configure Cloudinary with environment variables
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || 'dftw9picq',
  api_key: process.env.CLOUDINARY_API_KEY || '549165327651421',
  api_secret: process.env.CLOUDINARY_API_SECRET || 'GXLsGtor7k1JyBZ3trDAlI0fKUo',
  secure: true,
});

export interface UploadMediaOptions {
  folder?: string;
  resource_type?: 'image' | 'video' | 'raw' | 'auto';
  public_id?: string;
  overwrite?: boolean;
}

export interface UploadResult {
  url: string;
  secure_url: string;
  public_id: string;
  format: string;
  resource_type: string;
  bytes: number;
  width?: number;
  height?: number;
  duration?: number;
}

export class CloudinaryService {
  /**
   * Upload buffer directly to Cloudinary using upload_stream
   */
  static async uploadBuffer(
    buffer: Buffer,
    options: UploadMediaOptions = {}
  ): Promise<UploadResult> {
    const rootFolder = process.env.CLOUDINARY_FOLDER || 'khoaluanlms';
    const targetFolder = options.folder
      ? `${rootFolder}/${options.folder}`
      : rootFolder;

    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: targetFolder,
          resource_type: options.resource_type || 'auto',
          public_id: options.public_id,
          overwrite: options.overwrite ?? true,
        },
        (error: UploadApiErrorResponse | undefined, result: UploadApiResponse | undefined) => {
          if (error) {
            return reject(new Error(`Cloudinary Upload Error: ${error.message}`));
          }
          if (!result) {
            return reject(new Error('Cloudinary Upload returned empty result'));
          }

          resolve({
            url: result.url,
            secure_url: result.secure_url,
            public_id: result.public_id,
            format: result.format,
            resource_type: result.resource_type,
            bytes: result.bytes,
            width: result.width,
            height: result.height,
            duration: result.duration,
          });
        }
      );

      uploadStream.end(buffer);
    });
  }

  /**
   * Delete an asset from Cloudinary
   */
  static async deleteMedia(
    publicId: string,
    resourceType: 'image' | 'video' | 'raw' = 'image'
  ): Promise<any> {
    return cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
  }
}
