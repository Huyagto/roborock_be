import multer from "multer";

const storage = multer.memoryStorage(); // không lưu disk, dùng buffer

function hasPrefix(buffer, bytes, offset = 0) {
  return bytes.every((byte, index) => buffer?.[offset + index] === byte);
}

function hasAscii(buffer, value, offset = 0) {
  return buffer?.subarray(offset, offset + value.length).toString("ascii") === value;
}

function signatureMatches(file) {
  const buffer = file?.buffer;
  if (!buffer?.length) return false;
  switch (file.mimetype) {
    case "image/jpeg": return hasPrefix(buffer, [0xff, 0xd8, 0xff]);
    case "image/png": return hasPrefix(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/gif": return hasAscii(buffer, "GIF87a") || hasAscii(buffer, "GIF89a");
    case "image/webp": return hasAscii(buffer, "RIFF") && hasAscii(buffer, "WEBP", 8);
    case "video/mp4": return hasAscii(buffer, "ftyp", 4);
    case "video/webm": return hasPrefix(buffer, [0x1a, 0x45, 0xdf, 0xa3]);
    default: return false;
  }
}

function validateUploadSignatures(req, res, next) {
  const files = Array.isArray(req.files)
    ? req.files
    : Object.values(req.files || {}).flat();
  if (req.file) files.push(req.file);
  const invalid = files.find((file) => !signatureMatches(file));
  if (invalid) {
    return next({
      status: 415,
      code: "UPLOAD_SIGNATURE_INVALID",
      message: `File content does not match an allowed media type: ${invalid.originalname}`,
    });
  }
  return next();
}

const imageFileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith("image/")) {
    cb(null, true);
  } else {
    cb(new Error("Only image files are allowed"), false);
  }
};

const mediaFileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith("image/") || file.mimetype.startsWith("video/")) {
    cb(null, true);
  } else {
    cb(new Error("Only image or video files are allowed"), false);
  }
};

const upload = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
});

const mediaUpload = multer({
  storage,
  fileFilter: mediaFileFilter,
  limits: { fileSize: 10 * 1024 * 1024, files: 10, fields: 10 },
});

const customerMediaUpload = multer({
  storage,
  fileFilter: mediaFileFilter,
  limits: { fileSize: 5 * 1024 * 1024, files: 5, fields: 10 },
});

export { customerMediaUpload, mediaUpload, validateUploadSignatures };
export default upload;
