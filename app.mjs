import "dotenv/config";
import { User } from "./db.mjs";

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";

import express from "express";
import session from "express-session";
import passport from "passport";
import { Server } from "socket.io";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
const server = createServer(app); // socket.io shares the HTTP server with Express
const io = new Server(server);

app.set("view engine", "hbs");
app.set("views", path.join(__dirname, "views"));

app.use(express.static(path.join(__dirname, "public")));
app.use(express.urlencoded({ extended: false }));
app.use(express.json()); // for fetch() requests (watchlist items, alerts, order notes)
app.use(
  session({
    secret: process.env.SESSION_SECRET ?? "dev-only-secret",
    resave: false,
    saveUninitialized: false,
  }),
);

passport.use(User.createStrategy());
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());
app.use(passport.initialize());
app.use(passport.session());

// make the logged-in user available for the nav bar
app.use((req, res, next) => {
  res.locals.user = req.user;
  next();
});

app.get("/", (req, res) => {
  res.render("home");
});

//  - TODO: Finish the routes, currently planned
//   public:          GET /markets, /markets/:venue/:ticker, /login, /register
//   login required:  GET /dashboard, /portfolio, /watchlists, /watchlists/:slug, /alerts, /accounts
//   forms / fetch:   POST /login, /register, /logout, /orders, /watchlists, /alerts, /accounts

// Browsers join a socket.io room for the market they're viewing with live updates from the exchanges' WebSockets
const MARKET_ROOM = /^(kalshi|polymarket):[\w.-]{1,100}$/;
io.on("connection", (socket) => {
  socket.on("market:subscribe", (room) => {
    if (typeof room === "string" && MARKET_ROOM.test(room)) {
      socket.join(room);
    }
  });
  socket.on("market:unsubscribe", (room) => socket.leave(room));
});

server.listen(process.env.PORT ?? 3000);
