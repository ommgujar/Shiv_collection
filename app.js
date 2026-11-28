if (process.env.NODE_ENV != "production") {
    require("dotenv").config();
}

const express = require("express");
const app = express();
const compression = require("compression");

const mongoose = require("mongoose");
const path = require("path");
const methodOverride = require("method-override");
const ejsMate = require("ejs-mate");

const session = require("express-session");
const MongoStore = require("connect-mongo").default;
const flash = require("connect-flash");

const passport = require("passport");
const LocalStrategy = require("passport-local");

const User = require("./models/user.js");
const ExpressError = require("./utils/ExpressError");
const { userCache } = require("./utils/cache");

const productRouter = require("./routes/product.js");
const reviewRouter = require("./routes/review.js");
const userRouter = require("./routes/user.js");
const cartRouter = require("./routes/cart.js");
const wishlistRouter = require("./routes/wishlist.js");
const orderRouter = require("./routes/order.js");


// ================= BASIC CONFIGURATION =================
app.set("trust proxy", 1);
app.use(compression());
app.use(methodOverride("_method"));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.engine("ejs", ejsMate);
app.enable("view cache");

app.locals.shopName = process.env.SHOP_NAME || "My Clothes Shop";
app.locals.currency = "₹";

app.use(express.static(path.join(__dirname, "public"), {
    maxAge: process.env.NODE_ENV === "production" ? "7d" : "0",
    etag: true,
}));


// ================= DATABASE CONNECTION =================
const dbUrl = process.env.ATLASDB_URL;

mongoose.set("autoIndex", process.env.NODE_ENV !== "production");

main()
    .then(() => console.log("Connected to DB"))
    .catch((err) => console.log(err));

async function main() {
    await mongoose.connect(dbUrl, {
        maxPoolSize: 10,
        socketTimeoutMS: 30000,
        serverSelectionTimeoutMS: 5000,
    });
}


// ================= SESSION =================
const store = MongoStore.create({
    mongoUrl: dbUrl,
    crypto: { secret: process.env.SECRET },
    touchAfter: 24 * 3600,
});

store.on("error", (error) => {
    console.log("ERROR in MONGO SESSION Store", error);
});

const sessionOptions = {
    store: store,
    secret: process.env.SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 7 * 24 * 60 * 60 * 1000,
        httpOnly: true,
        sameSite: "lax",
    },
};

app.use(session(sessionOptions));
app.use(flash());


// ================= PASSPORT =================
app.use(passport.initialize());
app.use(passport.session());

passport.use(new LocalStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(async (id, done) => {
    try {
        const key = String(id);
        let user = userCache.get(key);
        if (!user) {
            const query = mongoose.isValidObjectId(id) ? { _id: id } : { username: id };
            user = await User.findOne(query)
                .select("username email role cart wishlist")
                .lean();
            if (user) {
                userCache.set(key, user, 60_000);
                userCache.set(String(user._id), user, 60_000);
            }
        }
        done(null, user || false);
    } catch (err) {
        done(err);
    }
});


// ================= GLOBAL VARIABLES =================
app.use((req, res, next) => {
    res.locals.success = req.flash("success");
    res.locals.error = req.flash("error");
    res.locals.currUser = req.user;

    res.locals.shopName = process.env.SHOP_NAME || "My Clothes Shop";
    res.locals.currency = "₹";

    res.locals.cartCount = req.user
        ? (req.user.cart || []).reduce((sum, item) => sum + item.quantity, 0)
        : 0;
    res.locals.wishlistCount = req.user ? (req.user.wishlist || []).length : 0;

    next();
});


// ================= ROUTES =================
app.get("/healthz", (req, res) => res.status(200).send("OK"));
app.get("/", (req, res) => res.redirect("/products"));

app.use("/products", productRouter);
app.use("/products/:id/reviews", reviewRouter);
app.use("/cart", cartRouter);
app.use("/wishlist", wishlistRouter);
app.use("/orders", orderRouter);
app.use("/", userRouter);


// ================= 404 ERROR =================
app.all("/{*splat}", (req, res, next) => {
    next(new ExpressError(404, "Page Not Found!"));
});


// ================= ERROR HANDLING =================
app.use((err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }
    if (res.locals.currUser === undefined) res.locals.currUser = req.user || null;
    if (res.locals.success === undefined) res.locals.success = [];
    if (res.locals.error === undefined) res.locals.error = [];
    if (res.locals.cartCount === undefined) res.locals.cartCount = 0;
    if (res.locals.wishlistCount === undefined) res.locals.wishlistCount = 0;
    let { statusCode = 500, message = "Something went wrong!" } = err;
    res.status(statusCode).render("error.ejs", { message });
});


// ================= SERVER =================
const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
    console.log(`Listening to port ${PORT}`);
});