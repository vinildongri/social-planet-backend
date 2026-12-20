import { v2 as cloudinary } from 'cloudinary';

/**
 * Returns true when all required Cloudinary environment variables are configured.
 */
export const isCloudinaryConfigured = () => {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
};

if (isCloudinaryConfigured()) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

/**
 * Upload an in-memory file buffer to Cloudinary using upload_stream.
 * Render-safe: never writes temporary files to local disk.
 *
 * @param {Buffer} buffer - File binary buffer from multer memoryStorage.
 * @param {string} folder - Destination folder in Cloudinary.
 * @returns {Promise<string>} Secure URL of the uploaded image.
 */
export const uploadBufferToCloudinary = (
  buffer,
  folder = 'socialplanet/posts'
) => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }
        return resolve(result.secure_url);
      }
    );

    uploadStream.end(buffer);
  });
};

export { cloudinary };
