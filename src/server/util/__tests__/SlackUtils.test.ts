import { buildSiteFilter, firstContactEmail } from '../SlackUtils.js';

describe('buildSiteFilter', () => {
    it('passes everything when the pattern is blank or undefined', () => {
        expect(buildSiteFilter(undefined)('anything.atlassian.net')).toBe(true);
        expect(buildSiteFilter('')('anything.atlassian.net')).toBe(true);
        expect(buildSiteFilter('   ')(undefined)).toBe(true);
    });

    it('only passes sites matching a positive pattern (case-insensitive)', () => {
        const filter = buildSiteFilter('^acme');
        expect(filter('acme.atlassian.net')).toBe(true);
        expect(filter('ACME-corp.atlassian.net')).toBe(true);
        expect(filter('other.atlassian.net')).toBe(false);
    });

    it('can exclude sites with a negative lookahead', () => {
        const filter = buildSiteFilter('^(?!bugbounty)');
        expect(filter('bugbounty-test-microck.atlassian.net')).toBe(false);
        expect(filter('real-customer.atlassian.net')).toBe(true);
    });

    it('tests a missing hostname as an empty string', () => {
        expect(buildSiteFilter('atlassian\\.net$')(undefined)).toBe(false);
        expect(buildSiteFilter('^(?!bugbounty)')(undefined)).toBe(true);
    });

    it('fails open and reports an invalid pattern', () => {
        const onInvalid = jest.fn();
        const filter = buildSiteFilter('(unclosed', onInvalid);
        expect(onInvalid).toHaveBeenCalledTimes(1);
        expect(filter('bugbounty.atlassian.net')).toBe(true);
    });
});

describe('firstContactEmail', () => {
    it('returns the first contact that has an email address, in the order given', () => {
        expect(firstContactEmail({ email: 'tech@acme.com' }, { email: 'bill@acme.com' })).toBe('tech@acme.com');
        expect(firstContactEmail({}, { email: 'bill@acme.com' })).toBe('bill@acme.com');
    });

    it('skips contacts that are missing, blank, or "RTBF" (asked to be forgotten)', () => {
        expect(firstContactEmail(undefined, { email: '  ' }, { email: 'RTBF' }, { email: ' bill@acme.com ' })).toBe('bill@acme.com');
    });

    it('does not require the value to look like an address', () => {
        expect(firstContactEmail({ email: 'no-at-sign' })).toBe('no-at-sign');
    });

    it('returns undefined when no contact has a usable address', () => {
        expect(firstContactEmail()).toBeUndefined();
        expect(firstContactEmail(undefined, { email: 'RTBF' })).toBeUndefined();
    });
});
