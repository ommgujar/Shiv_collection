const express = require("express");
const router = express.Router({ mergeParams: true });

const {
    isLoggedIn,
    validateReview,
    isReviewAuthor,
} = require("../middleware.js");
const reviewController = require("../controllers/review.js");

router.post("/", isLoggedIn, validateReview, reviewController.createReview);

router.delete(
    "/:reviewId",
    isLoggedIn,
    isReviewAuthor,
    reviewController.destroyReview
);

module.exports = router;