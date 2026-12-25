import multer from "multer";
import path from "path";

const allowedTypes = {
    ".pdf": ["application/pdf"],
    ".jpg": ["image/jpeg"],
    ".jpeg": ["image/jpeg"],
    ".png": ["image/png"],
    ".doc": ["application/msword"],
    ".docx": [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ]
};

const FILE_SIGNATURES = {
    ".pdf": [Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d])], // %PDF-
    ".png": [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ".jpg": [Buffer.from([0xff, 0xd8, 0xff])],
    ".jpeg": [Buffer.from([0xff, 0xd8, 0xff])],
    ".doc": [Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])],
    ".docx": [
        Buffer.from([0x50, 0x4b, 0x03, 0x04]),
        Buffer.from([0x50, 0x4b, 0x05, 0x06]),
        Buffer.from([0x50, 0x4b, 0x07, 0x08]),
    ],
};

export function hasValidFileSignature(file) {
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
        return false;
    }

    if (typeof file.originalname !== "string") {
        return false;
    }

    const extension = path.extname(file.originalname).toLowerCase();
    const expected = FILE_SIGNATURES[extension];
    if (!expected) {
        return false;
    }

    return expected.some(
        (sig) =>
            file.buffer.length >= sig.length &&
            file.buffer.subarray(0, sig.length).equals(sig)
    );
}

const storage = multer.memoryStorage();

const upload = multer({
    storage,

    limits: {
        fileSize: 10 * 1024 * 1024,
        files: 1,
        fields: 10,
        fieldSize: 64 * 1024,
        parts: 12
    },

    fileFilter: (req, file, cb) => {
        const extension = path.extname(file.originalname).toLowerCase();

        const allowedMimeTypes = allowedTypes[extension];

        if (
            !allowedMimeTypes ||
            !allowedMimeTypes.includes(file.mimetype)
        ) {
            const error = new Error("Unsupported file type");
            error.code = "UNSUPPORTED_FILE_TYPE";

            return cb(error);
        }

        cb(null, true);
    }
});

export default upload;