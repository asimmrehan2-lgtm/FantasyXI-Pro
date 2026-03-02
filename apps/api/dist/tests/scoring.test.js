"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const fantasyPointsEngine_1 = require("../src/services/fantasyPointsEngine");
describe('Fantasy Points Engine', () => {
    describe('Batting', () => {
        it('scores a fifty correctly', () => {
            const pts = (0, fantasyPointsEngine_1.calculateBattingPoints)({ runs: 52, balls: 30, fours: 4, sixes: 1, isOut: false, isDuck: false });
            // 52 runs + 4 boundary bonus + 2 six bonus + 8 fifty bonus + SR bonus (173.3 > 170 = 6)
            expect(pts).toBe(52 + 4 + 2 + 8 + 6);
        });
        it('penalizes duck', () => {
            const pts = (0, fantasyPointsEngine_1.calculateBattingPoints)({ runs: 0, balls: 3, fours: 0, sixes: 0, isOut: true, isDuck: true });
            expect(pts).toBe(-2);
        });
        it('applies century bonus', () => {
            const pts = (0, fantasyPointsEngine_1.calculateBattingPoints)({ runs: 100, balls: 70, fours: 10, sixes: 2, isOut: false, isDuck: false });
            // 100 + 10 boundaries + 4 six bonus + 16 century + SR bonus (143 = +2)
            expect(pts).toBe(100 + 10 + 4 + 16 + 2);
        });
        it('penalizes low strike rate', () => {
            const pts = (0, fantasyPointsEngine_1.calculateBattingPoints)({ runs: 15, balls: 40, fours: 0, sixes: 0, isOut: false, isDuck: false });
            // 15 runs, SR = 37.5 = -6
            expect(pts).toBe(15 - 6);
        });
    });
    describe('Bowling', () => {
        it('calculates 5-wicket haul', () => {
            const pts = (0, fantasyPointsEngine_1.calculateBowlingPoints)({ wickets: 5, legalBalls: 24, runsConceded: 20, maidens: 1 });
            // 5*25 + 25 bonus + 12 maiden + eco (5 < economy=5? = border)
            expect(pts).toBeGreaterThan(150);
        });
        it('penalizes high economy', () => {
            const pts = (0, fantasyPointsEngine_1.calculateBowlingPoints)({ wickets: 0, legalBalls: 24, runsConceded: 50, maidens: 0 });
            // economy = 12.5 = -6
            expect(pts).toBe(-6);
        });
    });
    describe('Fielding', () => {
        it('awards stumping correctly', () => {
            const pts = (0, fantasyPointsEngine_1.calculateFieldingPoints)({ catches: 0, stumpings: 1, directRunOuts: 0, indirectRunOuts: 0 });
            expect(pts).toBe(12);
        });
        it('sums multiple fielding events', () => {
            const pts = (0, fantasyPointsEngine_1.calculateFieldingPoints)({ catches: 2, stumpings: 0, directRunOuts: 1, indirectRunOuts: 1 });
            expect(pts).toBe(16 + 6 + 4); // 26
        });
    });
    describe('Captain/VC Multiplier', () => {
        it('doubles captain points', () => {
            expect((0, fantasyPointsEngine_1.applyMultiplier)(100, true, false)).toBe(200);
        });
        it('applies 1.5x for vice captain', () => {
            expect((0, fantasyPointsEngine_1.applyMultiplier)(80, false, true)).toBe(120);
        });
        it('no multiplier for regular', () => {
            expect((0, fantasyPointsEngine_1.applyMultiplier)(50, false, false)).toBe(50);
        });
    });
});
