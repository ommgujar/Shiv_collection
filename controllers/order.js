const crypto = require("crypto");
const Razorpay = require("razorpay");
const User = require("../models/user");
const Product = require("../models/product");
const Order = require("../models/order");
const { invalidateUser, invalidateProducts } = require("../utils/cache");

const STATUSES = ["Placed", "Packed", "Shipped", "Delivered", "Cancelled"];

const razorpayReady = () =>
    !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

const getRazorpay = () =>
    new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET,
    });

const unitPrice = (p) =>
    p.discountPrice && p.discountPrice < p.price ? p.discountPrice : p.price;

// ---------- stock helpers ----------
const releaseStock = async (items) => {
    await Promise.all(
        items.map((it) =>
            Product.updateOne({ _id: it.product }, { $inc: { stock: it.quantity } })
        )
    );
    invalidateProducts();
};

// takes the pieces out of stock; if any item is short, puts back what it took
const reserveStock = async (items) => {
    const done = [];
    for (const it of items) {
        const result = await Product.updateOne(
            { _id: it.product, stock: { $gte: it.quantity } },
            { $inc: { stock: -it.quantity } }
        );
        if (result.modifiedCount !== 1) {
            await releaseStock(done);
            return false;
        }
        done.push(it);
    }
    invalidateProducts();
    return true;
};

// turns the cart into order lines, using prices from the database (never from the browser)
const buildLines = async (userId) => {
    const user = await User.findById(userId).populate("cart.product");
    const lines = [];
    const problems = [];

    for (const item of user.cart) {
        const p = item.product;
        if (!p) continue;
        if (!p.sizes.includes(item.size)) {
            problems.push(`${p.title}: size ${item.size} is no longer available`);
            continue;
        }
        if (p.stock < item.quantity) {
            problems.push(`${p.title}: only ${p.stock} left`);
            continue;
        }
        lines.push({
            product: p._id,
            title: p.title,
            image: p.image.url,
            size: item.size,
            color: item.color,
            quantity: item.quantity,
            price: unitPrice(p),
        });
    }

    const total = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
    return { user, lines, total, problems };
};

// ---------- CHECKOUT PAGE ----------
module.exports.renderCheckout = async (req, res) => {
    const { lines, total, problems } = await buildLines(req.user._id);

    if (problems.length) {
        req.flash("error", problems.join(". ") + ". Please update your cart.");
        return res.redirect("/cart");
    }
    if (!lines.length) {
        req.flash("error", "Your cart is empty.");
        return res.redirect("/cart");
    }

    res.render("orders/checkout.ejs", { lines, total, onlineEnabled: razorpayReady() });
};

// ---------- PLACE ORDER ----------
module.exports.createOrder = async (req, res) => {
    const details = req.body.order;
    const { user, lines, total, problems } = await buildLines(req.user._id);

    if (problems.length || !lines.length) {
        req.flash("error", "Some items in your cart changed. Please check your cart.");
        return res.redirect("/cart");
    }

    const isOnline = details.paymentMethod === "ONLINE";
    if (isOnline && !razorpayReady()) {
        req.flash("error", "Online payment is not available right now. Please choose Cash on Delivery.");
        return res.redirect("/orders/checkout");
    }

    const order = new Order({
        user: req.user._id,
        items: lines,
        ...details,
        totalAmount: total,
    });

    // ----- Cash on Delivery: confirm right away -----
    if (!isOnline) {
        const ok = await reserveStock(lines);
        if (!ok) {
            req.flash("error", "Sorry, an item just went out of stock. Please check your cart.");
            return res.redirect("/cart");
        }
        order.status = "Placed";
        order.stockReserved = true;
        await order.save();

        user.cart = [];
        await user.save();
        invalidateUser(req.user._id);

        req.flash("success", "Order placed! Pay in cash when it arrives.");
        return res.redirect("/orders");
    }

    // ----- Online payment: create a Razorpay order, then open the pay page -----
    try {
        const rzpOrder = await getRazorpay().orders.create({
            amount: Math.round(total * 100), // paise
            currency: "INR",
            receipt: String(order._id),
        });
        order.razorpayOrderId = rzpOrder.id;
        order.status = "Awaiting Payment";
        await order.save();
        res.redirect(`/orders/${order._id}/pay`);
    } catch (err) {
        console.log("Razorpay error:", err);
        req.flash("error", "Could not start the payment. Please try again or choose Cash on Delivery.");
        res.redirect("/orders/checkout");
    }
};

