const Product = require("../models/product");
const { cloudinary } = require("../cloudConfig.js");
const { CATEGORIES } = require("../schema.js");
const {
    productListCache,
    productDetailCache,
    invalidateProducts,
} = require("../utils/cache");

// ---------- helpers ----------

// stops special characters in the search box from breaking the regex
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// turns the validated form data into what the Product model stores
const buildProductData = (body) => {
    const data = { ...body };

    // "Red, Blue" -> ["Red", "Blue"]
    data.colors = data.colors
        ? String(data.colors).split(",").map((c) => c.trim()).filter(Boolean)
        : [];

    // empty discount field means "no discount"
    if (data.discountPrice === "" || data.discountPrice == null) {
        data.discountPrice = undefined;
    }

    // the image comes from multer (req.file), not from the form body
    delete data.image;
    return data;
};

// ---------- SHOP PAGE (everyone) ----------
module.exports.index = async (req, res) => {
    const { category, q, sort, minPrice, maxPrice } = req.query;
    const filter = {};

    if (category && CATEGORIES.includes(category)) {
        filter.category = category;
    }

    if (q && q.trim()) {
        const regex = new RegExp(escapeRegex(q.trim()), "i");
        filter.$or = [{ title: regex }, { brand: regex }, { description: regex }];
    }

    if (minPrice || maxPrice) {
        filter.price = {};
        if (minPrice) filter.price.$gte = Number(minPrice);
        if (maxPrice) filter.price.$lte = Number(maxPrice);
    }

    const sortOptions = {
        price_asc: { price: 1 },
        price_desc: { price: -1 },
        newest: { createdAt: -1 },
    };

    const cacheKey = req.originalUrl;
    let products = productListCache.get(cacheKey);

    if (!products) {
        products = await Product.find(filter)
            .sort(sortOptions[sort] || { createdAt: -1 })
            .select("title brand price discountPrice image category stock sizes")
            .lean();
        productListCache.set(cacheKey, products, 60_000);
    }

    res.render("products/index.ejs", {
        products,
        categories: CATEGORIES,
        selected: { category, q, sort, minPrice, maxPrice },
    });
};

// ---------- ADD PRODUCT FORM (shopkeeper only) ----------
module.exports.renderNewForm = (req, res) => {
    res.render("products/new.ejs", { categories: CATEGORIES });
};

// ---------- PRODUCT PAGE (everyone) ----------
module.exports.showProduct = async (req, res) => {
    const { id } = req.params;

    let product = productDetailCache.get(id);
    if (!product) {
        product = await Product.findById(id)
            .populate({
                path: "reviews",
                populate: { path: "author", select: "username" },
            })
            .lean();
        if (product) {
            productDetailCache.set(id, product, 60_000);
        }
    }

    if (!product) {
        req.flash("error", "This product does not exist.");
        return res.redirect("/products");
    }

    res.render("products/show.ejs", { product });
};

// ---------- CREATE (shopkeeper only) ----------
module.exports.createProduct = async (req, res) => {
    if (!req.file) {
        req.flash("error", "Please upload a photo of the product.");
        return res.redirect("/products/new");
    }

    const newProduct = new Product(buildProductData(req.body.product));
    newProduct.addedBy = req.user._id;
    newProduct.image = { url: req.file.path, filename: req.file.filename };

    await newProduct.save();
    invalidateProducts();

    req.flash("success", "Product added to the shop!");
    res.redirect(`/products/${newProduct._id}`);
};

// ---------- EDIT FORM (shopkeeper only) ----------
module.exports.renderEditForm = async (req, res) => {
    const { id } = req.params;

    const product = await Product.findById(id);
    if (!product) {
        req.flash("error", "This product does not exist.");
        return res.redirect("/products");
    }

    // small preview of the current photo
    const originalImageUrl = product.image.url.replace(
        "/upload",
        "/upload/h_300,w_250"
    );

    res.render("products/edit.ejs", {
        product,
        originalImageUrl,
        categories: CATEGORIES,
    });
};

// ---------- UPDATE (shopkeeper only) ----------
module.exports.updateProduct = async (req, res) => {
    const { id } = req.params;

    const product = await Product.findByIdAndUpdate(
        id,
        buildProductData(req.body.product),
        { runValidators: true }
    );

    if (!product) {
        req.flash("error", "This product does not exist.");
        return res.redirect("/products");
    }

    // a new photo was chosen: remove the old one from Cloudinary, save the new one
    if (typeof req.file !== "undefined") {
        if (product.image && product.image.filename) {
            cloudinary.uploader.destroy(product.image.filename).catch(() => {});
        }
        product.image = { url: req.file.path, filename: req.file.filename };
        await product.save();
    }

    invalidateProducts(id);
    req.flash("success", "Product updated!");
    res.redirect(`/products/${id}`);
};

// ---------- DELETE (shopkeeper only) ----------
module.exports.destroyProduct = async (req, res) => {
    const { id } = req.params;

    const product = await Product.findByIdAndDelete(id);
    invalidateProducts(id);

    if (product && product.image && product.image.filename) {
        cloudinary.uploader.destroy(product.image.filename).catch(() => {});
    }

    req.flash("success", "Product deleted.");
    res.redirect("/products");
};