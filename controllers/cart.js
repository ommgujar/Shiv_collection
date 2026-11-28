const User = require("../models/user");
const Product = require("../models/product");
const { invalidateUser } = require("../utils/cache");

const MAX_QTY = 10;

const unitPrice = (p) =>
    p.discountPrice && p.discountPrice < p.price ? p.discountPrice : p.price;

// ---------- SHOW CART ----------
module.exports.showCart = async (req, res) => {
    const user = await User.findById(req.user._id).populate("cart.product");

    // drop items whose product was deleted by the shopkeeper
    const before = user.cart.length;
    user.cart = user.cart.filter((item) => item.product);
    if (user.cart.length !== before) {
        await user.save();
        invalidateUser(req.user._id);
    }

    const lines = user.cart.map((item) => {
        const price = unitPrice(item.product);
        return {
            itemId: item._id,
            product: item.product,
            size: item.size,
            color: item.color,
            quantity: item.quantity,
            unitPrice: price,
            lineTotal: price * item.quantity,
            inStock: item.product.stock >= item.quantity,
        };
    });
    const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);

    res.render("cart/index.ejs", { lines, total });
};

// ---------- ADD TO CART ----------
module.exports.addToCart = async (req, res) => {
    const { productId } = req.params;
    const { size, color, quantity } = req.body;

    const product = await Product.findById(productId);
    if (!product) {
        req.flash("error", "This product does not exist.");
        return res.redirect("/products");
    }
    if (!product.sizes.includes(size)) {
        req.flash("error", "Please choose an available size.");
        return res.redirect(`/products/${productId}`);
    }
    if (product.stock <= 0) {
        req.flash("error", "Sorry, this item is out of stock.");
        return res.redirect(`/products/${productId}`);
    }

    const user = await User.findById(req.user._id);
    const max = Math.min(product.stock, MAX_QTY);

    // same product + size + color: just increase the quantity
    const existing = user.cart.find(
        (i) =>
            i.product.equals(product._id) &&
            i.size === size &&
            (i.color || "") === (color || "")
    );

    if (existing) {
        existing.quantity = Math.min(existing.quantity + quantity, max);
    } else {
        user.cart.push({
            product: product._id,
            size,
            color: color || "",
            quantity: Math.min(quantity, max),
        });
    }
    await user.save();
    invalidateUser(req.user._id);

    req.flash("success", "Added to your cart.");
    res.redirect("/cart");
};

// ---------- CHANGE QUANTITY ----------
module.exports.updateQuantity = async (req, res) => {
    const quantity = parseInt(req.body.quantity, 10);
    const user = await User.findById(req.user._id).populate("cart.product");
    const item = user.cart.id(req.params.itemId);

    if (!item || !item.product || !Number.isInteger(quantity) || quantity < 1) {
        req.flash("error", "Could not update the cart.");
        return res.redirect("/cart");
    }

    item.quantity = Math.max(1, Math.min(quantity, item.product.stock, MAX_QTY));
    await user.save();
    invalidateUser(req.user._id);

    req.flash("success", "Cart updated.");
    res.redirect("/cart");
};

// ---------- REMOVE ITEM ----------
module.exports.removeItem = async (req, res) => {
    const user = await User.findById(req.user._id);
    user.cart.pull(req.params.itemId);
    await user.save();
    invalidateUser(req.user._id);

    req.flash("success", "Item removed from your cart.");
    res.redirect("/cart");
};