// ---------- PAY PAGE (Razorpay popup) ----------
module.exports.renderPay = async (req, res) => {
    const order = await Order.findOne({ _id: req.params.id, user: req.user._id });

    if (!order || order.status !== "Awaiting Payment") {
        req.flash("error", "This order is not waiting for payment.");
        return res.redirect("/orders");
    }

    res.render("orders/pay.ejs", { order, keyId: process.env.RAZORPAY_KEY_ID });
};

// ---------- VERIFY PAYMENT ----------
module.exports.verifyPayment = async (req, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    const order = await Order.findOne({ _id: req.params.id, user: req.user._id });

    if (!order || order.razorpayOrderId !== razorpay_order_id) {
        req.flash("error", "Payment could not be matched to an order.");
        return res.redirect("/orders");
    }
    if (order.paymentStatus === "Paid") {
        return res.redirect("/orders");
    }

    // the signature proves the payment really came from Razorpay
    const expected = crypto
        .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(`${order.razorpayOrderId}|${razorpay_payment_id}`)
        .digest("hex");

    const valid =
        typeof razorpay_signature === "string" &&
        razorpay_signature.length === expected.length &&
        crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(razorpay_signature));

    if (!valid) {
        order.paymentStatus = "Failed";
        await order.save();
        req.flash("error", "Payment could not be verified. If money was deducted, please contact the shop.");
        return res.redirect("/orders");
    }

    order.paymentStatus = "Paid";
    order.razorpayPaymentId = razorpay_payment_id;

    const ok = await reserveStock(order.items);
    if (ok) {
        order.status = "Placed";
        order.stockReserved = true;
        req.flash("success", "Payment received. Your order is placed!");
    } else {
        order.status = "Cancelled";
        req.flash(
            "error",
            "Payment received, but an item just went out of stock. The shop will contact you for a refund."
        );
    }
    await order.save();

    await User.updateOne({ _id: req.user._id }, { $set: { cart: [] } });
    invalidateUser(req.user._id);
    res.redirect("/orders");
};

// ---------- ORDER LIST (customer: own orders, shopkeeper: all orders) ----------
module.exports.listOrders = async (req, res) => {
    const isShopkeeper = req.user.role === "shopkeeper";
    const filter = isShopkeeper
        ? { status: { $ne: "Awaiting Payment" } }
        : { user: req.user._id };

    const orders = await Order.find(filter)
        .sort({ createdAt: -1 })
        .populate("user", "username email")
        .lean();

    res.render("orders/index.ejs", { orders, isShopkeeper, statuses: STATUSES });
};

// ---------- CUSTOMER CANCELS ----------
module.exports.cancelOrder = async (req, res) => {
    const order = await Order.findOne({ _id: req.params.id, user: req.user._id });

    if (!order || !["Awaiting Payment", "Placed"].includes(order.status)) {
        req.flash("error", "This order can no longer be cancelled.");
        return res.redirect("/orders");
    }

    if (order.stockReserved) {
        await releaseStock(order.items);
        order.stockReserved = false;
    }
    order.status = "Cancelled";
    await order.save();

    req.flash(
        "success",
        order.paymentStatus === "Paid"
            ? "Order cancelled. The shop will refund your online payment."
            : "Order cancelled."
    );
    res.redirect("/orders");
};

// ---------- SHOPKEEPER UPDATES STATUS ----------
module.exports.updateStatus = async (req, res) => {
    const { status } = req.body;
    const order = await Order.findById(req.params.id);

    if (!order || !STATUSES.includes(status) || order.status === "Awaiting Payment") {
        req.flash("error", "Could not update this order.");
        return res.redirect("/orders");
    }
    if (order.status === "Cancelled" && status !== "Cancelled") {
        req.flash("error", "A cancelled order cannot be reopened.");
        return res.redirect("/orders");
    }

    if (status === "Cancelled" && order.stockReserved) {
        await releaseStock(order.items);
        order.stockReserved = false;
    }
    if (status === "Delivered" && order.paymentMethod === "COD") {
        order.paymentStatus = "Paid"; // cash collected
    }

    order.status = status;
    await order.save();

    req.flash("success", `Order marked as ${status}.`);
    res.redirect("/orders");
};