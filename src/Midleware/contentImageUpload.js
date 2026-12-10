const multer = require("multer");
const cloudinary = require("../Config/cloudinary");

const readImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 },
}).single("image");

function isSupportedImage(buffer) {
  return buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP");
}

function storeImage(buffer, folder) {
  return new Promise((resolve, reject) => {
    const upload = cloudinary.uploader.upload_stream({
      folder,
      resource_type: "image",
      allowed_formats: ["jpg", "jpeg", "png", "webp"],
      disable_promises: true,
      timeout: 30_000,
    }, (error, result) => {
      if (error) return reject(error);
      if (!result?.secure_url) return reject(new Error("Image upload returned no URL."));
      resolve(result.secure_url);
    });
    upload.once("error", reject);
    upload.end(buffer);
  });
}

function createImageUpload(folder) {
  return (req, res) => {
    readImage(req, res, async (error) => {
      if (error?.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ message: "Choose an image up to 5 MB." });
      }
      if (error || !req.file) {
        return res.status(400).json({ message: "Choose one image to upload." });
      }
      if (!isSupportedImage(req.file.buffer)) {
        return res.status(415).json({ message: "Choose a JPG, PNG, or WebP image." });
      }

      try {
        const url = await storeImage(req.file.buffer, folder);
        return res.status(201).json({ url });
      } catch (uploadError) {
        if (uploadError?.http_code === 400) {
          return res.status(422).json({ message: "Choose a valid JPG, PNG, or WebP image." });
        }
        return res.status(502).json({ message: "Could not upload the image. Please try again." });
      }
    });
  };
}

module.exports = { createImageUpload };
