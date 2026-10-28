/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    // Chỉ tối ưu ảnh từ kho Cloudinary của hệ thống và ảnh bìa mặc định (Unsplash); link ảnh khác dùng <img> thường.
    remotePatterns: [
      { protocol: 'https', hostname: 'res.cloudinary.com' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
    ],
  }
};

module.exports = nextConfig;
