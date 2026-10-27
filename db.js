// 0.56 = 56¢ = 56% implied probability on Kalshi/Polymarket
// Kalshi sends "0.5600" and Polymarket US sends `{ value: "0.56", currency: "USD" }`
import mongoose from "mongoose";
import passportLocalMongoose from "passport-local-mongoose";

mongoose.connect(process.env.DSN);

const { Schema } = mongoose;
const { ObjectId } = Schema.Types;

const VENUES = ["kalshi", "polymarket"];
const price = (options = {}) => ({ type: Number, min: 0, max: 1, ...options });

// A registered user. passport-local-mongoose adds `username`, `hash` and `salt`.
const UserSchema = new Schema(
  {
    preferences: {
      priceFormat: {
        type: String,
        enum: ["cents", "percent"],
        default: "cents",
      }, // 56¢ vs. 56%
      defaultAccount: { type: ObjectId, ref: "Account" }, // preselected in the order ticket
    },
  },
  { timestamps: true },
);

// passport-local-mongoose is CommonJS; under ESM the plugin function is its `default` export
UserSchema.plugin(passportLocalMongoose.default);

const PositionSchema = new Schema(
  {
    market: { type: ObjectId, ref: "Market", required: true },
    side: { type: String, enum: ["yes", "no"], required: true },
    quantity: { type: Number, required: true, min: 0 }, // contracts (both venues allow fractional contracts)
    averagePrice: price({ required: true }),
  },
  { _id: false },
);

const AccountSchema = new Schema(
  {
    user: { type: ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, enum: ["paper", ...VENUES], required: true },
    label: { type: String, required: true, trim: true, maxlength: 40 },
    environment: { type: String, enum: ["demo", "production"] }, // Kalshi accounts: demo (fake money) or production
    credentials: {
      // exchange accounts only
      keyId: String,
      // private key / secret, AES-256-GCM encrypted as "iv:authTag:ciphertext" (base64).
      // select: false keeps it out of every query unless it's explicitly asked for.
      secret: { type: String, select: false },
      algorithm: { type: String, enum: ["rsa-pss", "ed25519"] }, // how requests get signed
    },
    paper: {
      // paper accounts only
      startingCash: Number,
      cash: Number,
      positions: [PositionSchema],
    },
    status: {
      type: String,
      enum: ["active", "invalid", "disconnected"],
      default: "active",
    },
    lastSyncedAt: Date,
  },
  { timestamps: true },
);

const MarketSchema = new Schema(
  {
    venue: { type: String, enum: VENUES, required: true },
    ticker: { type: String, required: true }, // Kalshi market ticker or Polymarket US market slug
    eventTicker: String, // Kalshi event ticker / Polymarket US event slug
    seriesTicker: String,
    title: { type: String, required: true }, // the question
    outcome: String, // what YES means, e.g. "60° or above"
    category: String,
    status: {
      type: String,
      enum: ["upcoming", "open", "closed", "settled"],
      default: "open",
    },
    closeTime: Date,
    // valid price grid: Kalshi's `price_ranges` bands, or one band from Polymarket's `orderPriceMinTickSize`
    priceRanges: [{ start: Number, end: Number, step: Number, _id: false }],
    quote: {
      // last known YES quote; live updates are pushed over socket.io, not saved on every tick
      yesBid: price(),
      yesAsk: price(),
      lastPrice: price(),
      volume24h: Number, // contracts
      openInterest: Number, // contracts
      updatedAt: Date,
    },
    result: { type: String, enum: ["yes", "no"] }, // set once the market settles
  },
  { timestamps: true },
);
MarketSchema.index({ venue: 1, ticker: 1 }, { unique: true });
MarketSchema.index({ title: "text", outcome: "text" });

const WatchlistSchema = new Schema(
  {
    user: { type: ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true }, // /watchlists/:slug
    items: [
      {
        market: { type: ObjectId, ref: "Market", required: true },
        note: { type: String, trim: true, maxlength: 280 },
        addedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true },
);

WatchlistSchema.index({ user: 1, slug: 1 }, { unique: true }); // slugs are unique per user, not globally

const FillSchema = new Schema(
  {
    price: price({ required: true }),
    quantity: { type: Number, required: true },
    fee: { type: Number, default: 0 }, // dollars
    executedAt: { type: Date, required: true },
  },
  { _id: false },
);

const OrderSchema = new Schema(
  {
    user: { type: ObjectId, ref: "User", required: true, index: true },
    account: { type: ObjectId, ref: "Account", required: true },
    market: { type: ObjectId, ref: "Market", required: true },
    venueOrderId: String, // assigned by Kalshi / Polymarket US; none for paper orders
    clientOrderId: { type: String, required: true, unique: true }, // UUID we generate so a retried submit can't place twice
    action: { type: String, enum: ["buy", "sell"], required: true },
    side: { type: String, enum: ["yes", "no"], required: true },
    orderType: { type: String, enum: ["limit", "market"], required: true },
    // limit price per contract of `side` (buy NO @ 0.45), unset for market orders. Both venues price
    // everything off the YES side, so the API clients translate (buy NO @ 0.45 = sell YES @ 0.55).
    price: price(),
    quantity: { type: Number, required: true, min: 0.01 },
    timeInForce: {
      type: String,
      enum: ["gtc", "gtd", "ioc", "fok"],
      default: "gtc",
    },
    expiresAt: Date, // gtd only
    status: {
      type: String,
      enum: [
        "pending",
        "resting",
        "partially_filled",
        "filled",
        "canceled",
        "rejected",
        "expired",
      ],
      default: "pending",
    },
    filledQuantity: { type: Number, default: 0 },
    averageFillPrice: price(),
    fees: { type: Number, default: 0 }, // dollars
    fills: [FillSchema],
    thesis: { type: String, trim: true, maxlength: 1000 }, // why the user placed it
    rejectReason: String,
  },
  { timestamps: true },
);

const AlertSchema = new Schema(
  {
    user: { type: ObjectId, ref: "User", required: true, index: true },
    market: { type: ObjectId, ref: "Market", required: true },
    condition: { type: String, enum: ["above", "below"], required: true },
    price: price({ required: true }), // compared with the YES mid price (between best bid and ask)
    status: {
      type: String,
      enum: ["active", "triggered", "canceled"],
      default: "active",
    },
    note: { type: String, trim: true, maxlength: 280 },
    triggeredAt: Date,
    triggeredPrice: price(),
  },
  { timestamps: true },
);

AlertSchema.index({ market: 1, status: 1 }); // each price update looks up the active alerts for that market

export const User = mongoose.model("User", UserSchema);
export const Account = mongoose.model("Account", AccountSchema);
export const Market = mongoose.model("Market", MarketSchema);
export const Watchlist = mongoose.model("Watchlist", WatchlistSchema);
export const Order = mongoose.model("Order", OrderSchema);
export const Alert = mongoose.model("Alert", AlertSchema);
