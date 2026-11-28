const express = require("express");
const router = express.Router();

const { isLoggedIn, isShopkeeper, validateCheckout } = require("../middleware.js");
const orderController = require("../controllers/order.js");

router.use(isLoggedIn);

router.get("/", orderController.listOrders);
router.post("/", validateCheckout, orderController.createOrder);

// must stay above "/:id/..." routes
router.get("/checkout", orderController.renderCheckout);

router.get("/:id/pay", orderController.renderPay);
router.post("/:id/verify", orderController.verifyPayment);
router.post("/:id/cancel", orderController.cancelOrder);
router.put("/:id/status", isShopkeeper, orderController.updateStatus);

module.exports = router;