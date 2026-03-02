import { jest } from '@jest/globals';

// silence console output during tests
console.log = jest.fn();

// make sure mocks are applied before the service is imported
jest.mock('../src/services/providers/cricbuzzProvider', () => ({
  cricbuzzProvider: {
    getLiveMatches: jest.fn(),
    getMatchSquad: jest.fn(),
  },
}));

jest.mock('../src/services/providers/espnCricinfoProvider', () => ({
  espnProvider: {
    getLiveMatches: jest.fn(),
    getMatchSquad: jest.fn(),
  },
}));

// silence logs during tests
jest.mock('../src/config/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

// cache helpers talk to Redis; stub them out so tests don't try to connect
jest.mock('../src/config/redis', () => ({
  redis: {
    on: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    zadd: jest.fn(),
    zrevrange: jest.fn(),
  },
  getCache: jest.fn(async () => null),
  setCache: jest.fn(async () => {}),
  deleteCache: jest.fn(async () => {}),
  updateLeaderboardScore: jest.fn(),
  getLeaderboard: jest.fn(),
}));

// now import the service under test
import { DataProviderService } from '../src/services/dataProviderService';
import { cricbuzzProvider } from '../src/services/providers/cricbuzzProvider';
import { espnProvider } from '../src/services/providers/espnCricinfoProvider';

const sampleMatch = { externalId: '1', homeTeam: { externalId: 'h', name: 'H', shortName: 'H' }, awayTeam: { externalId: 'a', name: 'A', shortName: 'A' }, format: 'T20', status: 'LIVE', venue: '', scheduledAt: new Date() };

describe('DataProviderService', () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it('falls back to ESPN when primary throws an error', async () => {
    // cast to any because the provider methods aren't typed as jest.Mock
    // @ts-ignore -- jest.Mock types are unhelpful here
    (cricbuzzProvider.getLiveMatches as any as jest.Mock).mockRejectedValue(new Error('boom'));
    // @ts-ignore
    (espnProvider.getLiveMatches as any as jest.Mock).mockResolvedValue([sampleMatch]);

    const matches = await DataProviderService.getLiveMatches();
    expect(matches).toEqual([sampleMatch]);
    // we should always call the fallback provider when primary fails
    expect(espnProvider.getLiveMatches).toHaveBeenCalled();
  });

  it('falls back when primary returns empty array', async () => {
    // @ts-ignore
    (cricbuzzProvider.getLiveMatches as any as jest.Mock).mockResolvedValue([]);
    // @ts-ignore
    (espnProvider.getLiveMatches as any as jest.Mock).mockResolvedValue([sampleMatch]);

    const matches = await DataProviderService.getLiveMatches();
    expect(matches).toEqual([sampleMatch]);
    expect(espnProvider.getLiveMatches).toHaveBeenCalled();
  });

  it('propagates error if both providers fail', async () => {
    // @ts-ignore
    (cricbuzzProvider.getLiveMatches as any as jest.Mock).mockRejectedValue(new Error('first'));
    // @ts-ignore
    (espnProvider.getLiveMatches as any as jest.Mock).mockRejectedValue(new Error('second'));

    await expect(DataProviderService.getLiveMatches()).rejects.toThrow('second');
  });
});

// standalone tests for CricbuzzProvider logic
// We must grab the real implementation because above we mocked the module
const realCricbuzz = jest.requireActual('../src/services/providers/cricbuzzProvider') as any;
const { CricbuzzProvider } = realCricbuzz as {
  CricbuzzProvider: new (...args: any[]) => any;
};

describe('CricbuzzProvider', () => {
  const provider = new CricbuzzProvider();

  afterEach(() => {
    jest.resetAllMocks();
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
    const axios = require('axios') as any;
    // ensure type errors don't surface for the mocked axios client
    jest.spyOn(axios, 'create').mockReturnValue({
      // @ts-ignore
      get: jest.fn().mockResolvedValue({ data: fakeData } as any),
    } as any);

    // reload the real module so it picks up the mocked axios
    const realCricbuzzReload = jest.requireActual('../src/services/providers/cricbuzzProvider') as any;
    const { CricbuzzProvider: ProviderClass } = realCricbuzzReload as {
      CricbuzzProvider: new (...args: any[]) => any;
    };
    const providerInstance = new ProviderClass();

    // silence logger just in case
    const { logger } = require('../src/config/logger');
    logger.info = jest.fn();
    logger.warn = jest.fn();
    logger.error = jest.fn();

    const matches = await providerInstance.getLiveMatches();
    expect(matches).toHaveLength(1);
    expect(matches[0].externalId).toBe('1');
  });
});
