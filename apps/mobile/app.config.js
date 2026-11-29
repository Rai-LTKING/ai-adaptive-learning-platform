/**
 * Cấu hình động bổ sung cho app.json: gắn file Firebase (google-services.json) để Android nhận thông báo đẩy khi app
 * đã tắt. Lấy từ biến môi trường file `GOOGLE_SERVICES_JSON` của EAS (khuyên dùng) hoặc file đặt cạnh app.json.
 * Không có file thì vẫn build được, chỉ là không có thông báo đẩy (bong bóng trong app vẫn chạy).
 */
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const local = path.join(__dirname, 'google-services.json');
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(local) ? './google-services.json' : undefined);
  if (!googleServicesFile) return config;
  return { ...config, android: { ...config.android, googleServicesFile } };
};
