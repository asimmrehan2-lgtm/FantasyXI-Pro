"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const globals_1 = require("@jest/globals");
// silence console output during tests
console.log = globals_1.jest.fn();
// make sure mocks are applied before the service is imported
globals_1.jest.mock('../src/services/providers/cricbuzzProvider', () => ({
    cricbuzzProvider: {
        getLiveMatches: globals_1.jest.fn(),
        getMatchSquad: globals_1.jest.fn(),
    },
}));
globals_1.jest.mock('../src/services/providers/espnCricinfoProvider', () => ({
    espnProvider: {
        getLiveMatches: globals_1.jest.fn(),
        getMatchSquad: globals_1.jest.fn(),
    },
}));
// silence logs during tests
globals_1.jest.mock('../src/config/logger', () => ({
    logger: {
        info: globals_1.jest.fn(),
        warn: globals_1.jest.fn(),
        error: globals_1.jest.fn(),
    },
}));
// cache helpers talk to Redis; stub them out so tests don't try to connect
globals_1.jest.mock('../src/config/redis', () => ({
    redis: {
        on: globals_1.jest.fn(),
        get: globals_1.jest.fn(),
        set: globals_1.jest.fn(),
        del: globals_1.jest.fn(),
        zadd: globals_1.jest.fn(),
        zrevrange: globals_1.jest.fn(),
    },
    getCache: globals_1.jest.fn(async () => null),
    setCache: globals_1.jest.fn(async () => { }),
    deleteCache: globals_1.jest.fn(async () => { }),
    updateLeaderboardScore: globals_1.jest.fn(),
    getLeaderboard: globals_1.jest.fn(),
}));
// now import the service under test
const dataProviderService_1 = require("../src/services/dataProviderService");
const cricbuzzProvider_1 = require("../src/services/providers/cricbuzzProvider");
const espnCricinfoProvider_1 = require("../src/services/providers/espnCricinfoProvider");
const sampleMatch = { externalId: '1', homeTeam: { externalId: 'h', name: 'H', shortName: 'H' }, awayTeam: { externalId: 'a', name: 'A', shortName: 'A' }, format: 'T20', status: 'LIVE', venue: '', scheduledAt: new Date() };
describe('DataProviderService', () => {
    afterEach(() => {
        globals_1.jest.resetAllMocks();
    });
    it('falls back to ESPN when primary throws an error', async () => {
        // cast to any because the provider methods aren't typed as jest.Mock
        // @ts-ignore -- jest.Mock types are unhelpful here
        cricbuzzProvider_1.cricbuzzProvider.getLiveMatches.mockRejectedValue(new Error('boom'));
        // @ts-ignore
        espnCricinfoProvider_1.espnProvider.getLiveMatches.mockResolvedValue([sampleMatch]);
        const matches = await dataProviderService_1.DataProviderService.getLiveMatches();
        expect(matches).toEqual([sampleMatch]);
        // we should always call the fallback provider when primary fails
        expect(espnCricinfoProvider_1.espnProvider.getLiveMatches).toHaveBeenCalled();
    });
    it('falls back when primary returns empty array', async () => {
        // @ts-ignore
        cricbuzzProvider_1.cricbuzzProvider.getLiveMatches.mockResolvedValue([]);
        // @ts-ignore
        espnCricinfoProvider_1.espnProvider.getLiveMatches.mockResolvedValue([sampleMatch]);
        const matches = await dataProviderService_1.DataProviderService.getLiveMatches();
        expect(matches).toEqual([sampleMatch]);
        expect(espnCricinfoProvider_1.espnProvider.getLiveMatches).toHaveBeenCalled();
    });
    it('propagates error if both providers fail', async () => {
        // @ts-ignore
        cricbuzzProvider_1.cricbuzzProvider.getLiveMatches.mockRejectedValue(new Error('first'));
        // @ts-ignore
        espnCricinfoProvider_1.espnProvider.getLiveMatches.mockRejectedValue(new Error('second'));
        await expect(dataProviderService_1.DataProviderService.getLiveMatches()).rejects.toThrow('second');
    });
});
// standalone tests for CricbuzzProvider logic
// We must grab the real implementation because above we mocked the module
const realCricbuzz = globals_1.jest.requireActual('../src/services/providers/cricbuzzProvider');
const { CricbuzzProvider } = realCricbuzz;
describe('CricbuzzProvider', () => {
    const provider = new CricbuzzProvider();
    afterEach(() => {
        globals_1.jest.resetAllMocks();
    });
    it('skips ad objects when parsing live matches', async () => {
        // craft a fake response with an ad entry and a normal match
        const fakeData = {
            typeMatches: [
                {
                    matchType: 'ODI',
                    seriesMatches: [
                        { ad: { some: 'promo' } },
                        {
                            seriesAdWrapper: {
                                seriesId: 123,
                                seriesName: 'Test Series',
                                matches: [
                                    {
                                        matchInfo: {
                                            matchId: 1,
                                            team1: { teamId: 11, teamName: 'A', teamSName: 'A' },
                                            team2: { teamId: 22, teamName: 'B', teamSName: 'B' },
                                            matchFormat: 'ODI',
                                            startDate: String(Date.now()),
                                            state: 'in progress',
                                        },
                                    },
                                ],
                            },
                        },
                    ],
                },
            ],
        };
        // instead of patching client after the fact, mock axios.create ahead of time so
        // the provider builds a client whose `get` returns our fake payload.
        const axios = require('axios');
        // ensure type errors don't surface for the mocked axios client
        globals_1.jest.spyOn(axios, 'create').mockReturnValue({
            // @ts-ignore
            get: globals_1.jest.fn().mockResolvedValue({ data: fakeData }),
        });
        // reload the real module so it picks up the mocked axios
        const realCricbuzzReload = globals_1.jest.requireActual('../src/services/providers/cricbuzzProvider');
        const { CricbuzzProvider: ProviderClass } = realCricbuzzReload;
        const providerInstance = new ProviderClass();
        // silence logger just in case
        const { logger } = require('../src/config/logger');
        logger.info = globals_1.jest.fn();
        logger.warn = globals_1.jest.fn();
        logger.error = globals_1.jest.fn();
        const matches = await providerInstance.getLiveMatches();
        expect(matches).toHaveLength(1);
        expect(matches[0].externalId).toBe('1');
    });
});
