"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const zod_1 = require("zod");
const db_1 = require("../config/db");
const rateLimiter_1 = require("../middleware/rateLimiter");
const router = (0, express_1.Router)();
const RegisterSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    username: zod_1.z.string().min(3).max(20),
    password: zod_1.z.string().min(8),
});
const LoginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string(),
});
router.post('/register', rateLimiter_1.authLimiter, async (req, res, next) => {
    try {
        const { email, username, password } = RegisterSchema.parse(req.body);
        const exists = await db_1.prisma.user.findFirst({
            where: { OR: [{ email }, { username }] },
        });
        if (exists) {
            return res.status(409).json({ error: 'Email or username already taken' });
        }
        const passwordHash = await bcryptjs_1.default.hash(password, 12);
        const user = await db_1.prisma.user.create({
            data: { email, username, passwordHash },
        });
        const token = jsonwebtoken_1.default.sign({ userId: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
        return res.status(201).json({
            token,
            user: { id: user.id, username: user.username, email: user.email },
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/login', rateLimiter_1.authLimiter, async (req, res, next) => {
    try {
        const { email, password } = LoginSchema.parse(req.body);
        const user = await db_1.prisma.user.findUnique({ where: { email } });
        if (!user)
            return res.status(401).json({ error: 'Invalid credentials' });
        const valid = await bcryptjs_1.default.compare(password, user.passwordHash);
        if (!valid)
            return res.status(401).json({ error: 'Invalid credentials' });
        const token = jsonwebtoken_1.default.sign({ userId: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
        return res.json({
            token,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                virtualCoins: user.virtualCoins,
                level: user.level,
                xp: user.xp,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
