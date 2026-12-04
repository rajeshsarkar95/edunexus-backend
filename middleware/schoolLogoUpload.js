const multer = require('multer');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return callback(new Error('School logo must be a JPEG, PNG, or WebP image.'));
    }
    return callback(null, true);
  },
});

module.exports = upload.single('logo');
