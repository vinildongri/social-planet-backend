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
 * @returns {Promise<{ url: string, publicId: string }>} Secure URL and public ID.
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
        return resolve({
          url: result.secure_url,
          publicId: result.public_id,
        });
      }
    );

    uploadStream.end(buffer);
  });
};

/**
 * Best-effort deletion of a Cloudinary image asset by publicId.
 * Logs warnings on failure instead of throwing so post deletion still succeeds.
 *
 * @param {string} publicId - Cloudinary public_id stored on the post.
 * @returns {Promise<boolean>} True if deleted, false if skipped or failed.
 */
export const deleteFromCloudinary = async (publicId) => {
  if (!publicId || !isCloudinaryConfigured()) {
    return false;
  }

  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
    });
    return result?.result === 'ok';
  } catch (error) {
    console.warn(
      `Cloudinary cleanup failed for "${publicId}":`,
      error.message || error
    );
    return false;
  }
};

export { cloudinary };
