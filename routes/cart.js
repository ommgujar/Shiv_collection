const express = require("express");
const router = express.Router();

const { isLoggedIn, isCustomer, validateCartItem } = require("../middleware.js");
const cartController = require("../controllers/cart.js");

router.use(isLoggedIn);
router.use(isCustomer);

router.get("/", cartController.showCart);
router.post("/:productId", validateCartItem, cartController.addToCart);
router.put("/:itemId", cartController.updateQuantity);
router.delete("/:itemId", cartController.removeItem);

module.exports = router;