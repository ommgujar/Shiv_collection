const User = require("../models/user.js");

module.exports.renderSignupForm = (req, res) => {
    res.render("users/signup.ejs");
};

module.exports.signup = async (req, res, next) => {
    try {
        let { username, email, password } = req.body;

        // The shopkeeper account is decided by the server, never by the signup form.
        // Only the email set in .env (SHOPKEEPER_EMAIL) becomes the shopkeeper,
        // and only if no shopkeeper exists yet. Everyone else is a customer.
        const shopkeeperEmail = (process.env.SHOPKEEPER_EMAIL || "").trim().toLowerCase();
        const shopkeeperExists = await User.exists({ role: "shopkeeper" });
        const isShopkeeper =
            shopkeeperEmail !== "" &&
            !shopkeeperExists &&
            email.trim().toLowerCase() === shopkeeperEmail;

        const newUser = new User({
            email,
            username,
            role: isShopkeeper ? "shopkeeper" : "customer",
        });

        const registeredUser = await User.register(newUser, password);

        req.login(registeredUser, (err) => {
            if (err) {
                return next(err);
            }
            req.flash(
                "success",
                isShopkeeper
                    ? "Shopkeeper account created. You can now add products!"
                    : `Welcome to ${res.locals.shopName}!`
            );
            res.redirect("/products");
        });
    } catch (err) {
        req.flash("error", err.message);
        res.redirect("/signup");
    }
};

module.exports.renderLoginForm = (req, res) => {
    res.render("users/login.ejs");
};

module.exports.login = async (req, res) => {
    req.flash("success", `Welcome back to ${res.locals.shopName}!`);
    let redirectUrl = res.locals.redirectUrl || "/products";
    res.redirect(redirectUrl);
};

module.exports.logout = (req, res, next) => {
    req.logout((err) => {
        if (err) {
            return next(err);
        }
        req.flash("success", "You are logged out.");
        res.redirect("/products");
    });
};