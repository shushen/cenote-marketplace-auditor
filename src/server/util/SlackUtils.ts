/**
 * Encodes special characters in Slack message text.
 * Only encodes &, <, and > as required by Slack's API.
 * @param text The text to encode
 * @returns The encoded text
 */
export function encodeSlackText(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * Builds a predicate that decides whether a site (e.g. a cloud site hostname) passes a
 * user-configured regular expression filter.
 *
 * - A blank/undefined pattern means "no filter": every site passes.
 * - Matching is case-insensitive and unanchored (use ^ and $ to anchor), since hostnames
 *   are case-insensitive. A site with no hostname is tested as an empty string.
 * - An invalid pattern fails open (every site passes) so that a typo in the configuration
 *   never silently suppresses notifications. The error is reported via onInvalid.
 */
export function buildSiteFilter(
    pattern: string | undefined,
    onInvalid?: (error: unknown) => void
): (site: string | undefined) => boolean {
    const trimmed = pattern?.trim();
    if (!trimmed) {
        return () => true;
    }

    try {
        const regex = new RegExp(trimmed, 'i');
        return (site) => regex.test(site ?? '');
    } catch (error) {
        onInvalid?.(error);
        return () => true;
    }
}

/** Appended to a contact email used in place of a missing company name / site hostname, so the stand-in is obvious. */
export const COMPANY_UNKNOWN_SUFFIX = ' (Company unknown)';
export const SITE_UNKNOWN_SUFFIX = ' (Site unknown)';

/** Marketplace's placeholder for a contact who has asked to be forgotten */
const RTBF = 'RTBF';

/**
 * Returns the first usable email address among the given contacts (pass them in order of preference).
 *
 * Marketplace reports anonymised data on some licenses (no company, no site hostname), but the technical and
 * billing contacts usually still carry an email address. Contacts that asked to be forgotten have the literal
 * value "RTBF" instead of an address, so that value is skipped. The value is not otherwise validated as an address.
 */
export function firstContactEmail(...contacts: ({ email?: string } | undefined)[]): string | undefined {
    for (const contact of contacts) {
        const email = contact?.email?.trim();
        if (email && email !== RTBF) {
            return email;
        }
    }
    return undefined;
}
