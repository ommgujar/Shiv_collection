const express = require("express");
const router = express.Router();

const { isLoggedIn, isCustomer } = require("../middleware.js");
const wishlistController = require("../controllers/wishlist.js");

router.use(isLoggedIn);
router.use(isCustomer);

router.get("/", wishlistController.showWishlist);
router.post("/:productId", wishlistController.toggleWishlist);

module.exports = router;