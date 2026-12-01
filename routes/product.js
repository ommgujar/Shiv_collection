const express = require("express");
const router = express.Router();
const multer = require("multer");
const { storage } = require("../cloudConfig.js");
const upload = multer({ storage });

// Memory-only upload for Virtual Try-On (user selfies are never saved to disk or Cloudinary)
const tryOnUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const ok = ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype);
        cb(ok ? null : new Error("Only JPG, PNG, and WebP images are allowed."), ok);
    },
});

const handleTryOnUpload = (req, res, next) => {
    tryOnUpload.single("personImage")(req, res, (err) => {
        if (err) {
            const msg = err.code === "LIMIT_FILE_SIZE"
                ? "Photo must be under 5 MB."
                : err.message || "Invalid image upload.";
            return res.status(400).json({ error: msg });
        }
        next();
    });
};

const {
    isLoggedIn,
    isShopkeeper,
    validateProduct,
} = require("../middleware.js");
const productController = require("../controllers/product.js");
const tryOnController = require("../controllers/tryOn.js");

router
    .route("/")
    .get(productController.index)
    .post(
        isLoggedIn,
        isShopkeeper,
        upload.single("product[image]"),
        validateProduct,
        productController.createProduct
    );

// must stay above "/:id"
router.get("/new", isLoggedIn, isShopkeeper, productController.renderNewForm);

router
    .route("/:id")
    .get(productController.showProduct)
    .put(
        isLoggedIn,
        isShopkeeper,
        upload.single("product[image]"),
        validateProduct,
        productController.updateProduct
    )
    .delete(isLoggedIn, isShopkeeper, productController.destroyProduct);

router.get(
    "/:id/edit",
    isLoggedIn,
    isShopkeeper,
    productController.renderEditForm
);

router.post(
    "/:id/try-on",
    isLoggedIn,
    handleTryOnUpload,
    tryOnController.generateTryOn
);

module.exports = router;