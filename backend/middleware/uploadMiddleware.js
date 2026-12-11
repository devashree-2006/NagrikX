const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");

const UPLOAD_DIR = path.join(__dirname, "..", "uploads", "complaints");

const ensureUploadDir = () => {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
};

const ALLOWED_MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "application/pdf": ".pdf",
};

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB per file
const MAX_FILES_COUNT = 5;

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      ensureUploadDir();
      cb(null, UPLOAD_DIR);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const ext = ALLOWED_MIME_TO_EXT[file.mimetype] || "";
    const random = crypto.randomBytes(12).toString("hex");
    cb(null, `${Date.now()}-${random}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  if (!ALLOWED_MIME_TO_EXT[file.mimetype]) {
    const err = new Error(
      "Unsupported file type. Only JPG, PNG, WEBP, GIF images and PDF files are allowed."
    );
    err.statusCode = 400;
    return cb(err);
  }
  cb(null, true);
};

const uploader = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FILES_COUNT,
  },
});

/**
 * Inspect the file's magic bytes to ensure actual content matches an allowed image or PDF.
 */
const detectFileTypeFromMagicBytes = (filePath) => {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    if (bytesRead < 4) return null;

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return "image/jpeg";
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytesRead >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return "image/png";
    }
    // GIF: GIF8
    if (
      buf[0] === 0x47 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x38
    ) {
      return "image/gif";
    }
    // WEBP: RIFF....WEBP
    if (
      bytesRead >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
      return "image/webp";
    }
    // PDF: %PDF-
    if (bytesRead >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-") {
      return "application/pdf";
    }

    return null;
  } finally {
    fs.closeSync(fd);
  }
};

const cleanupFiles = (files = []) => {
  files.forEach((f) => {
    if (f?.path && fs.existsSync(f.path)) {
      fs.unlink(f.path, () => {});
    }
  });
};

const handleEvidenceUpload = (req, res, next) => {
  // Preserve direct application/json submissions seamlessly
  if (!req.is("multipart/form-data")) {
    return next();
  }

  uploader.array("evidence", MAX_FILES_COUNT)(req, res, (err) => {
    if (err) {
      cleanupFiles(req.files);
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            success: false,
            message: "Each file must be 5 MB or smaller.",
          });
        }
        if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
          return res.status(400).json({
            success: false,
            message: `You can upload at most ${MAX_FILES_COUNT} supporting files.`,
          });
        }
        return res.status(400).json({
          success: false,
          message: err.message || "File upload error.",
        });
      }
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || "Invalid file upload.",
      });
    }

    const uploadedFiles = req.files || [];
    for (const file of uploadedFiles) {
      let detectedMime = null;
      try {
        detectedMime = detectFileTypeFromMagicBytes(file.path);
      } catch {
        detectedMime = null;
      }

      if (!detectedMime || detectedMime !== file.mimetype) {
        cleanupFiles(uploadedFiles);
        return res.status(400).json({
          success: false,
          message:
            "File content validation failed. Only authentic JPG, PNG, WEBP, GIF images and PDF documents are permitted.",
        });
      }
    }

    next();
  });
};

module.exports = {
  UPLOAD_DIR,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_COUNT,
  handleEvidenceUpload,
  cleanupFiles,
};
