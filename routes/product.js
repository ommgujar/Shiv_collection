const express = require("express");
const router = express.Router();
const multer = require("multer");
const { storage } = require("../cloudConfig.js");
const upload = multer({ storage });

const {
    isLoggedIn,
    isShopkeeper,
    validateProduct,
} = require("../middleware.js");
const productController = require("../controllers/product.js");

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

module.exports = router;