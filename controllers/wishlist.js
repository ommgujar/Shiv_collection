const User = require("../models/user");
const Product = require("../models/product");
const { invalidateUser } = require("../utils/cache");

module.exports.showWishlist = async (req, res) => {
    const user = await User.findById(req.user._id)
        .populate({ path: "wishlist", select: "title price discountPrice image stock" })
        .lean();
    res.render("wishlist/index.ejs", { products: (user.wishlist || []).filter(Boolean) });
};

// adds the product if it is not saved yet, removes it if it is
module.exports.toggleWishlist = async (req, res) => {
    const { productId } = req.params;

    const product = await Product.findById(productId);
    if (!product) {
        req.flash("error", "This product does not exist.");
        return res.redirect("/products");
    }

    const user = await User.findById(req.user._id);
    const saved = user.wishlist.some((id) => id.equals(product._id));

    if (saved) {
        user.wishlist.pull(product._id);
    } else {
        user.wishlist.push(product._id);
    }
    await user.save();
    invalidateUser(req.user._id);

    req.flash("success", saved ? "Removed from your wishlist." : "Saved to your wishlist.");

    // go back to the page the button was on (only site-internal paths are allowed)
    const back = req.body.back;
    const safe = typeof back === "string" && back.startsWith("/") && !back.startsWith("//");
    res.redirect(safe ? back : `/products/${productId}`);
};